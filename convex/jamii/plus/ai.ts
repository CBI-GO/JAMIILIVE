// 18. NEW FILE: convex/jamii/plus/ai.ts
/**
 * Batch 13 — Quick AI that remembers, under the person's control.
 *   GET/PUT /ai/settings                 memory off | on | paused, and custom instructions
 *   GET/POST/DELETE /ai/memory (personal) · GET/POST/DELETE /ai/memory/business (the business the app acts for) · PATCH/DELETE /ai/memory/:id
 *   GET/POST /ai/prompts · PATCH/DELETE /ai/prompts/:id · POST /ai/prompts/:id/used
 *   GET/POST /ai/projects · GET/PATCH/DELETE /ai/projects/:id · POST /ai/projects/:id/items · DELETE /ai/projects/:id/items/:itemId
 * Deleting a memory removes it from the database: it can never come back in an answer. Business memory is kept per
 * business and is only read while the person is a member of that business; it never mixes with personal memory.
 */
import { v } from "convex/values";
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import type { Ask, Handlers } from "../core/area";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import { fail } from "../kit";
import { clip, gated, getPref, rowOf, setPref } from "./common";

const MAX_MEMORY = 100, MAX_PROMPTS = 200, MAX_PROJECTS = 50, MAX_PROJECT_ITEMS = 200;
const MODES = ["off", "on", "paused"] as const;

const memOut = (x: Doc<"ttAiMemory">) => ({ id: x._id, text: x.text, business: !!x.merchantId, updated_at: new Date(x.updatedAt).toISOString() });
async function activeMember(ctx: QueryCtx, merchantId: Id<"ttMerchants">, userId: Id<"ttUsers">) {
  const m = await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", merchantId).eq("userId", userId)).first();
  return !!m && m.status === "active";
}
/** The business the app acts for (staff routes only), checked again as an active membership. */
async function scope(ctx: QueryCtx, r: Ask, business: boolean): Promise<Id<"ttMerchants"> | undefined> {
  if (!business) return undefined;
  const m = r.m;
  if (!(await activeMember(ctx, m._id, r.userId))) throw fail(403, "You are not a member of this business", "FORBIDDEN");
  return m._id;
}
const memIn = async (ctx: QueryCtx, r: Ask, id: string) => { const x = await rowOf(ctx, "ttAiMemory", id, "That memory"); if (x.userId !== r.userId) throw fail(404, "That memory was not found", "NOT_FOUND"); return x; };
const promptIn = async (ctx: QueryCtx, r: Ask, id: string) => { const x = await rowOf(ctx, "ttAiPrompts", id, "That prompt"); if (x.userId !== r.userId) throw fail(404, "That prompt was not found", "NOT_FOUND"); return x; };
const projectIn = async (ctx: QueryCtx, r: Ask, id: string) => { const x = await rowOf(ctx, "ttAiProjects", id, "That project"); if (x.userId !== r.userId) throw fail(404, "That project was not found", "NOT_FOUND"); return x; };
const projOut = (x: Doc<"ttAiProjects">, items = false) => ({ id: x._id, name: x.name, notes: x.notes ?? "", count: x.items.length, updated_at: new Date(x.updatedAt).toISOString(), ...(items ? { items: [...x.items].reverse().map((i) => ({ ...i, at: new Date(i.at).toISOString() })) } : {}) });

const memRows = (ctx: QueryCtx, userId: Id<"ttUsers">, merchantId: Id<"ttMerchants"> | undefined, n = MAX_MEMORY) =>
  ctx.db.query("ttAiMemory").withIndex("by_userId_and_merchantId", (q) => q.eq("userId", userId).eq("merchantId", merchantId)).take(n);
async function memList(ctx: QueryCtx, r: Ask, merchantId: Id<"ttMerchants"> | undefined) {
  return { items: (await memRows(ctx, r.userId, merchantId)).sort((a, b) => b.updatedAt - a.updatedAt).map(memOut), mode: (await getPref(ctx, r.userId, "ai_memory")) ?? "off", business: merchantId ? (await ctx.db.get("ttMerchants", merchantId))?.name ?? null : null };
}
async function memAdd(ctx: MutationCtx, r: Ask, merchantId: Id<"ttMerchants"> | undefined) {
  const b = r.body(z.object({ text: z.string().trim().min(3, "Write what Quick AI should remember").max(500) }));
  if (((await getPref(ctx, r.userId, "ai_memory")) ?? "off") === "off") throw fail(400, "Turn memory on first (Quick AI → Memory)", "MEMORY_OFF");
  const all = await memRows(ctx, r.userId, merchantId, MAX_MEMORY + 1);
  if (all.length >= MAX_MEMORY) throw fail(400, `Quick AI keeps up to ${MAX_MEMORY} memories here. Delete some first.`, "TOO_MANY");
  if (all.some((x) => x.text.toLowerCase() === b.text.toLowerCase())) throw fail(400, "Quick AI already remembers that", "DUPLICATE");
  const id = await ctx.db.insert("ttAiMemory", { userId: r.userId, merchantId, text: b.text, updatedAt: Date.now() });
  return created({ memory: memOut((await ctx.db.get("ttAiMemory", id))!) });
}
async function memClear(ctx: MutationCtx, r: Ask, merchantId: Id<"ttMerchants"> | undefined) {
  let n = 0;
  for (const x of await memRows(ctx, r.userId, merchantId, MAX_MEMORY + 50)) { await ctx.db.delete("ttAiMemory", x._id); n++; }
  return { deleted: n };
}

