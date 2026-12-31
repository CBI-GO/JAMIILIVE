import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { convexTest } from "convex-test";
import schema from "../schema";
import { internal } from "../_generated/api";
import { modules } from "../test.setup";
import type { ActionCtx } from "../_generated/server";
import { aiRoutes } from "./ai/routes";
import { chat, clean, forgetModels, jsonFrom, tidy } from "./ai/nvidia";

/** A pretend server: who the person is, their limits, and Jamii's own API (callApi). */
function fakeCtx(o: { admin?: boolean; merchants?: { id: string; name: string; role: string }[]; limitLeft?: boolean } = {}) {
  const calls: string[] = [], refunds: string[] = [], jobs: Array<Record<string, unknown>> = [], stored: Blob[] = [];
  const ctx = {
    runQuery: async (ref: unknown) => {
      const n = getFunctionName(ref as never);
      if (n.endsWith(":who")) return { admin: !!o.admin, owner: false, name: "MARY WANJIKU", merchants: o.merchants ?? [] };
      if (n.endsWith(":usage")) return { chat: 100, image: 10, video: 2, search: 50 };
      throw new Error(`query ${n}`);
    },
    runMutation: async (ref: unknown, args?: unknown) => {
      const n = getFunctionName(ref as never);
      if (n.endsWith(":use")) return o.limitLeft === false ? { ok: false, left: 0 } : { ok: true, left: 10 };
      if (n.endsWith(":notifyEveryone")) { calls.push("notifyEveryone"); return null; }
      if (n.endsWith(":refund")) { refunds.push((args as { kind: string }).kind); return null; }
      if (n.endsWith(":newJob")) { jobs.push(args as Record<string, unknown>); return "job1"; }
      throw new Error(`mutation ${n}`);
    },
    storage: { store: async (b: Blob) => { stored.push(b); return "st1"; }, getUrl: async () => "https://x.convex.cloud/api/storage/st1" },
  } as unknown as ActionCtx;
  const callApi = vi.fn(async (_ctx: ActionCtx, method: string, path: string, _headers?: Headers, _body?: unknown) => {
    calls.push(`${method} ${path}`);
    if (path.startsWith("/w/home")) return { status: 200, json: { balance: 2450, client: { waas_status: "active" } } };
    if (path.startsWith("/search/web")) return { status: 200, json: { items: [{ title: "SGR schedule", url: "https://krc.co.ke/sgr", snippet: "Madaraka Express departs…", site: "krc.co.ke" }] } };
    if (path.startsWith("/search")) return { status: 200, json: { q: "x", total: 0 } };
    return { status: 404, json: { error: "Not found" } };
  });
  return { ctx, callApi, calls, refunds, jobs, stored };
}
const req = (path: string, body: unknown) => ({ method: "POST", path, query: new URLSearchParams(), body, rawBody: "", headers: new Headers({ authorization: "Bearer tt_x" }), params: {} });
/** NVIDIA answers in order: each item is one chat completion reply. */
function nvidia(replies: Array<{ content?: string; tool_calls?: Array<{ name: string; args: unknown }> }>) {
  const sent: Array<Record<string, unknown>> = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: { body: string }) => {
    const body = JSON.parse(init.body) as Record<string, unknown>; sent.push({ url, ...body });
    const r = replies.shift() ?? { content: "…" };
    return new Response(JSON.stringify({ choices: [{ message: { content: r.content ?? null, tool_calls: r.tool_calls?.map((t, i) => ({ id: `c${i}`, type: "function", function: { name: t.name, arguments: JSON.stringify(t.args) } })) } }] }), { status: 200 });
  }));
  return sent;
}

