/** Every 20 minutes: the newest clips of the stations' open channels, kept in one row. */
import { v } from "convex/values";
import { internal } from "../../_generated/api";
import { internalAction, internalMutation } from "../../_generated/server";
import { clipShape } from "../../schema/jamiiCbi";
import { keep, readFeed, SOURCES } from "./rules";

export const collect = internalAction({
  args: {},
  handler: async (ctx): Promise<number> => {
    const got = await Promise.all(SOURCES.map(async (s) => {
      try { const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${s.channel}`, { signal: AbortSignal.timeout(15000) }); return r.ok ? readFeed(await r.text(), s) : []; } catch { return []; } // one station that does not answer keeps its old clips
    }));
    const items = got.flat(); if (items.length) await ctx.runMutation(internal.jamii.cbi.wire.save, { items }); return items.length;
  },
});
export const save = internalMutation({
  args: { items: v.array(clipShape) },
  handler: async (ctx, a): Promise<null> => {
    const row = await ctx.db.query("ttCbiWire").first(), items = keep(row?.items ?? [], a.items, Date.now());
    if (row) await ctx.db.patch("ttCbiWire", row._id, { items, at: Date.now() }); else await ctx.db.insert("ttCbiWire", { items, at: Date.now() }); return null;
  },
});
