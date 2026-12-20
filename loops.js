"use strict";

// Render four bars once. The browser's audio clock keeps the loop in time.
const pieces = [
  { bpm: 96, bass: [45, 41, 48, 43], melody: [72, 76, 79, 83, 81, 76, 74, 69] },
  { bpm: 80, bass: [38, 41, 45, 43], melody: [69, 72, 76, 77, 74, 72, 67, 65] },
  { bpm: 120, bass: [48, 45, 43, 41], melody: [76, 79, 81, 84, 83, 79, 76, 72] },
];
const toggle = document.getElementById("toggle");
const loop = document.getElementById("loop");
const level = document.getElementById("level");
const feedback = document.getElementById("feedback");
let context;
let gain;
let source;
let current;

function render(piece) {
  const rate = 24000;
  const step = 30 / piece.bpm;
  const buffer = context.createBuffer(1, Math.round(32 * step * rate), rate);
  const samples = buffer.getChannelData(0);

  // A repeated note has the same waveform. Keep full precision until mixing.
  const notes = new Map();
  function note(index, midi, length, volume, drum = false) {
    const key = [midi, length, volume, drum].join(",");
    let wave = notes.get(key);
    if (!wave) {
      const frequency = 440 * 2 ** ((midi - 69) / 12);
      const frames = Math.round(length * step * rate);
      wave = new Float64Array(frames);
      for (let i = 0; i < frames; i++) {
        const t = i / rate;
        const phase = 2 * Math.PI * frequency * t + (drum ? 13 * (1 - Math.exp(-50 * t)) : 0);
        const decay = 1 - i / frames;
        const envelope = Math.min(1, t * 225) * decay * decay * decay;
        wave[i] = volume * Math.sin(phase) * envelope;
      }
      notes.set(key, wave);
    }
    let position = Math.round(index * step * rate) % samples.length;
    for (let i = 0; i < wave.length; i++) {
      samples[position++] += wave[i];
      if (position === samples.length) position = 0;
    }
  }

  piece.bass.forEach((bass, bar) => {
    const start = bar * 8;
    for (const beat of [0, 2, 4, 6]) note(start + beat, 34, 1, .32, true);
    for (const beat of [0, 3, 5]) note(start + beat, bass, 2, .28);
    for (const beat of [1, 2, 4, 7]) {
      const pitch = piece.melody[(beat + bar * 2) % 8];
      note(start + beat, pitch, 3, .17);
      note(start + beat + 1.5, pitch, 2, .045);
    }
  });
  return buffer;
}

function volume() {
  const value = Number(level.value);
  document.getElementById("percent").textContent = value + "%";
  level.setAttribute("aria-valuetext", value + "%");
  if (gain) gain.gain.setTargetAtTime(value / 100, context.currentTime, .02);
}

function selectLoop() {
  const next = context.createBufferSource();
  // Keep one buffer per played loop, about 2.75 MiB for all three.
  const piece = pieces[loop.selectedIndex];
  piece.buffer ??= render(piece);
  next.buffer = piece.buffer;
  next.loop = true;
  next.connect(gain);
  if (source) {
    source.stop();
    source.disconnect();
  }
  source = next;
  current = loop.selectedIndex;
  source.start();
}

function syncState() {
  const playing = !!source && context?.state === "running";
  toggle.textContent = playing ? "Pause" : "Play";
  document.querySelector(".record").classList.toggle("playing", playing);
}

toggle.addEventListener("click", async () => {
  if (toggle.hasAttribute("aria-disabled")) return;
  toggle.setAttribute("aria-disabled", "true");
  const pause = context?.state === "running";
  let timer;
  try {
    feedback.textContent = "";
    if (!context) {
      context = new AudioContext();
      context.addEventListener("statechange", syncState);
      gain = context.createGain();
      gain.gain.value = Number(level.value) / 100;
      gain.connect(context.destination);
    }
    // A browser can leave resume() pending while waiting for permission.
    await Promise.race([
      pause ? context.suspend() : context.resume(),
      new Promise((_, reject) => { timer = setTimeout(reject, 10000); }),
    ]);
    if (!pause && current !== loop.selectedIndex) selectLoop();
  } catch {
    // A late completion must never start sound after a failed attempt.
    gain?.disconnect();
    context?.removeEventListener("statechange", syncState);
    context?.close().catch(() => {});
    context = gain = source = current = undefined;
    feedback.textContent = "Audio is unavailable. Check sound permissions and try again.";
  } finally {
    clearTimeout(timer);
    toggle.removeAttribute("aria-disabled");
    syncState();
  }
});

loop.addEventListener("change", () => {
  if (!toggle.hasAttribute("aria-disabled") && context?.state === "running") selectLoop();
});
level.addEventListener("input", volume);
window.addEventListener("pagehide", () => context?.suspend());
if (window.AudioContext) {
  toggle.disabled = loop.disabled = level.disabled = false;
  volume();
} else {
  feedback.textContent = "This browser does not support Web Audio. Try one of the demos below.";
}