describe("Quick AI", () => {
  beforeEach(() => { forgetModels(); vi.stubEnv("NVIDIA_API_KEY", "nvapi-test"); vi.stubEnv("AI_ENABLED", "true"); });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  test("reads the person's own wallet through Jamii's API, as them, then answers", async () => {
    const { ctx, callApi, calls } = fakeCtx(), sent = nvidia([{ tool_calls: [{ name: "my_data", args: { what: "wallet" } }] }, { content: "Your Jamii Wallet has **KES 2,450**." }]);
    const userIdFake = vi.spyOn(await import("./kit"), "requireUser").mockResolvedValue("u1" as never);
    const r = await aiRoutes(callApi)["POST /ai/chat"](ctx, req("/ai/chat", { messages: [{ role: "user", content: "Nina pesa ngapi?" }] }));
    expect((r.json as { reply: string }).reply).toContain("2,450");
    expect(calls).toContain("GET /w/home");
    expect(callApi.mock.calls[0]?.[3]?.get("authorization")).toBe("Bearer tt_x"); // the person's own sign-in
    expect(sent[0]).toMatchObject({ model: "nvidia/nemotron-3-ultra-550b-a55b", reasoning_effort: "none", stream: false }); expect(sent[0]).not.toHaveProperty("chat_template_kwargs");
    expect((sent[0].tools as unknown[]).length).toBeGreaterThan(5);
    userIdFake.mockRestore();
  });

  test("posting and messaging come back as drafts; nothing is sent by the AI", async () => {
    const { ctx, callApi, calls } = fakeCtx();
    nvidia([{ tool_calls: [{ name: "propose_post", args: { text: "Weekend offer!", where: "onea" } }, { name: "propose_message", args: { to: "John", text: "Habari" } }] }, { content: "Your drafts are ready to check." }]);
    const spy = vi.spyOn(await import("./kit"), "requireUser").mockResolvedValue("u1" as never);
    const r = await aiRoutes(callApi)["POST /ai/chat"](ctx, req("/ai/chat", { messages: [{ role: "user", content: "Post my offer and tell John" }] }));
    const j = r.json as { actions: Array<{ kind: string }> };
    expect(j.actions.map((a) => a.kind)).toEqual(["post", "message"]);
    expect(calls.filter((c) => c.startsWith("POST"))).toEqual([]);
    spy.mockRestore();
  });

  test("only the owner can notify everyone or use admin mode", async () => {
    const { ctx, callApi } = fakeCtx({ admin: false });
    nvidia([{ tool_calls: [{ name: "propose_notify", args: { audience: "everyone", title: "Hi", body: "All" } }] }, { content: "Only the owner can do that." }]);
    const spy = vi.spyOn(await import("./kit"), "requireUser").mockResolvedValue("u1" as never);
    const routes = aiRoutes(callApi);
    const r = await routes["POST /ai/chat"](ctx, req("/ai/chat", { messages: [{ role: "user", content: "Notify everyone" }] }));
    expect((r.json as { actions: unknown[] }).actions).toEqual([]);
    await expect(routes["POST /ai/chat"](ctx, req("/ai/chat", { messages: [{ role: "user", content: "x" }], mode: "admin" }))).rejects.toThrow(/owner/);
    await expect(routes["POST /ai/admin/notify"](ctx, req("/ai/admin/notify", { title: "Hello" }))).rejects.toThrow(/owner/);
    spy.mockRestore();
  });

  test("daily limit and switched-off AI give clear answers", async () => {
    const spy = vi.spyOn(await import("./kit"), "requireUser").mockResolvedValue("u1" as never);
    const a = fakeCtx({ limitLeft: false });
    await expect(aiRoutes(a.callApi)["POST /ai/chat"](a.ctx, req("/ai/chat", { messages: [{ role: "user", content: "hi" }] }))).rejects.toThrow(/today/);
    vi.stubEnv("AI_ENABLED", "false");
    await expect(aiRoutes(a.callApi)["POST /ai/chat"](a.ctx, req("/ai/chat", { messages: [{ role: "user", content: "hi" }] }))).rejects.toThrow(/switched off/);
    spy.mockRestore();
  });

  test("search answers cite the web after looking in Jamii", async () => {
    const { ctx, callApi, calls } = fakeCtx();
    nvidia([{ content: "The SGR leaves Nairobi at 8am [1]." }]);
    const spy = vi.spyOn(await import("./kit"), "requireUser").mockResolvedValue("u1" as never);
    const r = await aiRoutes(callApi)["POST /ai/search"](ctx, req("/ai/search", { q: "sgr times" }));
    const j = r.json as { ai: { text: string; sources: Array<{ n: number; url: string }> } };
    expect(j.ai.text).toContain("[1]");
    expect(j.ai.sources[0]).toMatchObject({ n: 1, url: "https://krc.co.ke/sgr" });
    expect(calls[0]).toMatch(/^GET \/search\?q=/);
    spy.mockRestore();
  });

  test("a successful chat is not given back", async () => {
    const { ctx, callApi, refunds } = fakeCtx(); nvidia([{ content: "Hi!" }]);
    const spy = vi.spyOn(await import("./kit"), "requireUser").mockResolvedValue("u1" as never);
    await aiRoutes(callApi)["POST /ai/chat"](ctx, req("/ai/chat", { messages: [{ role: "user", content: "hi" }] }));
    expect(refunds).toEqual([]); spy.mockRestore();
  });

  test("NVIDIA rejects the key: clear 424 (not 502), and the daily use is given back", async () => {
    const { ctx, callApi, refunds } = fakeCtx();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ detail: "Authentication failed" }), { status: 401 })));
    const spy = vi.spyOn(await import("./kit"), "requireUser").mockResolvedValue("u1" as never);
    await expect(aiRoutes(callApi)["POST /ai/chat"](ctx, req("/ai/chat", { messages: [{ role: "user", content: "hi" }] }))).rejects.toMatchObject({ status: 424, code: "AI_KEY" });
    expect(refunds).toEqual(["chat"]); spy.mockRestore();
  });

  test("a key ID instead of the nvapi- secret is caught before calling NVIDIA", async () => {
    vi.stubEnv("NVIDIA_API_KEY", "1e3024c5-6556-4590-8559-08f0fe4e23d2");
    const { ctx, callApi, refunds } = fakeCtx(), f = vi.fn(); vi.stubGlobal("fetch", f);
    const spy = vi.spyOn(await import("./kit"), "requireUser").mockResolvedValue("u1" as never);
    await expect(aiRoutes(callApi)["POST /ai/chat"](ctx, req("/ai/chat", { messages: [{ role: "user", content: "hi" }] }))).rejects.toThrow(/nvapi-/);
    expect(f).not.toHaveBeenCalled(); expect(refunds).toEqual([]); spy.mockRestore(); // nothing was counted yet
  });

  test("network failure and timeouts are 424/408 and refunded", async () => {
    const { ctx, callApi, refunds } = fakeCtx();
    const spy = vi.spyOn(await import("./kit"), "requireUser").mockResolvedValue("u1" as never);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    await expect(aiRoutes(callApi)["POST /ai/doc"](ctx, req("/ai/doc", { text: "hello", action: "fix" }))).rejects.toMatchObject({ status: 424, code: "AI_NETWORK" });
    vi.stubGlobal("fetch", vi.fn(async () => { const e = new Error("aborted"); e.name = "AbortError"; throw e; }));
    await expect(aiRoutes(callApi)["POST /ai/doc"](ctx, req("/ai/doc", { text: "hello", action: "fix" }))).rejects.toMatchObject({ status: 408, code: "AI_TIMEOUT" });
    expect(refunds).toEqual(["chat", "chat"]); spy.mockRestore();
  });

  test("thinking switches are only sent to Nemotron models", async () => {
    vi.stubEnv("NVIDIA_MODEL", "meta/llama-3.3-70b-instruct");
    const { ctx, callApi } = fakeCtx(), sent = nvidia([{ content: "ok" }]);
    const spy = vi.spyOn(await import("./kit"), "requireUser").mockResolvedValue("u1" as never);
    await aiRoutes(callApi)["POST /ai/chat"](ctx, req("/ai/chat", { messages: [{ role: "user", content: "hi" }] }));
    expect(sent[0]).toMatchObject({ model: "meta/llama-3.3-70b-instruct" }); expect(sent[0]).not.toHaveProperty("chat_template_kwargs"); spy.mockRestore();
  });

  test("video from a photo keeps the photo in file storage, not in the job row", async () => {
    const { ctx, callApi, jobs, stored } = fakeCtx(), big = "A".repeat(2_000_000);
    const spy = vi.spyOn(await import("./kit"), "requireUser").mockResolvedValue("u1" as never);
    const r = await aiRoutes(callApi)["POST /ai/video"](ctx, req("/ai/video", { prompt: "waves", image: `data:image/jpeg;base64,${big}` }));
    expect(r.status).toBe(202);
    const input = JSON.parse(String(jobs[0].input)) as Record<string, unknown>;
    expect(input).toMatchObject({ imageId: "st1", prompt: "waves" }); expect(input).not.toHaveProperty("image");
    expect(String(jobs[0].input).length).toBeLessThan(1000); expect(stored[0].type).toBe("image/jpeg"); spy.mockRestore();
  });

  test("NVIDIA says bad request: retried with fewer extras, then answers; if it keeps refusing, its reason is shown", async () => {
    const spy = vi.spyOn(await import("./kit"), "requireUser").mockResolvedValue("u1" as never);
    const { ctx, callApi } = fakeCtx(), seen: Array<Record<string, unknown>> = [];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init: { body: string }) => {
      const b = JSON.parse(init.body) as Record<string, unknown>; seen.push(b);
      return "tool_choice" in b ? new Response(JSON.stringify({ error: "Bad request: tool_choice auto not supported" }), { status: 400 }) : new Response(JSON.stringify({ choices: [{ message: { content: "Habari!" } }] }), { status: 200 });
    }));
    const r = await aiRoutes(callApi)["POST /ai/chat"](ctx, req("/ai/chat", { messages: [{ role: "user", content: "hi" }] }));
    expect((r.json as { reply: string }).reply).toBe("Habari!"); expect(seen.length).toBe(2); expect(seen[1]).not.toHaveProperty("tool_choice");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Bad request: messages too long" }), { status: 400 })));
    await expect(aiRoutes(callApi)["POST /ai/chat"](ctx, req("/ai/chat", { messages: [{ role: "user", content: "hi" }] }))).rejects.toThrow(/messages too long/);
    spy.mockRestore();
  });

  test("NVIDIA switches the main model off (DEGRADED): Quick AI answers with a backup model from NVIDIA's live list", async () => {
    const spy = vi.spyOn(await import("./kit"), "requireUser").mockResolvedValue("u1" as never);
    const { ctx, callApi, refunds } = fakeCtx(), asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: { body?: string }) => {
      if (url.endsWith("/models")) return new Response(JSON.stringify({ data: [{ id: "nvidia/nemotron-3-ultra-550b-a55b" }, { id: "nvidia/llama-3.2-nv-embedqa-1b-v2" }, { id: "moonshotai/kimi-k3" }, { id: "meta/llama-3.3-70b-instruct" }] }), { status: 200 });
      const b = JSON.parse(init?.body ?? "{}") as { model: string }; asked.push(b.model);
      if (b.model.includes("nemotron-3-ultra")) return new Response(JSON.stringify({ status: 400, title: "Bad Request", detail: "Function id '948fe171': DEGRADED function cannot be invoked" }), { status: 400 });
      return new Response(JSON.stringify({ choices: [{ message: { content: "Habari! Niko hapa." } }] }), { status: 200 });
    }));
    const r = await aiRoutes(callApi)["POST /ai/chat"](ctx, req("/ai/chat", { messages: [{ role: "user", content: "Hello" }] }));
    expect((r.json as { reply: string; model: string }).reply).toBe("Habari! Niko hapa.");
    expect((r.json as { model: string }).model).toBe("moonshotai/kimi-k3");
    expect(asked[0]).toBe("nvidia/nemotron-3-ultra-550b-a55b"); expect(asked).not.toContain("nvidia/llama-3.2-nv-embedqa-1b-v2");
    expect(refunds).toEqual([]);
    // every model down: one clear message, and the daily use is given back
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ detail: "DEGRADED function cannot be invoked" }), { status: 400 })));
    await expect(aiRoutes(callApi)["POST /ai/chat"](ctx, req("/ai/chat", { messages: [{ role: "user", content: "Hello" }] }))).rejects.toMatchObject({ code: "AI_DOWN" });
    expect(refunds).toEqual(["chat"]);
    spy.mockRestore();
  });

  test("NVIDIA down: Claude answers instead, uses Jamii tools, and follows API version 2026-10-21", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    const spy = vi.spyOn(await import("./kit"), "requireUser").mockResolvedValue("u1" as never);
    const { ctx, callApi, calls, refunds } = fakeCtx(), toClaude: Array<{ headers: Record<string, string>; body: Record<string, unknown> }> = [];
    let round = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: { body?: string; headers?: Record<string, string> }) => {
      if (url.endsWith("/models")) return new Response(JSON.stringify({ data: [] }), { status: 200 });
      if (url.includes("api.anthropic.com")) {
        const body = JSON.parse(init?.body ?? "{}") as Record<string, unknown>; toClaude.push({ headers: init?.headers ?? {}, body });
        round++;
        if (round === 1) return new Response(JSON.stringify({ content: [{ type: "text", text: "Let me check." }, { type: "tool_use", id: "tu_1", name: "my_data", input: { what: "wallet" } }], stop_reason: "tool_use" }), { status: 200 });
        return new Response(JSON.stringify({ content: [{ type: "text", text: "Una KES 2,450 kwenye wallet." }], stop_reason: "end_turn" }), { status: 200 });
      }
      return new Response(JSON.stringify({ detail: "Function id 'x': DEGRADED function cannot be invoked" }), { status: 400 });
    }));
    const r = await aiRoutes(callApi)["POST /ai/chat"](ctx, req("/ai/chat", { messages: [{ role: "user", content: "Nina pesa ngapi?" }] }));
    expect(r.json).toMatchObject({ reply: "Una KES 2,450 kwenye wallet.", model: "claude-sonnet-5-5" });
    expect(calls).toContain("GET /w/home");
    expect(toClaude[0].headers).toMatchObject({ "x-api-key": "sk-ant-test", "anthropic-version": "2026-10-21" });
    expect(toClaude[0].body).not.toHaveProperty("temperature"); expect(toClaude[0].body).not.toHaveProperty("top_p");
    expect(typeof toClaude[0].body.system).toBe("string");
    expect((toClaude[0].body.tools as Array<{ name: string; input_schema: unknown }>).find((t) => t.name === "my_data")?.input_schema).toBeTruthy();
    // the tool's answer goes back to Claude as a tool_result after its tool_use
    const second = toClaude[1].body.messages as Array<{ role: string; content: Array<{ type: string; tool_use_id?: string }> }>;
    expect(second.at(-2)?.content.some((b) => b.type === "tool_use")).toBe(true);
    expect(second.at(-1)).toMatchObject({ role: "user", content: [{ type: "tool_result", tool_use_id: "tu_1" }] });
    expect(refunds).toEqual([]);
    spy.mockRestore();
  });

  test("with only a Claude key (or AI_PREFER=claude) Claude answers first; pictures still need NVIDIA", async () => {
    vi.stubEnv("NVIDIA_API_KEY", ""); vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    const spy = vi.spyOn(await import("./kit"), "requireUser").mockResolvedValue("u1" as never);
    const { ctx, callApi } = fakeCtx(), hosts: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => { hosts.push(new URL(url).hostname); return new Response(JSON.stringify({ content: [{ type: "text", text: "Habari!" }] }), { status: 200 }); }));
    expect((await aiRoutes(callApi)["POST /ai/chat"](ctx, req("/ai/chat", { messages: [{ role: "user", content: "hi" }] }))).json).toMatchObject({ reply: "Habari!" });
    expect(hosts).toEqual(["api.anthropic.com"]);
    await expect(aiRoutes(callApi)["POST /ai/image"](ctx, req("/ai/image", { prompt: "a red bus", improve: false }))).rejects.toThrow(/needs the NVIDIA key/);
    vi.stubEnv("NVIDIA_API_KEY", "nvapi-test"); vi.stubEnv("AI_PREFER", "claude"); hosts.length = 0;
    await aiRoutes(callApi)["POST /ai/chat"](ctx, req("/ai/chat", { messages: [{ role: "user", content: "hi" }] }));
    expect(hosts).toEqual(["api.anthropic.com"]);
    spy.mockRestore();
  });

  test("helpers: think blocks are hidden and editor plans are read from the reply", () => {
    expect(clean("<think>hmm</think>Hello")).toBe("Hello");
    expect(jsonFrom('Sure!\n```json\n{"say":"Brighter","set":{"brightness":130}}\n```')).toEqual({ say: "Brighter", set: { brightness: 130 } });
  });
});
describe("Quick AI saved state", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
  const person = (t: ReturnType<typeof convexTest>) => t.run((ctx) => ctx.db.insert("ttUsers", { phone: "254712000001", name: "MARY", roles: ["client"], status: "active", pinFails: 0, lang: "en", qrCode: "AQ1", referralCode: "R1", networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000 }));

  test("a use is counted, then given back; it never goes below zero", async () => {
    const t = convexTest(schema, modules), userId = await person(t);
    await t.mutation(internal.jamii.ai.data.use, { userId, kind: "chat", admin: false });
    await t.mutation(internal.jamii.ai.data.use, { userId, kind: "chat", admin: false });
    await t.mutation(internal.jamii.ai.data.refund, { userId, kind: "chat" });
    expect((await t.query(internal.jamii.ai.data.usage, { userId, admin: false })).chat).toBe(149);
    await t.mutation(internal.jamii.ai.data.refund, { userId, kind: "chat" });
    await t.mutation(internal.jamii.ai.data.refund, { userId, kind: "chat" });
    expect((await t.query(internal.jamii.ai.data.usage, { userId, admin: false })).chat).toBe(150);
  });

  test("video job: photo is read back from storage, sent to the model, then deleted; a failed job refunds the video", async () => {
    vi.stubEnv("NVIDIA_API_KEY", "nvapi-test");
    const t = convexTest(schema, modules), userId = await person(t);
    const imageId = await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array([1, 2, 3, 4])], { type: "image/png" })));
    await t.mutation(internal.jamii.ai.data.use, { userId, kind: "video", admin: false });
    const id = await t.run((ctx) => ctx.db.insert("ttAiJobs", { userId, kind: "video", status: "working", prompt: "waves", input: JSON.stringify({ prompt: "waves", seconds: 2, shape: "9_16", imageId }) }));
    let sent: Record<string, unknown> = {};
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init: { body: string }) => { sent = JSON.parse(init.body); return new Response(JSON.stringify({ b64_video: btoa("mp4data") }), { status: 200 }); }));
    await t.action(internal.jamii.ai.data.runVideo, { id });
    expect(sent).toMatchObject({ model_mode: "image2video", input_reference: "data:image/png;base64,AQIDBA==" });
    const job = await t.query(internal.jamii.ai.data.job, { id, userId });
    expect(job?.status).toBe("done"); expect(job?.url).toBeTruthy();
    expect(await t.run((ctx) => ctx.storage.get(imageId))).toBeNull();
    expect((await t.query(internal.jamii.ai.data.usage, { userId, admin: false })).video).toBe(5); // success: still counted

    const id2 = await t.run((ctx) => ctx.db.insert("ttAiJobs", { userId, kind: "video", status: "working", prompt: "x", input: JSON.stringify({ prompt: "x", seconds: 2, shape: "9_16" }) }));
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    await t.action(internal.jamii.ai.data.runVideo, { id: id2 });
    expect((await t.query(internal.jamii.ai.data.job, { id: id2, userId }))?.status).toBe("failed");
    expect((await t.query(internal.jamii.ai.data.usage, { userId, admin: false })).video).toBe(6); // failure: given back
  });
});

