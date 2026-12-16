const prompt = document.getElementById("prompt");
const status = document.getElementById("status");
const settings = document.getElementById("settings");
const keyField = document.getElementById("key");
const modelField = document.getElementById("model");
const reviewField = document.getElementById("review");
const saved = document.getElementById("saved");

let busy = false;
let mic = null;

async function submit() {
  const text = prompt.value.trim();
  if (!text || busy) return;
  busy = true;
  prompt.value = "";
  status.textContent = "Working…";
  try {
    const result = await window.krypton.run(text);
    status.textContent = result?.status ?? "";
  } finally {
    busy = false;
    prompt.focus();
  }
}

prompt.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    submit();
  } else if (event.key === "Escape") {
    window.krypton.hide();
  }
});

// Microphone: 16 kHz mono PCM in small chunks to the main process.
async function startMic() {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
    },
  });
  const context = new AudioContext({ sampleRate: 16000 });
  const source = context.createMediaStreamSource(stream);
  const processor = context.createScriptProcessor(2048, 1, 1);
  processor.onaudioprocess = (event) => {
    const frame = event.inputBuffer.getChannelData(0);
    const pcm = new Int16Array(frame.length);
    for (let i = 0; i < frame.length; i++) {
      const value = Math.max(-1, Math.min(1, frame[i]));
      pcm[i] = value < 0 ? value * 0x8000 : value * 0x7fff;
    }
    window.krypton.audio(pcm.buffer);
  };
  source.connect(processor);
  processor.connect(context.destination);
  mic = { context, source, processor, stream };
}

function stopMic() {
  if (!mic) return;
  mic.processor.disconnect();
  mic.source.disconnect();
  mic.stream.getTracks().forEach((track) => track.stop());
  mic.context.close();
  mic = null;
}

document.getElementById("mic").addEventListener("click", async () => {
  if (mic) {
    stopMic();
    status.textContent = (await window.krypton.stopSession()).status;
    return;
  }
  const result = await window.krypton.startSession();
  status.textContent = result.status;
  if (!result.ok) return;
  try {
    await startMic();
  } catch {
    status.textContent = "Microphone access was refused.";
    await window.krypton.stopSession();
  }
});

async function toggleSettings(force) {
  if (!settings.hidden && force !== true) {
    settings.hidden = true;
    return;
  }
  const current = await window.krypton.settings();
  keyField.value = "";
  keyField.placeholder = current.hasKey
    ? "A key is saved. Paste a new one to replace it."
    : "Paste your Gemini API key";
  modelField.value = current.model;
  reviewField.value = current.reviewMode;
  saved.textContent = "";
  settings.hidden = false;
  keyField.focus();
}

document
  .getElementById("gear")
  .addEventListener("click", () => toggleSettings());
window.krypton.onSettings(() => toggleSettings(true));

document.getElementById("save").addEventListener("click", async () => {
  const result = await window.krypton.saveSettings({
    key: keyField.value,
    model: modelField.value,
    reviewMode: reviewField.value,
  });
  keyField.value = "";
  keyField.placeholder = result.hasKey
    ? "A key is saved. Paste a new one to replace it."
    : "Paste your Gemini API key";
  saved.textContent = "Saved";
  setTimeout(() => (saved.textContent = ""), 1500);
});

document.getElementById("stop").addEventListener("click", () => {
  window.krypton.hide();
});

// Playback of the model voice, queued so chunks do not overlap.
let player;
let nextAt = 0;
function play(base64) {
  player ??= new AudioContext({ sampleRate: 24000 });
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const samples = new Int16Array(bytes.buffer, 0, bytes.length >> 1);
  const buffer = player.createBuffer(1, samples.length, 24000);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) channel[i] = samples[i] / 32768;
  const source = player.createBufferSource();
  source.buffer = buffer;
  source.connect(player.destination);
  const at = Math.max(player.currentTime, nextAt);
  source.start(at);
  nextAt = at + buffer.duration;
}
window.krypton.onAudio(play);
window.krypton.onInterrupt(() => {
  nextAt = 0;
  player?.close();
  player = null;
});
window.krypton.onStatus((text) => (status.textContent = text));

prompt.focus();
