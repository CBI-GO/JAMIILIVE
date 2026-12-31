/**
 * Talking to NVIDIA's hosted AI (build.nvidia.com). All keys stay on the server.
 *   chat     Nemotron 3 Ultra (OpenAI-compatible chat completions, tool calling)     NVIDIA_MODEL
 *   vision   Nemotron Nano 12B v2 VL (understands photos and screenshots)            NVIDIA_VISION_MODEL
 *   images   FLUX.2 klein 4B (text to image, 1024×1024)                               NVIDIA_IMAGE_MODEL
 *   video    Cosmos3 Nano (text or photo to a short video, MP4)                       NVIDIA_VIDEO_MODEL
 */
import { env } from "../../_generated/server";
import { HttpError } from "../lib";
import { claudeChat, claudeOn } from "./claude";

export const aiOn = () => (env.AI_ENABLED ?? "true").toLowerCase() !== "false" && (!!env.NVIDIA_API_KEY || claudeOn());
/** NVIDIA can be used: a key that looks right (the long secret starting nvapi-). */
const nvidiaOk = () => String(env.NVIDIA_API_KEY ?? "").trim().startsWith("nvapi-");
/** AI_PREFER=claude puts Claude first and NVIDIA second. */
const claudeFirst = () => claudeOn() && String(env.AI_PREFER ?? "").toLowerCase() === "claude";
const base = () => (env.NVIDIA_BASE_URL || "https://integrate.api.nvidia.com/v1").replace(/\/$/, "");
const genai = () => (env.NVIDIA_GENAI_URL || "https://ai.api.nvidia.com/v1").replace(/\/$/, "");
export const MODELS = {
  chat: () => env.NVIDIA_MODEL || "nvidia/nemotron-3-ultra-550b-a55b",
  vision: () => env.NVIDIA_VISION_MODEL || "nvidia/nemotron-nano-12b-v2-vl",
  image: () => env.NVIDIA_IMAGE_MODEL || "black-forest-labs/flux.2-klein-4b",
  video: () => env.NVIDIA_VIDEO_MODEL || "nvidia/cosmos3-nano",
};
/**
 * Backup models. NVIDIA sometimes switches a hosted model off for a while ("DEGRADED function cannot be invoked",
 * or 404 when a model is retired). Quick AI then moves on to the next free model on the same key, picked from
 * NVIDIA's own live list (GET /v1/models), in this order of preference. A model that failed is skipped for 10 minutes.
 */
