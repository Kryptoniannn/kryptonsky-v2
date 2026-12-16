const test = require("node:test");
const assert = require("node:assert/strict");
const {
  GeminiLive,
  audioMessage,
  callResponse,
  endpoint,
  frameMessage,
  setupMessage,
  textMessage,
  toolResponseMessage,
} = require("../app/gemini");

test("the setup message carries the model, prompt and tool declaration", () => {
  const message = setupMessage({
    model: "gemini-4-live",
    instructions: "Be brief.",
    functions: [{ name: "desktop" }],
  });
  assert.equal(message.setup.model, "models/gemini-4-live");
  assert.deepEqual(message.setup.generationConfig, {
    responseModalities: ["AUDIO"],
  });
  assert.equal(message.setup.systemInstruction.parts[0].text, "Be brief.");
  assert.equal(message.setup.tools[0].functionDeclarations[0].name, "desktop");
  assert.deepEqual(message.setup.inputAudioTranscription, {});
  assert.equal(
    message.setup.realtimeInputConfig.automaticActivityDetection
      .silenceDurationMs,
    260,
  );
});

test("input messages keep their exact shapes", () => {
  assert.deepEqual(audioMessage("AAA"), {
    realtimeInput: { audio: { mimeType: "audio/pcm;rate=16000", data: "AAA" } },
  });
  assert.deepEqual(frameMessage("BBB"), {
    realtimeInput: { video: { mimeType: "image/jpeg", data: "BBB" } },
  });
  assert.deepEqual(textMessage("hi"), {
    clientContent: {
      turns: [{ role: "user", parts: [{ text: "hi" }] }],
      turnComplete: true,
    },
  });
});

test("tool results map each call id to its string output", () => {
  const calls = [
    { id: "c1", name: "desktop" },
    { id: "c2", name: "desktop" },
  ];
  const message = toolResponseMessage([
    callResponse(calls[0], "Done"),
    callResponse(calls[1], 0),
  ]);
  assert.deepEqual(message.toolResponse.functionResponses, [
    { id: "c1", name: "desktop", response: { output: "Done" } },
    { id: "c2", name: "desktop", response: { output: "0" } },
  ]);
});

test("the endpoint keeps the key encoded and on Google", () => {
  const url = endpoint("a b&c");
  assert.ok(url.startsWith("wss://generativelanguage.googleapis.com/"));
  assert.ok(url.endsWith("key=a%20b%26c"));
});

test("incoming events reach the right callbacks and bad input is ignored", () => {
  const seen = [];
  const live = new GeminiLive({
    onAudio: (data) => seen.push(["audio", data]),
    onText: (text) => seen.push(["text", text]),
    onCalls: (calls) => seen.push(["calls", calls.length]),
    onInterrupt: () => seen.push(["interrupt"]),
    onInputText: (text) => seen.push(["heard", text]),
  });
  live.receive(Buffer.from("not json"));
  live.receive(Buffer.from("{}"));
  live.receive(
    Buffer.from(
      JSON.stringify({
        serverContent: {
          modelTurn: {
            parts: [
              {
                inlineData: { mimeType: "audio/pcm;rate=24000", data: "QQ==" },
              },
              { text: "hello" },
            ],
          },
          interrupted: true,
          inputTranscription: { text: "open notepad" },
        },
      }),
    ),
  );
  live.receive(
    Buffer.from(
      JSON.stringify({
        toolCall: { functionCalls: [{ id: "1", name: "desktop", args: {} }] },
      }),
    ),
  );
  assert.deepEqual(seen, [
    ["audio", "QQ=="],
    ["text", "hello"],
    ["heard", "open notepad"],
    ["interrupt"],
    ["calls", 1],
  ]);
});