// NVIDIA's rules for Nemotron 3 Ultra (build.nvidia.com API reference): turns alternate, user last; reasoning_effort; 202 = pending
describe("NVIDIA request rules", () => {
  beforeEach(() => { forgetModels(); vi.stubEnv("NVIDIA_API_KEY", "nvapi-test"); vi.stubEnv("AI_ENABLED", "true"); });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
  const ok = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: "stop" }] }), { status: 200 });

  test("two questions in a row (the first got no answer) become one turn, so NVIDIA does not refuse the chat", () => {
    const t = tidy([{ role: "system", content: "s" }, { role: "assistant", content: "hello" }, { role: "user", content: "a" }, { role: "user", content: "b" }, { role: "assistant", content: "x" }, { role: "assistant", content: "y" }, { role: "user", content: "c" }]);
    expect(t.map((m) => m.role)).toEqual(["system", "user", "assistant", "user"]);
    expect(t[1].content).toBe("a\n\nb");
  });

  test("thinking off is reasoning_effort none; thinking on is medium", async () => {
    const sent: Array<Record<string, unknown>> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: { body?: string }) => { if (String(url).endsWith("/models")) return new Response("{}", { status: 500 }); sent.push(JSON.parse(init?.body ?? "{}")); return ok("Habari"); }));
    await chat([{ role: "user", content: "hi" }]);
    await chat([{ role: "user", content: "hi" }], { think: true });
    expect(sent[0]).toMatchObject({ reasoning_effort: "none", stream: false });
    expect(sent[1]).toMatchObject({ reasoning_effort: "medium" });
  });

  test("202 (still working) is followed until the answer is ready", async () => {
    const urls: string[] = []; let polls = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      urls.push(String(url));
      if (String(url).endsWith("/models")) return new Response("{}", { status: 500 });
      if (String(url).includes("/pexec/status/")) return ++polls < 2 ? new Response("", { status: 202, headers: { "NVCF-REQID": "req-1" } }) : ok("Done thinking");
      return new Response("", { status: 202, headers: { "NVCF-REQID": "req-1" } });
    }));
    const r = await chat([{ role: "user", content: "hi" }]);
    expect(r.content).toBe("Done thinking");
    expect(urls.filter((u) => u.endsWith("/pexec/status/req-1"))).toHaveLength(2);
  });

  test("a model that refuses tools still answers, without them", async () => {
    const sent: Array<Record<string, unknown>> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: { body?: string }) => {
      if (String(url).endsWith("/models")) return new Response("{}", { status: 500 });
      const b = JSON.parse(init?.body ?? "{}"); sent.push(b);
      return b.tools ? new Response(JSON.stringify({ detail: "tools not supported" }), { status: 422 }) : ok("Answer without lookups");
    }));
    const r = await chat([{ role: "user", content: "hi" }], { tools: [{ type: "function", function: { name: "x", description: "x", parameters: { type: "object", properties: {} } } }] });
    expect(r.content).toBe("Answer without lookups");
    expect(sent.at(-1)).not.toHaveProperty("tools");
  });
});