export const handlers: Handlers = gated("ai", {
  // ---------------- settings ----------------
  "GET /ai/settings": read("user", async (ctx, r) => ({ memory: (await getPref(ctx, r.userId, "ai_memory")) ?? "off", instructions: (await getPref(ctx, r.userId, "ai_instructions")) ?? "" })),
  "PUT /ai/settings": write("user", async (ctx, r) => {
    const b = r.body(z.object({ memory: z.enum(MODES).optional(), instructions: z.string().trim().max(1000).optional() }));
    if (b.memory) await setPref(ctx, r.userId, "ai_memory", b.memory === "off" ? null : b.memory);
    if (b.instructions !== undefined) await setPref(ctx, r.userId, "ai_instructions", b.instructions || null);
    return { memory: (await getPref(ctx, r.userId, "ai_memory")) ?? "off", instructions: (await getPref(ctx, r.userId, "ai_instructions")) ?? "" };
  }),

  // ---------------- memory ----------------
  "GET /ai/memory": read("user", async (ctx, r) => memList(ctx, r, undefined)),
  "GET /ai/memory/business": read("staff", async (ctx, r) => memList(ctx, r, await scope(ctx, r, true))),
  "POST /ai/memory": write("user", async (ctx, r) => memAdd(ctx, r, undefined)),
  "POST /ai/memory/business": write("staff", async (ctx, r) => memAdd(ctx, r, await scope(ctx, r, true))),
  "PATCH /ai/memory/:id": write("user", async (ctx, r) => {
    const x = await memIn(ctx, r, r.params.id), { text } = r.body(z.object({ text: z.string().trim().min(3).max(500) }));
    await ctx.db.patch("ttAiMemory", x._id, { text, updatedAt: Date.now() });
    return { memory: memOut((await ctx.db.get("ttAiMemory", x._id))!) };
  }),
  "DELETE /ai/memory/:id": write("user", async (ctx, r) => { await ctx.db.delete("ttAiMemory", (await memIn(ctx, r, r.params.id))._id); return { ok: true }; }),
  "DELETE /ai/memory": write("user", async (ctx, r) => memClear(ctx, r, undefined)),
  "DELETE /ai/memory/business": write("staff", async (ctx, r) => memClear(ctx, r, await scope(ctx, r, true))),

  // ---------------- prompt library ----------------
  "GET /ai/prompts": read("user", async (ctx, r) => ({
    items: (await ctx.db.query("ttAiPrompts").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(MAX_PROMPTS)).sort((a, b) => b.uses - a.uses || b.updatedAt - a.updatedAt).map((x) => ({ id: x._id, title: x.title, body: x.body, folder: x.folder ?? null, uses: x.uses })),
  })),
  "POST /ai/prompts": write("user", async (ctx, r) => {
    const b = r.body(z.object({ title: z.string().trim().min(1, "Name the prompt").max(80), body: z.string().trim().min(3, "Write the prompt").max(4000), folder: z.string().trim().max(40).optional() }));
    if ((await ctx.db.query("ttAiPrompts").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(MAX_PROMPTS + 1)).length >= MAX_PROMPTS) throw fail(400, `Up to ${MAX_PROMPTS} saved prompts`, "TOO_MANY");
    return created({ id: await ctx.db.insert("ttAiPrompts", { userId: r.userId, title: b.title, body: b.body, folder: b.folder || undefined, uses: 0, updatedAt: Date.now() }) });
  }),
  "PATCH /ai/prompts/:id": write("user", async (ctx, r) => {
    const x = await promptIn(ctx, r, r.params.id), b = r.body(z.object({ title: z.string().trim().min(1).max(80).optional(), body: z.string().trim().min(3).max(4000).optional(), folder: z.string().trim().max(40).nullable().optional() }));
    await ctx.db.patch("ttAiPrompts", x._id, { ...(b.title ? { title: b.title } : {}), ...(b.body ? { body: b.body } : {}), ...(b.folder !== undefined ? { folder: b.folder || undefined } : {}), updatedAt: Date.now() });
    return { ok: true };
  }),
  "DELETE /ai/prompts/:id": write("user", async (ctx, r) => { await ctx.db.delete("ttAiPrompts", (await promptIn(ctx, r, r.params.id))._id); return { ok: true }; }),
  "POST /ai/prompts/:id/used": write("user", async (ctx, r) => { const x = await promptIn(ctx, r, r.params.id); await ctx.db.patch("ttAiPrompts", x._id, { uses: x.uses + 1 }); return { ok: true }; }),

  // ---------------- projects (saved answers, pictures and links) ----------------
  "GET /ai/projects": read("user", async (ctx, r) => ({ items: (await ctx.db.query("ttAiProjects").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(MAX_PROJECTS)).sort((a, b) => b.updatedAt - a.updatedAt).map((x) => projOut(x)) })),
  "POST /ai/projects": write("user", async (ctx, r) => {
    const b = r.body(z.object({ name: z.string().trim().min(1, "Name the project").max(60), notes: z.string().trim().max(4000).optional() }));
    if ((await ctx.db.query("ttAiProjects").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(MAX_PROJECTS + 1)).length >= MAX_PROJECTS) throw fail(400, `Up to ${MAX_PROJECTS} projects`, "TOO_MANY");
    return created({ id: await ctx.db.insert("ttAiProjects", { userId: r.userId, name: b.name, notes: b.notes || undefined, items: [], updatedAt: Date.now() }) });
  }),
  "GET /ai/projects/:id": read("user", async (ctx, r) => ({ project: projOut(await projectIn(ctx, r, r.params.id), true) })),
  "PATCH /ai/projects/:id": write("user", async (ctx, r) => {
    const x = await projectIn(ctx, r, r.params.id), b = r.body(z.object({ name: z.string().trim().min(1).max(60).optional(), notes: z.string().trim().max(4000).optional() }));
    await ctx.db.patch("ttAiProjects", x._id, { ...(b.name ? { name: b.name } : {}), ...(b.notes !== undefined ? { notes: b.notes || undefined } : {}), updatedAt: Date.now() });
    return { ok: true };
  }),
  "DELETE /ai/projects/:id": write("user", async (ctx, r) => { await ctx.db.delete("ttAiProjects", (await projectIn(ctx, r, r.params.id))._id); return { ok: true }; }),
  "POST /ai/projects/:id/items": write("user", async (ctx, r) => {
    const x = await projectIn(ctx, r, r.params.id), b = r.body(z.object({ kind: z.enum(["answer", "image", "link", "note"]), title: z.string().trim().min(1).max(120), body: z.string().max(20_000) }));
    if (b.kind !== "answer" && b.kind !== "note" && !/^https:\/\//i.test(b.body) && !b.body.startsWith("/")) throw fail(400, "Pictures and links must be an https address", "BAD_LINK");
    if (x.items.length >= MAX_PROJECT_ITEMS) throw fail(400, `A project keeps up to ${MAX_PROJECT_ITEMS} items`, "TOO_MANY");
    const id = `i${Date.now().toString(36)}${x.items.length}`;
    await ctx.db.patch("ttAiProjects", x._id, { items: [...x.items, { id, kind: b.kind, title: b.title, body: b.body, at: Date.now() }], updatedAt: Date.now() });
    return created({ id });
  }),
  "DELETE /ai/projects/:id/items/:itemId": write("user", async (ctx, r) => {
    const x = await projectIn(ctx, r, r.params.id);
    await ctx.db.patch("ttAiProjects", x._id, { items: x.items.filter((i) => i.id !== r.params.itemId), updatedAt: Date.now() });
    return { ok: true };
  }),
});

/**
 * What Quick AI is told about this person before answering (ai/routes.ts): their custom instructions, and — only when memory is
 * on (not off, not paused) — their personal memories plus the memories for the business the app acts for, if they still work there.
 */
export const memoryFor = internalQuery({
  args: { userId: v.id("ttUsers"), wanted: v.optional(v.string()) },
  returns: v.string(),
  handler: async (ctx, a) => {
    const parts: string[] = [], instructions = await getPref(ctx, a.userId, "ai_instructions");
    if (instructions) parts.push(`The person's own instructions for you (follow them unless unsafe): ${clip(instructions, 1000)}`);
    if ((await getPref(ctx, a.userId, "ai_memory")) === "on") {
      const mine = await ctx.db.query("ttAiMemory").withIndex("by_userId_and_merchantId", (q) => q.eq("userId", a.userId).eq("merchantId", undefined)).take(MAX_MEMORY);
      if (mine.length) parts.push(`Things the person asked you to remember about them:\n${mine.map((x) => `- ${clip(x.text, 300)}`).join("\n")}`);
      const mid = a.wanted ? ctx.db.normalizeId("ttMerchants", a.wanted) : null;
      if (mid && (await activeMember(ctx, mid, a.userId))) {
        const biz = await ctx.db.query("ttAiMemory").withIndex("by_userId_and_merchantId", (q) => q.eq("userId", a.userId).eq("merchantId", mid)).take(MAX_MEMORY);
        const name = (await ctx.db.get("ttMerchants", mid))?.name ?? "their business";
        if (biz.length) parts.push(`Notes the person keeps about ${name} (use only for questions about this business):\n${biz.map((x) => `- ${clip(x.text, 300)}`).join("\n")}`);
      }
    }
    return parts.length ? `\n\n${parts.join("\n\n")}\nNever claim to know anything else about the person, and never say you can open records their own Jamii screens cannot show.` : "";
  },
});

export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });