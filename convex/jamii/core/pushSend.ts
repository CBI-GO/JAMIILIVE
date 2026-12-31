"use node";
/**
 * Sends new notices as push notifications (see push.ts). Runs every 20 seconds from convex/crons.ts.
 * Does nothing until VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are set. A device that is gone (404/410) is forgotten.
 */
import * as webpush from "web-push";
import { env, internalAction } from "../../_generated/server";
import { internal } from "../../_generated/api";
import { v } from "convex/values";

export const run = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) { await ctx.runMutation(internal.jamii.core.push.clearQueue, {}); return null; }
    webpush.setVapidDetails(env.VAPID_SUBJECT || `mailto:support@${(env.APP_URL ?? "https://jamii.app").replace(/^https?:\/\//, "").replace(/\/.*$/, "")}`, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
    // the first run starts from now: old notices are not pushed
    let p = await ctx.runQuery(internal.jamii.core.push.pending, {});
    if (p.last === null) { await ctx.runMutation(internal.jamii.core.push.advance, { at: Date.now() }); return null; }
    for (let round = 0; round < 5; round++) {
      const gone = new Set<string>();
      await Promise.allSettled(p.items.flatMap((n) => n.subs.map((s) => webpush
        .sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: n.title, body: n.body, link: n.link ?? "/notifications", tag: n.tag }), { TTL: 6 * 3600, urgency: "normal" })
        .catch((e: { statusCode?: number }) => { if (e.statusCode === 404 || e.statusCode === 410) gone.add(s.endpoint); }))));
      for (const endpoint of gone) await ctx.runMutation(internal.jamii.core.push.drop, { endpoint });
      await ctx.runMutation(internal.jamii.core.push.advance, { at: p.last, queued: p.queued });
      if (p.items.length < 100 && p.queued.length < 100) break;
      p = await ctx.runQuery(internal.jamii.core.push.pending, {});
      if (p.last === null) break;
    }
    return null;
  },
});