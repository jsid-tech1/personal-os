/* Server-only Sarvam voice: speech to text, chat and text to speech.
   The browser never sees the key; every call goes through the local server. */
const BASE = () => process.env.SARVAM_BASE_URL?.trim() || "https://api.sarvam.ai";

class SarvamError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function upstream(status) {
  if (status === 401 || status === 403) return new SarvamError(503, "Sarvam did not authorise this request. Check SARVAM_API_KEY on the server.");
  if (status === 402 || status === 429) return new SarvamError(429, "Sarvam is busy or out of credit. Wait a moment and try again.");
  if (status === 413) return new SarvamError(413, "That recording is too long for Sarvam. Speak for less time.");
  return new SarvamError(502, "Sarvam could not finish that request. Try again.");
}

async function post(path, key, { body, headers = {}, signal, fetchImpl = fetch }) {
  let response;
  try {
    response = await fetchImpl(`${BASE()}${path}`, {
      method: "POST", redirect: "error", signal,
      headers: { "api-subscription-key": key, ...headers },
      body,
    });
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    if (error?.name === "TimeoutError") throw new SarvamError(504, "Sarvam took too long. Try again.");
    throw new SarvamError(502, "Could not reach Sarvam. Check the connection and try again.");
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw upstream(response.status);
  }
  return response;
}

async function transcribe(key, wavBytes, { signal, fetchImpl = fetch } = {}) {
  const form = new FormData();
  form.append("file", new Blob([wavBytes], { type: "audio/wav" }), "turn.wav");
  form.append("model", process.env.SARVAM_STT_MODEL?.trim() || "saaras:v4");
  const response = await post("/speech-to-text", key, { body: form, signal, fetchImpl });
  const data = await response.json().catch(() => ({}));
  const transcript = typeof data.transcript === "string" ? data.transcript.trim().slice(0, 4000) : "";
  const languageCode = typeof data.language_code === "string" && data.language_code ? data.language_code : "en-IN";
  return { transcript, languageCode };
}

async function chat(key, messages, { signal, fetchImpl = fetch, maxTokens = 500 } = {}) {
  const response = await post("/v1/chat/completions", key, {
    signal, fetchImpl,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.SARVAM_CHAT_MODEL?.trim() || "sarvam-105b-conversations",
      messages,
      max_tokens: maxTokens,
      temperature: 0.4,
    }),
  });
  const data = await response.json().catch(() => ({}));
  const reply = typeof data.choices?.[0]?.message?.content === "string" ? data.choices[0].message.content.trim() : "";
  if (!reply) throw new SarvamError(502, "Sarvam returned an empty reply. Try again.");
  return reply.slice(0, 4000);
}

async function speak(key, message, languageCode, { signal, fetchImpl = fetch } = {}) {
  const response = await post("/text-to-speech", key, {
    signal, fetchImpl,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: message.slice(0, 2500),
      language_code: languageCode || process.env.SARVAM_TTS_LANGUAGE?.trim() || "en-IN",
      model: process.env.SARVAM_TTS_MODEL?.trim() || "bulbul:v3",
      speaker: process.env.SARVAM_TTS_SPEAKER?.trim() || "shubh",
    }),
  });
  const data = await response.json().catch(() => ({}));
  const encoded = Array.isArray(data.audios) ? data.audios[0] : "";
  if (typeof encoded !== "string" || !encoded) throw new SarvamError(502, "Sarvam returned no audio. Try again.");
  return Buffer.from(encoded, "base64");
}

function parsePlan(raw) {
  const cleaned = String(raw || "").replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try { return JSON.parse(cleaned.slice(start, end + 1)); } catch { return null; }
}

async function plan(key, { goal, days, minutesPerDay, notes }, { signal, fetchImpl = fetch } = {}) {
  const room = Math.max(15, Math.min(720, Math.round(minutesPerDay)));
  const said = typeof notes === "string" ? notes.replace(/\s+/g, " ").trim().slice(0, 400) : "";
  const reply = await chat(key, [
    { role: "system", content: "You are a practical project planner. Reply with one JSON object and nothing else: no prose, no markdown fences." },
    { role: "user", content: `Project: ${goal}${said ? `\nWhat the user said they want: ${said}` : ""}\nDays available: ${days}\nMinutes of work per day: ${room}\n\nReturn {"title":"short project name","steps":[{"title":"concrete step","duration":minutes}]}. Give 4 to 14 steps in working order. Keep the total work within ${days * room} minutes (days × minutes per day). Each duration must be a whole number from 10 to ${room} minutes. Keep each step specific enough to start immediately.` },
  ], { signal, fetchImpl, maxTokens: 1400 });
  const data = parsePlan(reply);
  const title = typeof data?.title === "string" ? data.title.replace(/\s+/g, " ").trim().slice(0, 120) : "";
  const steps = Array.isArray(data?.steps) ? data.steps.flatMap((step) => {
    const label = typeof step?.title === "string" ? step.title.replace(/\s+/g, " ").trim().slice(0, 200) : "";
    const duration = Number(step?.duration);
    if (!label || !Number.isFinite(duration)) return [];
    return [{ title: label, duration: Math.max(10, Math.min(room, Math.round(duration))) }];
  }).slice(0, 24) : [];
  if (!title || !steps.length) throw new SarvamError(502, "Sarvam did not return a usable plan. Ask again.");
  return { title, steps };
}

module.exports = { transcribe, chat, speak, plan, SarvamError, BASE };
