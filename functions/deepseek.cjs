/* Server-only JSON completions shared by task breakdowns and project briefs. */
class PlanningError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function parsePayload(choice) {
  const raw = typeof choice?.message?.content === "string" ? choice.message.content.trim() : "";
  if (!raw) return null;
  const cleaned = raw.replace(/```(?:json)?\s*/gi, "").replace(/```/g, "").trim();
  try { return JSON.parse(cleaned); } catch { /* fall through */ }
  // Recover the object from prose or a partially wrapped reply.
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try { return JSON.parse(cleaned.slice(start, end + 1)); } catch { /* fall through */ }
  }
  return null;
}

async function requestJSON(messages, { key = process.env.DEEPSEEK_API_KEY, model = process.env.DEEPSEEK_MODEL || "deepseek-flash", fetchImpl = fetch, maxTokens = 6000 } = {}) {
  if (!key?.trim()) throw new PlanningError(503, "Set DEEPSEEK_API_KEY on the planning server and restart it.");
  // A truncated JSON body (finish_reason "length") is the usual cause of an
  // "incomplete response", so retry once with a larger budget before failing.
  let budget = maxTokens;
  let truncated = false;
  let convo = messages;
  for (let attempt = 0; attempt < 2; attempt++) {
    let response;
    try {
      response = await fetchImpl("https://api.deepseek.com/chat/completions", {
        method: "POST", signal: AbortSignal.timeout(45000), redirect: "error",
        headers: { Authorization: `Bearer ${key.trim()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model, messages: convo, thinking: { type: "disabled" }, stream: false, max_tokens: budget, response_format: { type: "json_object" } }),
      });
    } catch (error) {
      if (error.name === "TimeoutError" || error.name === "AbortError") throw new PlanningError(504, "DeepSeek took too long. Try again.");
      throw new PlanningError(502, "Could not reach DeepSeek. Check your connection and try again.");
    }
    if (!response.ok) {
      await response.body?.cancel();
      if ([401, 403].includes(response.status)) throw new PlanningError(503, "DeepSeek rejected the server key. Check DEEPSEEK_API_KEY and account access.");
      if (response.status === 402) throw new PlanningError(503, "The DeepSeek account has insufficient balance. Add credit and retry.");
      if (response.status === 429) throw new PlanningError(429, "DeepSeek is busy. Wait a minute before trying again.");
      throw new PlanningError(502, "DeepSeek could not generate a response. Try again.");
    }
    let choice;
    try { choice = (await response.json()).choices?.[0]; } catch { choice = null; }
    const payload = parsePayload(choice);
    truncated = choice?.finish_reason === "length";
    if (payload && !truncated) return payload;
    console.warn(`[deepseek] unusable reply (finish_reason=${choice?.finish_reason || "none"}, chars=${String(choice?.message?.content || "").length}, attempt=${attempt + 1})`);
    if (attempt === 0) {
      if (truncated && budget < 12000) budget = Math.min(budget * 2, 12000);
      // Ask again with a nudged instruction; a retry for a fixable reply is cheap.
      convo = [...messages, { role: "system", content: "Return only the JSON object requested above: no prose, no markdown fences, no commentary." }];
      continue;
    }
    break;
  }
  throw new PlanningError(502, truncated
    ? "That reply was too long for the model to finish. Shorten your description or split it into two plans, then retry."
    : "DeepSeek returned an incomplete response. Please retry.");
}

module.exports = { requestJSON, PlanningError };
