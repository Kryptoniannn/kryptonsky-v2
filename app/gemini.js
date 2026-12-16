// Gemini Live over one WebSocket. Messages are plain JSON; audio and video
// travel as base64 payloads inside realtimeInput.
const WebSocket = require("ws");

const endpoint = (key) =>
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=" +
  encodeURIComponent(key);

function setupMessage({ model, instructions, functions }) {
  return {
    setup: {
      model: "models/" + model,
      generationConfig: { responseModalities: ["AUDIO"] },
      systemInstruction: { parts: [{ text: instructions }] },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      realtimeInputConfig: {
        automaticActivityDetection: { silenceDurationMs: 260 },
      },
      tools: [{ functionDeclarations: functions }],
    },
  };
}

const audioMessage = (data) => ({
  realtimeInput: { audio: { mimeType: "audio/pcm;rate=16000", data } },
});
const frameMessage = (data) => ({
  realtimeInput: { video: { mimeType: "image/jpeg", data } },
});
const textMessage = (text) => ({
  clientContent: {
    turns: [{ role: "user", parts: [{ text }] }],
    turnComplete: true,
  },
});
const toolResponseMessage = (responses) => ({
  toolResponse: { functionResponses: responses },
});

// Gemini sends args as an object; some wires send a JSON string. Accept both.
function callArguments(call) {
  const raw = call?.args;
  if (raw == null) return {};
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw || "{}");
    } catch {
      throw Error("Invalid tool arguments.");
    }
  }
  if (typeof raw === "object") return raw;
  throw Error("Invalid tool arguments.");
}

// One call from the model becomes one functionResponse with its string output.
function callResponse(call, output) {
  return {
    id: call.id,
    name: call.name,
    response: { output: String(output ?? "") },
  };
}

class GeminiLive {
  constructor({
    key,
    model,
    instructions,
    functions,
    onAudio,
    onText,
    onCalls,
    onInterrupt,
    onInputText,
    onReady,
    onEnd,
    onError,
  }) {
    Object.assign(this, {
      key,
      model,
      instructions,
      functions,
      onAudio,
      onText,
      onCalls,
      onInterrupt,
      onInputText,
      onReady,
      onEnd,
      onError,
    });
    this.ws = null;
    this.ready = false;
  }

  connect() {
    return new Promise((resolve, reject) => {
      let settled = false;
      const fail = (message) => {
        if (settled) return;
        settled = true;
        reject(Error(message));
        this.close();
      };
      let ws;
      try {
        ws = this.ws = new WebSocket(endpoint(this.key));
      } catch {
        return fail("Could not start the Gemini Live connection.");
      }
      const timer = setTimeout(
        () => fail("Gemini Live did not answer in time."),
        15000,
      );
      ws.on("open", () => ws.send(JSON.stringify(setupMessage(this))));
      ws.on("message", (raw) => this.receive(raw));
      ws.on("error", () =>
        fail("Could not reach Gemini Live. Check your key, network or proxy."),
      );
      ws.on("close", () => {
        clearTimeout(timer);
        this.ws = null;
        if (!settled) fail("Gemini Live closed the connection.");
        else if (this.ready) this.onEnd?.();
      });
      this.settle = () => {
        clearTimeout(timer);
        settled = true;
        resolve();
      };
    });
  }

  receive(raw) {
    let event;
    try {
      event = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (event.setupComplete) {
      this.ready = true;
      this.settle?.();
      this.onReady?.();
      return;
    }
    if (event.error) {
      this.onError?.("Gemini Live reported an error.");
      return;
    }
    const content = event.serverContent;
    if (content) {
      for (const part of content.modelTurn?.parts ?? []) {
        if (part.inlineData?.mimeType?.startsWith("audio/"))
          this.onAudio?.(part.inlineData.data);
        else if (typeof part.text === "string" && part.text.trim())
          this.onText?.(part.text.trim());
      }
      if (content.outputTranscription?.text?.trim())
        this.onText?.(content.outputTranscription.text.trim());
      // What the model heard: shown in the bar so a misheard command is visible.
      if (content.inputTranscription?.text?.trim())
        this.onInputText?.(content.inputTranscription.text.trim());
      if (content.interrupted) this.onInterrupt?.();
    }
    if (Array.isArray(event.toolCall?.functionCalls))
      this.onCalls?.(event.toolCall.functionCalls);
    if (event.goAway) this.onError?.("Gemini Live will end this session soon.");
  }

  send(message) {
    if (this.ws?.readyState === WebSocket.OPEN)
      this.ws.send(JSON.stringify(message));
  }

  audio(base64) {
    this.send(audioMessage(base64));
  }
  frame(base64) {
    this.send(frameMessage(base64));
  }
  text(value) {
    this.send(textMessage(value));
  }
  results(responses) {
    this.send(toolResponseMessage(responses));
  }
  close() {
    this.ready = false;
    this.ws?.close();
    this.ws = null;
  }
}

module.exports = {
  GeminiLive,
  audioMessage,
  callArguments,
  callResponse,
  endpoint,
  frameMessage,
  setupMessage,
  textMessage,
  toolResponseMessage,
};
