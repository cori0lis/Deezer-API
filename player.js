(() => {
  "use strict";
  const appId = document.currentScript.dataset.appId;
  const byId = id => document.getElementById(id);
  const status = byId("status");
  const seek = byId("seek");
  const events = byId("events");
  const retry = byId("retry");
  const embedded = byId("player");
  let duration = 0;
  let timer;
  let ready = false;
  let failed = false;

  function unavailable() {
    failed = true;
    clearTimeout(timer);
    status.textContent = "Could not connect. Check the network and your registered app ID.";
    retry.hidden = false;
  }

  retry.addEventListener("click", () => window.location.reload());
  byId("clear")?.addEventListener("click", () => events.replaceChildren());

  function log(...values) {
    if (!events) return;
    events.append(values.join(" ") + "\n");
    if (events.childNodes.length > 200) events.firstChild.remove();
  }

  function command(name, ...args) {
    try {
      if (name === "prev" && !DZ.player.prev) name = "previous";
      DZ.player[name](...args);
    } catch {
      status.textContent = "This playback action is unavailable.";
    }
  }

  for (const button of document.querySelectorAll("[data-command]")) {
    const { command: name, value } = button.dataset;
    button.addEventListener("click", () => command(name, ...(value ? [Number(value)] : [])));
  }

  function time(seconds) {
    return Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
  }

  function position(elapsed, total) {
    duration = Number.isFinite(total) && total > 0 ? total : 0;
    const seconds = Number.isFinite(elapsed) ? Math.max(0, Math.min(elapsed, duration)) : 0;
    seek.disabled = !duration;
    seek.value = duration ? Math.round(100 * seconds / duration) : 0;
    byId("time").textContent = time(seconds) + " / " + time(duration);
    seek.setAttribute("aria-valuetext", duration ? time(seconds) + " of " + time(duration) : "No track loaded");
  }

  seek.addEventListener("input", () => {
    if (!duration) return;
    const percent = Number(seek.value);
    position(duration * percent / 100, duration);
    command("seek", percent);
  });

  function onload() {
    if (failed || ready) return;
    clearTimeout(timer);
    ready = true;
    status.textContent = "Player ready.";
    for (const control of document.querySelectorAll("[data-command], [data-sdk]")) control.disabled = false;
    log("player_loaded");
    DZ.Event.subscribe("current_track", ({ track, index }) => {
      if (!track?.title) return;
      position(0, track.duration);
      status.textContent = [track.title, track.artist?.name].filter(Boolean).join(" · ");
      log("current_track", index, track.title, track.album?.title);
    });
    DZ.Event.subscribe("player_position", ([seconds, total]) => {
      position(seconds, total);
      log("position", seconds, total);
    });
    if (byId("catalog")) command("playAlbum", 2962681, false);
  }

  if (!/^[1-9]\d*$/.test(appId)) {
    status.textContent = "Set your registered Deezer app ID in this page to enable playback.";
    return;
  }
  if (!window.DZ) return unavailable();
  timer = setTimeout(unavailable, 10000);
  try {
    const player = { onload };
    if (embedded) {
      Object.assign(player, {
        container: "player", cover: true, playlist: true,
        width: Math.min(650, document.querySelector("main").clientWidth), height: 300,
      });
    }
    DZ.init({ appId, channelUrl: new URL("channel.html", location.href).href, player });
  } catch {
    unavailable();
  }
})();
