(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const catalog = byId("catalog");
  const results = byId("results");
  const preview = byId("preview");
  const library = byId("library");
  const album = 2962681;
  let request = 0;

  // A newer catalog action owns the result area. Late callbacks have no effect.
  function resetCatalog(message) {
    results.replaceChildren();
    preview.hidden = true;
    catalog.textContent = message;
    return ++request;
  }

  function load(path, render) {
    const id = resetCatalog("Loading…");
    const timer = setTimeout(() => {
      if (request !== id) return;
      request++;
      catalog.textContent = "The request timed out. Try again.";
    }, 10000);
    try {
      DZ.api(path, response => {
        clearTimeout(timer);
        if (request !== id) return;
        try {
          if (!response || response.error) throw new Error();
          render(response);
        } catch {
          catalog.textContent = "No music available for this request. Try again.";
        }
      });
    } catch {
      clearTimeout(timer);
      catalog.textContent = "Catalog unavailable. Try again.";
    }
  }

  document.querySelector("form").addEventListener("submit", event => {
    event.preventDefault();
    const term = byId("query").value.trim();
    if (!term) return resetCatalog("Enter an artist or track.");
    load("/search?q=" + encodeURIComponent(term), response => {
      const tracks = response.data.filter(track => track?.id && track.title).slice(0, 10);
      catalog.textContent = tracks.length ? "Choose a track to play." : "No results. Try a different name.";
      for (const track of tracks) {
        const row = document.createElement("li");
        const button = document.createElement("button");
        button.textContent = [track.title, track.artist?.name].filter(Boolean).join(" · ");
        button.addEventListener("click", () => DZ.player.playTracks([track.id], 0));
        row.append(button);
        results.append(row);
      }
    });
  });

  byId("editorial").addEventListener("click", () => {
    load("/editorial/3/selection", response => {
      const pick = response.data[0];
      if (!pick?.id) throw new Error();
      catalog.textContent = pick.title || "Editorial pick";
      DZ.player.playAlbum(pick.id);
    });
  });

  byId("cover").addEventListener("click", () => {
    load("/album/" + album, response => {
      const url = new URL(response.cover);
      if (url.protocol !== "https:" || url.username || url.password) throw new Error();
      url.searchParams.set("size", "big");
      const id = request;
      preview.onload = () => {
        if (request !== id) return;
        preview.hidden = false;
        catalog.textContent = response.title || "Featured album";
      };
      preview.onerror = () => {
        if (request === id) catalog.textContent = "Artwork unavailable.";
      };
      preview.src = url.href;
    });
  });

  const login = byId("login");
  const favorite = byId("favorite");
  const review = byId("review");
  const unknown = "Save unconfirmed. Check your library before trying again.";
  let pending = false;
  let saved = false;

  // Bound each action to ten seconds, including the access check and any write.
  // Never send a write after its user action has timed out.
  function run(message, start) {
    if (pending || review.open) return;
    pending = true;
    login.setAttribute("aria-disabled", "true");
    favorite.setAttribute("aria-disabled", "true");
    library.textContent = message;
    let active = true;
    let saving = false;
    const timer = setTimeout(() => finish(saving ? unknown : "Request timed out. Try again."), 10000);

    function finish(result) {
      if (!active) return;
      clearTimeout(timer);
      active = pending = false;
      login.removeAttribute("aria-disabled");
      if (!saved) favorite.removeAttribute("aria-disabled");
      library.textContent = result;
    }

    function once(callback) {
      let called = false;
      return response => {
        if (!active || called) return;
        called = true;
        try {
          callback(response);
        } catch {
          finish(saving ? unknown : "Library unavailable. Try again.");
        }
      };
    }

    once(() => start(finish, once, () => {
      saving = true;
      library.textContent = "Saving…";
    }))();
  }

  login.addEventListener("click", () => {
    run("Signing in…", (finish, once) => {
      DZ.login(once(response => {
        if (response?.authResponse) saved = false;
        finish(response?.authResponse ? "Signed in." : "Sign-in cancelled.");
      }), { perms: "manage_library" });
    });
  });

  favorite.addEventListener("click", () => {
    if (saved) return;
    run("Loading the featured album…", (finish, once) => {
      DZ.api("/album/" + album, once(response => {
        const title = response?.title;
        const artist = response?.artist?.name;
        if (response?.error || String(response?.id) !== String(album) ||
            typeof title !== "string" || !title.trim() || typeof artist !== "string" || !artist.trim()) {
          return finish("Could not verify the featured album. Try again.");
        }
        byId("album").textContent = title + " by " + artist;
        review.showModal();
        finish("");
      }));
    });
  });

  function cancel() {
    review.close();
    favorite.focus();
    library.textContent = "Save cancelled.";
  }
  byId("cancel").addEventListener("click", cancel);
  review.addEventListener("cancel", event => {
    event.preventDefault();
    cancel();
  });

  byId("confirm").addEventListener("click", () => {
    if (!review.open || saved) return;
    review.close();
    favorite.focus();
    run("Checking access…", (finish, once, markSaving) => {
      DZ.getLoginStatus(once(response => {
        const token = response?.authResponse?.accessToken;
        if (!token) return finish("Sign in before saving an album.");
        markSaving();
        DZ.api("/user/me/albums", "POST", {
          album_id: album,
          access_token: token,
        }, once(result => {
          saved = Boolean(result && !result.error);
          finish(saved ? "Album saved." : "Could not save this album.");
        }));
      }));
    });
  });
})();
