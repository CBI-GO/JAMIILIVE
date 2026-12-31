import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "../schema";
import { internal } from "../_generated/api";
import { modules } from "../test.setup";
import type { Id } from "../_generated/dataModel";

const person = (t: ReturnType<typeof convexTest>, phone: string): Promise<Id<"ttUsers">> => t.run((ctx) => ctx.db.insert("ttUsers", {
  phone, name: "MARY WANJIKU", roles: ["client"], status: "active", pinFails: 0, lang: "en",
  qrCode: "AABCDEFGH" + phone.slice(-3), referralCode: "REF" + phone.slice(-3), networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000,
}));
const sub = (n: number) => ({ endpoint: `https://push.example/${n}`, p256dh: "p".repeat(40), auth: "a".repeat(16) });

describe("Push notifications for every Jamii app", () => {
  test("only notices after the first run are pushed, to the person's own devices", async () => {
    const t = convexTest(schema, modules);
    const mary = await person(t, "254712345678"), john = await person(t, "254712345679");
    await t.mutation(internal.jamii.core.push.save, { userId: mary, ...sub(1), app: "onea" });
    const old = await t.run(async (ctx) => (await ctx.db.get("ttNotices", await ctx.db.insert("ttNotices", { userId: mary, title: "Old notice", link: "/" })))!._creationTime);
    expect((await t.query(internal.jamii.core.push.pending, {})).last).toBeNull();
    await t.mutation(internal.jamii.core.push.advance, { at: old });
    await t.run((ctx) => ctx.db.insert("ttNotices", { userId: mary, title: "Your ride is here", link: "/getgo/rides/x" }));
    await t.run((ctx) => ctx.db.insert("ttNotices", { userId: john, title: "No device, no push" }));
    const p = await t.query(internal.jamii.core.push.pending, {});
    expect(p.items.map((i) => i.title)).toEqual(["Your ride is here"]);
    expect(p.items[0].subs[0].endpoint).toBe(sub(1).endpoint);
    await t.mutation(internal.jamii.core.push.advance, { at: p.last! });
    expect((await t.query(internal.jamii.core.push.pending, {})).items).toEqual([]);
  });

  test("a device belongs to whoever switched it on last, and is forgotten when dropped", async () => {
    const t = convexTest(schema, modules);
    const mary = await person(t, "254712345678"), john = await person(t, "254712345679");
    await t.mutation(internal.jamii.core.push.save, { userId: mary, ...sub(2) });
    await t.mutation(internal.jamii.core.push.save, { userId: john, ...sub(2) });
    expect((await t.query(internal.jamii.core.push.devices, { userId: mary })).items).toHaveLength(0);
    expect((await t.query(internal.jamii.core.push.devices, { userId: john })).items).toHaveLength(1);
    await t.mutation(internal.jamii.core.push.drop, { endpoint: sub(2).endpoint, userId: mary });
    expect((await t.query(internal.jamii.core.push.devices, { userId: john })).items).toHaveLength(1);
    await t.mutation(internal.jamii.core.push.drop, { endpoint: sub(2).endpoint });
    expect((await t.query(internal.jamii.core.push.devices, { userId: john })).items).toHaveLength(0);
  });
});