const CHAT_PREFER = [/nemotron-3-ultra/i, /nemotron-3-super/i, /kimi-k3/i, /deepseek-v4/i, /mistral-large/i, /llama-3\.3-nemotron-super/i, /qwen3/i, /llama-3\.3-70b-instruct/i, /gpt-oss-120b/i, /llama-4-maverick/i];
const VISION_PREFER = [/nemotron-nano-12b-v2-vl/i, /nemotron.*vl/i, /llama-3\.2-90b-vision/i, /llama-4-maverick/i, /phi-4-multimodal/i, /gemma-3/i];
const NOT_CHAT = /embed|rerank|reward|guard|safety|nemoguard|parse|ocr|retriev|translate|asr|tts|-vl\b|vision|coder|math|bio|chem/i;
const list = { at: 0, ids: [] as string[] };
const resting = new Map<string, number>();
/** Forget which models were down and the cached list (tests). */
export const forgetModels = () => { resting.clear(); list.ids = []; list.at = 0; };
async function liveModels(): Promise<string[]> {
  if (list.ids.length && Date.now() - list.at < 15 * 60_000) return list.ids;
  try {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 8000);
    const r = await fetch(`${base()}/models`, { headers: headers(), signal: ctrl.signal }).finally(() => clearTimeout(t));
    if (r.ok) { const j = await r.json() as { data?: Array<{ id?: string }> }; list.ids = (j.data ?? []).map((m) => String(m.id ?? "")).filter(Boolean); list.at = Date.now(); }
  } catch { /* keep the last list */ }
  return list.ids;
}
const order = (want: string, picks: string[]) => {
  const seen = new Set<string>(), out: string[] = [];
  for (const m of [want, ...picks]) if (m && !seen.has(m)) { seen.add(m); out.push(m); }
  const now = Date.now();
  return [...out.filter((m) => (resting.get(m) ?? 0) < now), ...out.filter((m) => (resting.get(m) ?? 0) >= now)];
};
/** The chat models to try, best first (your NVIDIA_MODEL first). */
export async function chatModels(first?: string) {
  const ids = await liveModels();
  const picks = CHAT_PREFER.map((re) => ids.find((id) => re.test(id) && !NOT_CHAT.test(id))).filter((x): x is string => !!x);
  return order(first ?? MODELS.chat(), picks).slice(0, 5);
}
async function visionModels() {
  const ids = await liveModels();
  const picks = VISION_PREFER.map((re) => ids.find((id) => re.test(id))).filter((x): x is string => !!x);
  return order(MODELS.vision(), picks).slice(0, 4);
}
/** Errors that mean "this model, not you": try the next model. */
const nextModel = (e: unknown) => e instanceof HttpError && ["AI_DOWN", "AI_ERROR", "AI_TIMEOUT", "AI_BUSY", "AI_NETWORK", "AI_EMPTY_REPLY", "AI_REFUSED"].includes(String(e.code));
const restOn = new Set(["AI_DOWN", "AI_ERROR", "AI_TIMEOUT", "AI_NETWORK"]);
const rest = (model: string, e?: unknown) => { if (!e || (e instanceof HttpError && restOn.has(String(e.code)))) resting.set(model, Date.now() + 10 * 60_000); };

/** Where NVIDIA says how a pending (202) request is doing. */
const STATUS_URL = "https://api.nvcf.nvidia.com/v2/nvcf/pexec/status";
const headers = () => ({ Authorization: `Bearer ${String(env.NVIDIA_API_KEY).trim()}`, "Content-Type": "application/json", Accept: "application/json" });

export function mustBeOn() {
  if (!aiOn()) throw new HttpError(503, "Quick AI is switched off. Add NVIDIA_API_KEY (or ANTHROPIC_API_KEY) and set AI_ENABLED=true.", "AI_OFF");
  if (!nvidiaOk() && !claudeOn()) throw new HttpError(424, "NVIDIA_API_KEY is wrong: it must be the long secret that starts with nvapi- (not the key ID, name or expiry date).", "AI_KEY");
}

async function post(url: string, body: unknown, ms: number): Promise<unknown> {
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), ms);
  try {
    let r = await fetch(url, { method: "POST", headers: headers(), body: JSON.stringify(body), signal: ctrl.signal });
    // 202 = NVIDIA is still working on it (big models under load): ask again with its request id until the answer is ready
    while (r.status === 202) {
      const id = r.headers.get("nvcf-reqid");
      if (!id) throw new HttpError(429, "Quick AI is busy right now. Try again in a minute.", "AI_BUSY");
      r = await fetch(`${STATUS_URL}/${encodeURIComponent(id)}`, { headers: { ...headers(), "NVCF-POLL-SECONDS": "5" }, signal: ctrl.signal });
    }
    const text = await r.text();
    let j: unknown = null; try { j = JSON.parse(text); } catch { /* not JSON */ }
    if (!r.ok) {
      const e = j as { error?: { message?: string } | string; detail?: unknown; message?: string } | null;
      const msg = typeof e?.error === "string" ? e.error : e?.error?.message ?? e?.message ?? (Array.isArray(e?.detail) ? JSON.stringify(e?.detail).slice(0, 200) : text.slice(0, 200));
      // NOTE: 424 (not 502/504): hosting gateways swallow 502/504 and the browser then shows "No internet connection"
      // NVIDIA switched this model off for now, or it no longer exists: the caller moves on to a backup model
      if (/DEGRADED|cannot be invoked|function.*(not found|inactive)|model.*(not found|does not exist)/i.test(text) || r.status === 404 || r.status === 410)
        throw new HttpError(424, "NVIDIA has switched this AI model off for now.", "AI_DOWN");
      if (r.status === 401 || r.status === 403) throw new HttpError(424, "The NVIDIA key was not accepted. NVIDIA_API_KEY must be the secret that starts with nvapi- (not the key ID or name).", "AI_KEY");
      if (r.status === 429) throw new HttpError(429, "Quick AI is busy right now. Try again in a minute.", "AI_BUSY");
      if (r.status === 400 || r.status === 422) throw new HttpError(400, `The AI could not do that: ${String(msg || "the request was refused").slice(0, 160)}`, "AI_REFUSED");
      throw new HttpError(424, `The AI service had a problem (${r.status}${msg ? `: ${String(msg).slice(0, 120)}` : ""}). Try again.`, "AI_ERROR");
    }
    return j;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    if ((e as Error).name === "AbortError") throw new HttpError(408, "The AI took too long. Try a shorter request.", "AI_TIMEOUT");
    throw new HttpError(424, "Could not reach the AI service. Try again.", "AI_NETWORK");
  }
}

export type Msg = { role: "system" | "user" | "assistant" | "tool"; content: string | null | Array<Record<string, unknown>>; tool_calls?: ToolCall[]; tool_call_id?: string; name?: string };
export type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
export type Tool = { type: "function"; function: { name: string; description: string; parameters: Record<string, unknown> } };

/** One chat turn. Reasoning (thinking) is off unless asked: it is slower. */
export async function chat(messages: Msg[], o: { tools?: Tool[]; think?: boolean; maxTokens?: number; model?: string; temperature?: number; deadline?: number } = {}) {
  const end = o.deadline ?? Date.now() + 85_000;
  const viaClaude = () => claudeChat(messages, { tools: o.tools, maxTokens: o.maxTokens, deadline: end });
  if (claudeFirst()) {
    try { return await viaClaude(); }
    catch (e) { if (!nvidiaOk() || (e instanceof HttpError && e.code === "AI_REFUSED")) throw e; }
  }
  if (!nvidiaOk()) return viaClaude();
  const models = await chatModels(o.model);
  let firstErr: unknown = null;
  for (const model of models) {
    if (end - Date.now() < 12_000) break;   // no time left for another try
    try { return { ...(await chatWith(model, messages, o, end)), model }; }
    catch (e) {
      firstErr ??= e;
      if (!nextModel(e)) { if (claudeOn() && !claudeFirst() && e instanceof HttpError && e.code === "AI_KEY") break; throw e; }
      rest(model, e);
    }
  }
  // every NVIDIA model failed (or the NVIDIA key was refused): Claude answers instead
  if (claudeOn() && !claudeFirst() && end - Date.now() > 12_000) {
    try { return await viaClaude(); } catch (e) { if (!(firstErr instanceof HttpError) || firstErr.code !== "AI_DOWN") throw e; }
  }
  if (firstErr instanceof HttpError && firstErr.code === "AI_DOWN")
    throw new HttpError(424, "NVIDIA's AI models are switched off for now (\"degraded\"). Quick AI tried the backup models too. Try again in a few minutes.", "AI_DOWN");
  throw firstErr ?? new HttpError(424, "Quick AI could not answer right now. Try again.", "AI_ERROR");
}

/**
 * NVIDIA's rules for a conversation: an optional system message first, then user and assistant taking turns, the user last.
 * A question that got no answer (the AI failed, the app was closed) leaves two user messages in a row, and NVIDIA then
 * refuses every later question in that chat (422). So same-speaker messages are joined, and a leading assistant line dropped.
 */
