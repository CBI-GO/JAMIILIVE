// 19. NEW FILE: convex/jamii/plus/automation.ts
/**
 * Batch 15 — Jamii Automation: "when this happens (trigger), if these details match (conditions), do this (action)".
 *   GET /automation · POST /automation · PATCH/DELETE /automation/:id
 *   POST /automation/:id/test     try the rule with sample details: nothing real is sent, the run is marked as a test
 *   GET  /automation/runs         run history (newest first) · POST /automation/runs/:id/retry (a failed run, once more)
 * Actions only reach the rule's own owner (a notice, or a Hub task), so a rule can never message other people.
 * A rule runs at most once per event (see emit() in common.ts); "test mode" rules write down what they would have done.
 */
import { v } from "convex/values";
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { QueryCtx } from "../../_generated/server";
import type { Doc } from "../../_generated/dataModel";
import type { Ask, Handlers } from "../core/area";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import { fail } from "../kit";
import { ACTIONS, OPS, TRIGGERS, emit, gated, recordJob, rowOf, runRule } from "./common";

const MAX_RULES = 30;
const RULE = z.object({
  name: z.string().trim().min(2, "Name the rule").max(80),
  trigger: z.string().refine((t) => t in TRIGGERS, "Pick what starts the rule"),
  conditions: z.array(z.object({ field: z.string().max(30), op: z.enum(OPS), value: z.string().trim().max(100) })).max(5).default([]),
  action: z.object({ kind: z.enum(ACTIONS), title: z.string().trim().min(1, "Write what the notice or task should say").max(140), body: z.string().trim().max(300).optional() }),
  enabled: z.boolean().default(true), testMode: z.boolean().default(true),
});
const ruleOut = (x: Doc<"ttAutoRules">) => ({
  id: x._id, name: x.name, trigger: x.trigger, trigger_label: TRIGGERS[x.trigger]?.label ?? x.trigger, conditions: x.conditions, action: x.action,
  enabled: x.enabled, test_mode: x.testMode, runs: x.runs, last_run_at: x.lastRunAt ? new Date(x.lastRunAt).toISOString() : null,
});
const ruleIn = async (ctx: QueryCtx, r: Ask, id: string) => { const x = await rowOf(ctx, "ttAutoRules", id, "That rule"); if (x.userId !== r.userId) throw fail(404, "That rule was not found", "NOT_FOUND"); return x; };
const checkFields = (b: { trigger: string; conditions: Array<{ field: string }> }) => {
  for (const c of b.conditions) if (!TRIGGERS[b.trigger].fields.includes(c.field)) throw fail(400, `“${c.field}” is not a detail of this trigger. Use: ${TRIGGERS[b.trigger].fields.join(", ")}`, "BAD_FIELD");
};

export const handlers: Handlers = gated("automation", {
  "GET /automation": read("user", async (ctx, r) => ({
    items: (await ctx.db.query("ttAutoRules").withIndex("by_userId_and_trigger", (q) => q.eq("userId", r.userId)).take(MAX_RULES)).map(ruleOut),
    triggers: Object.entries(TRIGGERS).map(([key, t]) => ({ key, label: t.label, fields: t.fields })), ops: OPS, actions: ACTIONS,
  })),
  "POST /automation": write("user", async (ctx, r) => {
    const b = r.body(RULE); checkFields(b);
    if ((await ctx.db.query("ttAutoRules").withIndex("by_userId_and_trigger", (q) => q.eq("userId", r.userId)).take(MAX_RULES + 1)).length >= MAX_RULES) throw fail(400, `Up to ${MAX_RULES} rules`, "TOO_MANY");
    const id = await ctx.db.insert("ttAutoRules", { userId: r.userId, name: b.name, trigger: b.trigger, conditions: b.conditions, action: { kind: b.action.kind, title: b.action.title, body: b.action.body || undefined }, enabled: b.enabled, testMode: b.testMode, runs: 0, updatedAt: Date.now() });
    return created({ rule: ruleOut((await ctx.db.get("ttAutoRules", id))!) });
  }),
  "PATCH /automation/:id": write("user", async (ctx, r) => {
    const x = await ruleIn(ctx, r, r.params.id), b = r.body(RULE.partial());
    const next = { trigger: b.trigger ?? x.trigger, conditions: b.conditions ?? x.conditions };
    checkFields(next);
    await ctx.db.patch("ttAutoRules", x._id, {
      ...(b.name ? { name: b.name } : {}), trigger: next.trigger, conditions: next.conditions, ...(b.action ? { action: { kind: b.action.kind, title: b.action.title, body: b.action.body || undefined } } : {}),
      ...(b.enabled !== undefined ? { enabled: b.enabled } : {}), ...(b.testMode !== undefined ? { testMode: b.testMode } : {}), updatedAt: Date.now(),
    });
    return { rule: ruleOut((await ctx.db.get("ttAutoRules", x._id))!) };
  }),
  "DELETE /automation/:id": write("user", async (ctx, r) => {
    const x = await ruleIn(ctx, r, r.params.id);
    for (const run of await ctx.db.query("ttAutoRuns").withIndex("by_ruleId_and_eventKey", (q) => q.eq("ruleId", x._id)).take(1000)) await ctx.db.delete("ttAutoRuns", run._id);
    await ctx.db.delete("ttAutoRules", x._id);
    return { ok: true };
  }),
  "POST /automation/:id/test": write("user", async (ctx, r) => {
    const x = await ruleIn(ctx, r, r.params.id), { data } = r.body(z.object({ data: z.record(z.string().max(30), z.string().max(200)).default({}) }));
    const res = await runRule(ctx, x, `test:${Date.now()}`, data, true);
    return { matched: res.ran, detail: res.detail };
  }),
  "GET /automation/runs": read("user", async (ctx, r) => {
    const rules = new Map((await ctx.db.query("ttAutoRules").withIndex("by_userId_and_trigger", (q) => q.eq("userId", r.userId)).take(MAX_RULES)).map((x) => [x._id as string, x.name]));
    return { items: (await ctx.db.query("ttAutoRuns").withIndex("by_userId", (q) => q.eq("userId", r.userId)).order("desc").take(200)).map((x) => ({ id: x._id, rule: rules.get(x.ruleId) ?? "Deleted rule", rule_id: x.ruleId, test: x.test, ok: x.ok, detail: x.detail, at: new Date(x._creationTime).toISOString() })) };
  }),
  "POST /automation/runs/:id/retry": write("user", async (ctx, r) => {
    const run = await rowOf(ctx, "ttAutoRuns", r.params.id, "That run");
    if (run.userId !== r.userId) throw fail(404, "That run was not found", "NOT_FOUND");
    if (run.ok) throw fail(400, "Only a failed run can be tried again", "NOT_FAILED");
    const rule = await ruleIn(ctx, r, run.ruleId);
    // the same event key with a retry mark, so a retry also happens only once
    const key = `${run.eventKey}:retry`;
    if (await ctx.db.query("ttAutoRuns").withIndex("by_ruleId_and_eventKey", (q) => q.eq("ruleId", rule._id).eq("eventKey", key)).first()) throw fail(400, "This run was already tried again", "ALREADY_RETRIED");
    const res = await runRule(ctx, { ...rule, conditions: [] }, key, {}, rule.testMode);
    return { ok: true, detail: res.detail };
  }),
});

/** Every morning at 07:00 Nairobi (crons.ts): rules with the "daily" trigger. */
export const runDaily = internalMutation({
  args: {},
  handler: async (ctx) => {
    const started = Date.now(), today = new Date(Date.now() + 3 * 3600_000), key = `daily:${today.toISOString().slice(0, 10)}`;
    const weekday = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][today.getUTCDay()];
    const owners = new Set<string>(), seen: Doc<"ttAutoRules">[] = [];
    for (const x of await ctx.db.query("ttAutoRules").take(5000)) if (x.trigger === "daily" && x.enabled) { seen.push(x); owners.add(x.userId); }
    for (const u of owners) await emit(ctx, seen.find((x) => x.userId === u)!.userId, "daily", key, { weekday });
    await recordJob(ctx, "automation_daily", started, `${seen.length} daily rules for ${owners.size} people`);
    return { rules: seen.length };
  },
});

export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });