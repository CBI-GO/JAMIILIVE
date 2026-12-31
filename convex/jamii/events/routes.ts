/** Jamii "events" HTTP routes. Most are in data.ts; paying for a group asks for money. */
import { z } from "zod";
import { internal } from "../../_generated/api";
import type { Routes } from "../kit";
import { asHttpError, parse, requireUser } from "../kit";
import { bad } from "../lib";
import { routesFrom } from "../core/area";
import { howShape, payNow } from "../wallet/pay";
import { handlers } from "./data";

const D = internal.jamii.events.data;
export const routes: Routes = {
  ...routesFrom(handlers, D.get, D.post),
  "POST /social/events/:id/group-pay": async (ctx, req) => {
    const userId = await requireUser(ctx, req), b = parse(z.object({ phones: z.array(z.string().max(20)).max(9).default([]), includeMe: z.boolean().default(true), tier: z.string().max(10).optional(), ...howShape }), req.body), s = await ctx.runMutation(D.startGroup, { userId, eventId: req.params.id, phones: b.phones, includeMe: b.includeMe, tier: b.tier });
    try {
      const r = await payNow(ctx, s.charge, b, userId);
      if (r.status === "failed") throw bad(r.message || "Prompt failed", "PROMPT_FAILED");
      if (r.status === "duplicate") throw bad("A prompt is already waiting on your phone", "PROMPT_WAITING");
      await ctx.runMutation(D.groupStarted, { id: s.groupId, paymentId: r.paymentId });
      return { status: 201, json: { groupId: s.groupId, paymentId: r.paymentId, amount: s.amount, count: s.people.length, people: s.people, status: "PENDING", step: r.step, message: "Check your phone and enter your PIN" } };
    } catch (e) { await ctx.runMutation(D.groupStarted, { id: s.groupId }); throw asHttpError(e); }
  },
};