export function tidy(messages: Msg[]): Msg[] {
  const out: Msg[] = [];
  for (const m of messages) {
    const prev = out[out.length - 1], plain = (x: Msg) => typeof x.content === "string" && !x.tool_calls?.length;
    if (m.role === "assistant" && !out.some((x) => x.role === "user")) continue;
    if (prev && prev.role === m.role && (m.role === "user" || m.role === "assistant") && plain(prev) && plain(m)) { out[out.length - 1] = { ...prev, content: `${prev.content as string}\n\n${m.content as string}`.trim() }; continue; }
    out.push(m);
  }
  return out;
}
/** Without tools: tool calls and their results become plain text the model can still read. */
const withoutTools = (messages: Msg[]): Msg[] => tidy(messages.flatMap((m): Msg[] => {
  if (m.role === "tool") return [{ role: "user", content: `[Result of ${m.name ?? "a lookup"}]: ${typeof m.content === "string" ? m.content.slice(0, 6000) : ""}` }];
  if (m.role === "assistant" && m.tool_calls?.length) return m.content ? [{ role: "assistant", content: m.content }] : [];
  return [m];
}));
/** Nemotron 3 (Ultra, Super, Nano): thinking is set with reasoning_effort (none | medium | high, default high = slow). */
const nemotron3 = (model: string) => /nemotron-3/i.test(model);

async function chatWith(model: string, messages: Msg[], o: { tools?: Tool[]; think?: boolean; maxTokens?: number; temperature?: number }, end: number) {
  // one slow model may not use up all the time: the next (faster) backup model still gets a turn. Never past the overall deadline.
  const ms = Math.max(12_000, Math.min(o.think ? 70_000 : 40_000, end - Date.now()));
  const full: Record<string, unknown> = {
    model, messages: tidy(messages), temperature: Math.min(1, o.temperature ?? (o.think ? 1.0 : 0.6)), top_p: 0.95, max_tokens: o.maxTokens ?? 4096, stream: false,
    ...(o.tools?.length ? { tools: o.tools, tool_choice: "auto" } : {}),
    // thinking off unless asked: NVIDIA's documented switch for Nemotron 3 is reasoning_effort (its default "high" takes minutes
    // and can spend every token on thinking, leaving an empty answer). Older Nemotrons use chat_template_kwargs.
    ...(nemotron3(model) ? { reasoning_effort: o.think ? "medium" : "none" } : /nemotron/i.test(model) ? { chat_template_kwargs: { enable_thinking: !!o.think, ...(o.think ? { medium_effort: true } : {}) } } : {}),
  };
  // If NVIDIA says "bad request", try again with fewer extras (no tool_choice, then no thinking switches). The first error is shown if all fail.
  const { tool_choice: _tc, ...noChoice } = full; const { chat_template_kwargs: _kw, reasoning_effort: _re, ...plain } = noChoice;
  const { tools: _tl, ...noTools } = plain;
  void _tc; void _kw; void _re; void _tl;
  // last try: no tools at all (NVIDIA does not document tools for every model); the answer then comes without lookups
  const attempts = [full, ...("tool_choice" in full ? [noChoice] : []), ...("chat_template_kwargs" in full || "reasoning_effort" in full ? [plain] : []), ...("tools" in full ? [{ ...noTools, messages: withoutTools(messages) }] : [])];
  let first: unknown = null, j: { choices?: Array<{ message?: { content?: string | null; tool_calls?: ToolCall[]; reasoning_content?: string }; finish_reason?: string }>; usage?: unknown } | undefined;
  for (const body of attempts) {
    try { j = await post(`${base()}/chat/completions`, body, ms) as typeof j; break; }
    catch (e) { first ??= e; if (!(e instanceof HttpError) || e.code !== "AI_REFUSED") throw e; }
  }
  if (!j) throw first;
  const m = j.choices?.[0]?.message ?? {};
  const content = clean(m.content ?? ""), toolCalls = m.tool_calls ?? [];
  if (!content && !toolCalls.length) throw new HttpError(424, j.choices?.[0]?.finish_reason === "length" ? "The AI ran out of room before answering. Try again, or switch thinking off." : "The AI gave an empty answer.", "AI_EMPTY_REPLY");
  return { content, toolCalls, reasoning: m.reasoning_content ?? null };
}
/** Some answers still carry a <think> block: people only see the answer. */
export const clean = (s: string) => s.replace(/<think>[\s\S]*?<\/think>/g, "").replace(/^\s*<\/think>/, "").trim();

/** Ask the vision model about one or more pictures (https or data: URLs). */
export async function see(question: string, images: string[], maxTokens = 1200) {
  const content: Array<Record<string, unknown>> = [...images.slice(0, 4).map((url) => ({ type: "image_url", image_url: { url } })), { type: "text", text: question }];
  const claudeLooks = async () => (await claudeChat([{ role: "user", content }], { maxTokens })).content;
  if (claudeFirst() || !nvidiaOk()) return claudeLooks();
  let firstErr: unknown = null;
  for (const model of await visionModels()) {
    try {
      const sys = /nemotron/i.test(model) ? [{ role: "system", content: "/no_think" }] : [];
      const j = await post(`${base()}/chat/completions`, { model, messages: [...sys, { role: "user", content }], temperature: 0.3, max_tokens: maxTokens, stream: false }, 40_000) as { choices?: Array<{ message?: { content?: string } }> };
      const text = clean(j.choices?.[0]?.message?.content ?? "");
      if (text) return text;
    } catch (e) { firstErr ??= e; if (!nextModel(e) && !(claudeOn() && e instanceof HttpError && e.code === "AI_KEY")) throw e; rest(model, e); }
  }
  if (claudeOn()) return claudeLooks();
  throw firstErr ?? new HttpError(424, "Quick AI could not look at the picture right now. Try again.", "AI_ERROR");
}

/** A new picture from words. Returns JPEG bytes. */
export async function makeImage(prompt: string): Promise<Uint8Array<ArrayBuffer>> {
  const j = await downNote("Picture making", () => post(`${genai()}/genai/${MODELS.image()}`, { prompt: prompt.slice(0, 9000), width: 1024, height: 1024, steps: 4 }, 120_000)) as { artifacts?: Array<{ base64?: string; finishReason?: string }> };
  const a = j.artifacts?.[0];
  if (!a?.base64 || a.finishReason === "CONTENT_FILTERED") throw new HttpError(400, "That picture cannot be made. Try different words.", "AI_FILTERED");
  return fromB64(a.base64);
}

/** A short video from words, or from a photo plus words. Returns MP4 bytes. */
export async function makeVideo(prompt: string, o: { seconds: number; shape: "16_9" | "9_16" | "1_1"; image?: string }): Promise<Uint8Array<ArrayBuffer>> {
  const fps = 24, frames = Math.max(25, Math.min(297, Math.round(o.seconds * fps) + 1));
  const j = await downNote("Video making", () => post(`${genai()}/cosmos/${MODELS.video()}`, {
    model_mode: o.image ? "image2video" : "text2video", prompt: prompt.slice(0, 19000), resolution: `480_${o.shape}`, num_frames: frames, num_inference_steps: 35, fps,
    ...(o.image ? { input_reference: o.image } : {}),
  }, 540_000)) as { b64_video?: string };
  if (!j.b64_video) throw new HttpError(424, "No video came back. Try again.", "AI_EMPTY");
  return fromB64(j.b64_video);
}

/** Picture and video models have no backup on NVIDIA's free list: say plainly when NVIDIA has them switched off. */
async function downNote<T>(what: string, f: () => Promise<T>): Promise<T> {
  if (!nvidiaOk()) throw new HttpError(424, `${what} needs the NVIDIA key (NVIDIA_API_KEY, starting nvapi-). Claude can chat and read photos but cannot make pictures or videos.`, "AI_KEY");
  try { return await f(); }
  catch (e) {
    if (e instanceof HttpError && e.code === "AI_DOWN") throw new HttpError(424, `${what} is switched off by NVIDIA for now. Try again later — chat still works.`, "AI_DOWN");
    throw e;
  }
}

export const fromB64 = (b: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(b.replace(/^data:[^,]+,/, "")), (c) => c.charCodeAt(0));

/** The first {...} JSON object in a reply. */
export function jsonFrom(text: string): Record<string, unknown> | null {
  const s = clean(text).replace(/^```(?:json)?/m, "").replace(/```$/m, "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)) as Record<string, unknown>; } catch { return null; }
}