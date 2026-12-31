/**
 * Claude (Anthropic) as Quick AI's backup — or first choice with AI_PREFER=claude.
 * Used when NVIDIA's models are switched off, busy, or the NVIDIA key does not work. Chat, tools and photos.
 * Claude cannot make pictures or videos; those stay with NVIDIA.
 *
 * Secrets (server only, never VITE_…):
 *   ANTHROPIC_API_KEY   sk-ant-…  from https://platform.claude.com (Settings → API keys)
 *   ANTHROPIC_MODEL     optional, default claude-sonnet-5-5 (claude-haiku-5-5 is cheaper, claude-opus-5-5 is stronger)
 *
 * API version 2026-10-21: temperature / top_p / top_k are not sent (they are refused on that version).
 */
import { env } from "../../_generated/server";
import { HttpError } from "../lib";
import type { Msg, Tool, ToolCall } from "./nvidia";

export const claudeOn = () => !!String(env.ANTHROPIC_API_KEY ?? "").trim();
export const claudeModel = () => String(env.ANTHROPIC_MODEL || "claude-sonnet-5-5").trim();
const URL_ = "https://api.anthropic.com/v1/messages";

type Block = Record<string, unknown>;
type CMsg = { role: "user" | "assistant"; content: Block[] };

/** A picture for Claude: a data: URL becomes base64, an https address is passed as a link. */
function imageBlock(url: string): Block | null {
  const m = /^data:(image\/(?:jpeg|png|gif|webp));base64,(.+)$/i.exec(url);
  if (m) return { type: "image", source: { type: "base64", media_type: m[1].toLowerCase(), data: m[2] } };
  if (/^https:\/\//i.test(url)) return { type: "image", source: { type: "url", url } };
  return null;
}

/** Quick AI talks in the OpenAI shape (used by NVIDIA); Claude wants its own. */
export function toClaude(messages: Msg[]): { system: string; messages: CMsg[] } {
  const system: string[] = [], out: CMsg[] = [];
  const push = (role: "user" | "assistant", blocks: Block[]) => {
    if (!blocks.length) return;
    const last = out.at(-1);
    if (last && last.role === role) last.content.push(...blocks); else out.push({ role, content: blocks });
  };
  for (const m of messages) {
    if (m.role === "system") { if (typeof m.content === "string") system.push(m.content); continue; }
    if (m.role === "tool") { push("user", [{ type: "tool_result", tool_use_id: m.tool_call_id ?? "", content: typeof m.content === "string" ? m.content || "(empty)" : JSON.stringify(m.content) }]); continue; }
    const blocks: Block[] = [];
    if (typeof m.content === "string") { if (m.content.trim()) blocks.push({ type: "text", text: m.content }); }
    else if (Array.isArray(m.content)) for (const p of m.content) {
      if (p.type === "text" && typeof p.text === "string" && p.text.trim()) blocks.push({ type: "text", text: p.text });
      if (p.type === "image_url") { const u = (p.image_url as { url?: string } | undefined)?.url; const b = u ? imageBlock(u) : null; if (b) blocks.push(b); }
    }
    if (m.role === "assistant") for (const c of m.tool_calls ?? []) {
      let input: unknown = {}; try { input = JSON.parse(c.function.arguments || "{}"); } catch { /* empty */ }
      blocks.push({ type: "tool_use", id: c.id, name: c.function.name, input });
    }
    push(m.role === "assistant" ? "assistant" : "user", blocks);
  }
  if (!out.length || out[0].role !== "user") out.unshift({ role: "user", content: [{ type: "text", text: "Hello" }] });
  return { system: system.join("\n\n"), messages: out };
}

async function send(body: Record<string, unknown>, version: string, ms: number) {
  const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(URL_, {
      method: "POST", signal: ctrl.signal, body: JSON.stringify(body),
      headers: { "x-api-key": String(env.ANTHROPIC_API_KEY).trim(), "anthropic-version": version, "content-type": "application/json" },
    });
    const text = await r.text();
    let j: unknown = null; try { j = JSON.parse(text); } catch { /* not JSON */ }
    return { status: r.status, j, text };
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new HttpError(408, "The AI took too long. Try a shorter request.", "AI_TIMEOUT");
    throw new HttpError(424, "Could not reach Claude. Try again.", "AI_NETWORK");
  } finally { clearTimeout(t); }
}

/** One chat turn with Claude, answered in Quick AI's usual shape. */
export async function claudeChat(messages: Msg[], o: { tools?: Tool[]; maxTokens?: number; deadline?: number } = {}) {
  if (!claudeOn()) throw new HttpError(503, "Claude is not set up (ANTHROPIC_API_KEY).", "AI_OFF");
  const model = claudeModel(), c = toClaude(messages);
  const body: Record<string, unknown> = {
    model, max_tokens: Math.min(o.maxTokens ?? 3000, 8000), messages: c.messages,
    ...(c.system ? { system: c.system } : {}),
    ...(o.tools?.length ? { tools: o.tools.map((t) => ({ name: t.function.name, description: t.function.description, input_schema: t.function.parameters })) } : {}),
  };
  const ms = Math.max(12_000, Math.min(170_000, (o.deadline ?? Date.now() + 170_000) - Date.now()));
  let r = await send(body, "2026-10-21", ms);
  // an account or region still on the old version: try once more with it
  if (r.status === 400 && /version|anthropic-version/i.test(r.text)) r = await send(body, "2023-06-01", ms);
  const err = (r.j as { error?: { message?: string; type?: string } } | null)?.error;
  if (r.status === 401 || r.status === 403) throw new HttpError(424, "The Claude key was not accepted. ANTHROPIC_API_KEY must be the secret that starts with sk-ant-.", "AI_KEY");
  if (r.status === 429 || r.status === 529) throw new HttpError(429, "Quick AI is busy right now. Try again in a minute.", "AI_BUSY");
  if (r.status === 400 && /credit|billing|balance/i.test(err?.message ?? "")) throw new HttpError(424, "The Claude account has no credit left. Add credit at platform.claude.com.", "AI_CREDIT");
  if (r.status === 400) throw new HttpError(400, `The AI could not do that: ${String(err?.message ?? "the request was refused").slice(0, 160)}`, "AI_REFUSED");
  if (r.status >= 300) throw new HttpError(424, `Claude had a problem (${r.status}). Try again.`, "AI_ERROR");
  const j = r.j as { content?: Array<{ type: string; text?: string; id?: string; name?: string; input?: unknown }>; stop_reason?: string };
  const text = (j.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("\n").trim();
  const toolCalls: ToolCall[] = (j.content ?? []).filter((b) => b.type === "tool_use").map((b) => ({ id: b.id ?? "", type: "function", function: { name: b.name ?? "", arguments: JSON.stringify(b.input ?? {}) } }));
  if (!text && !toolCalls.length) throw new HttpError(424, j.stop_reason === "refusal" ? "The AI would not answer that." : "The AI gave an empty answer.", j.stop_reason === "refusal" ? "AI_REFUSED" : "AI_EMPTY_REPLY");
  return { content: text, toolCalls, reasoning: null as string | null, model };
}