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

  byId("login").addEventListener("click", () => {
    DZ.login(response => {
      library.textContent = response?.authResponse ? "Signed in." : "Sign-in cancelled.";
    }, { perms: "manage_library" });
  });

  const favorite = byId("favorite");
  favorite.addEventListener("click", () => {
    favorite.disabled = true;
    library.textContent = "Checking access…";
    DZ.getLoginStatus(response => {
      const token = response?.authResponse?.accessToken;
      if (!token) {
        favorite.disabled = false;
        library.textContent = "Sign in before saving an album.";
        return;
      }
      library.textContent = "Saving…";
      DZ.api("/user/me/albums", "POST", {
        album_id: album,
        access_token: token,
      }, result => {
        const saved = result && !result.error;
        library.textContent = saved ? "Album saved." : "Could not save this album.";
        favorite.disabled = Boolean(saved);
      });
    });
  });
})();
