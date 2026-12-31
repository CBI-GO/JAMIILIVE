// @vitest-environment node
/** CBI: reading the stations' feeds, what is hot, the mix for one person, and what a person chooses. */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { internal } from "../_generated/api";
import schema from "../schema";
import { modules } from "../test.setup";
import { handlers } from "./cbi/data";
import { breaking, HARD, keep, mix, readFeed, SOURCES, topicOf } from "./cbi/rules";
import type { Clip } from "./cbi/rules";

const NOW = Date.parse("2026-12-31T12:00:00Z"), clip = (id: string, o: Partial<Clip> = {}): Clip => ({ id, src: id, by: id, topic: "news", title: `Title ${id}`, at: NOW - 36e5, views: 100, home: true, ...o });
const FEED = `<feed><entry><yt:videoId>abcdefghijk</yt:videoId><title>President Ruto opens a road &amp; a school #KBCniYetu</title><link rel="alternate" href="https://www.youtube.com/watch?v=abcdefghijk"/><published>2026-12-31T10:00:00+00:00</published><media:group><media:description>He spoke to people in Thika town today. https://x.y Subscribe now</media:description><media:statistics views="250"/></media:group></entry>
<entry><yt:videoId>shortshorts</yt:videoId><title>Harambee Stars win the match</title><link rel="alternate" href="https://www.youtube.com/shorts/shortshorts"/><published>2026-12-31T11:00:00+00:00</published></entry></feed>`;

describe("CBI", () => {
  test("a feed is read: title, subject, short text, views", () => {
    const [a, b] = readFeed(FEED, SOURCES[0]);
    expect(a).toMatchObject({ id: "abcdefghijk", title: "President Ruto opens a road & a school", topic: "politics", views: 250, home: true, text: "He spoke to people in Thika town today." }); expect(a.short).toBeUndefined();
    expect(b).toMatchObject({ topic: "sports", short: true, views: 0 }); expect(readFeed("not xml", SOURCES[0])).toEqual([]);
    expect(topicOf("The president laughs", "comedy", true)).toBe("comedy"); expect(HARD.test("Two killed in Naivasha")).toBe(true); expect(HARD.test("New school opens")).toBe(false);
  });
  test("old clips go, new views replace old ones, the same title is kept once", () => {
    const l = keep([clip("a"), clip("old", { at: NOW - 5 * 864e5 }), clip("film", { at: NOW - 9 * 864e5, show: true })], [clip("a", { views: 900 }), clip("b", { src: "a", title: "Title a", short: true })], NOW);
    expect(l.map((c) => c.id)).toEqual(["a", "film"]); expect(l[0].views).toBe(900);
  });
  test("breaking is new and from a Kenyan station; the mix follows a person but always leaves room for something else", () => {
    const l = [clip("x", { views: 9000, home: false }), clip("new", { views: 5000 }), ...[1, 2, 3, 4].map((i) => clip(`n${i}`))]; expect(breaking(l, NOW)[0].id).toBe("new");
    const many = [...Array.from({ length: 20 }, (_, i) => clip(`s${i}`, { topic: "sports", views: 50 })), ...Array.from({ length: 5 }, (_, i) => clip(`p${i}`, { topic: "politics", views: 5000 }))], m = mix(many, { sports: 8 }, NOW);
    expect(m.length).toBe(25); expect(m.slice(0, 7).every((c) => c.topic === "sports")).toBe(true); expect(m[7].topic).toBe("politics"); expect(mix(many, {}, NOW)[0].topic).toBe("politics");
  });
  test("a person chooses, CBI follows, the person can take it back", async () => {
    const t = convexTest(schema, modules), me = await t.run((ctx) => ctx.db.insert("ttUsers", { phone: "254712000001", name: "AMINA", roles: ["client"], status: "active", pinFails: 0, lang: "en", qrCode: "Q1", referralCode: "R1", networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000, waasStatus: "active" } as never));
    const ask = async (key: string, body: unknown = {}, params: Record<string, string> = {}, who: string | undefined = me) => { const a = { key, params, query: key.startsWith("GET") ? (body as Record<string, string>) : {}, bodyJson: JSON.stringify(body), appUrl: "", userId: who as never }; return JSON.parse("read" in handlers[key] ? await t.query(internal.jamii.cbi.data.get, a) : await t.mutation(internal.jamii.cbi.data.post, a)); };
    expect(await ask("GET /cbi/me")).toMatchObject({ asked: false, picks: [], style: "mix" });
    await t.mutation(internal.jamii.cbi.wire.save, { items: [clip("sport1", { topic: "sports", at: Date.now() - 1000 }), clip("poli1", { topic: "politics", views: 200, at: Date.now() - 1000 })] });
    expect((await ask("GET /cbi/wire", { topic: "foryou" })).items[0].id).toBe("poli1");
    await ask("POST /cbi/me", { picks: ["sports", "nonsense"], style: "news" }); expect(await ask("GET /cbi/me")).toMatchObject({ asked: true, picks: ["sports"], style: "news" });
    expect((await ask("GET /cbi/wire", { topic: "foryou" })).items[0].id).toBe("sport1");
    await ask("POST /cbi/clip/:id/saw", { what: "like" }, { id: "poli1" }); expect((await ask("GET /cbi/me")).knows.map((x: { name: string }) => x.name)).toContain("Politics");
    // what a person watches never tells CBI their religion
    await t.mutation(internal.jamii.cbi.wire.save, { items: [clip("choir", { topic: "faith", at: Date.now() - 1000 })] }); await ask("POST /cbi/clip/:id/saw", { what: "watch" }, { id: "choir" }); expect((await ask("GET /cbi/me")).knows.map((x: { name: string }) => x.name)).not.toContain("Faith");
    await ask("POST /cbi/reset"); expect((await ask("GET /cbi/me")).knows.map((x: { name: string }) => x.name)).toEqual(["Sports"]);
    await ask("POST /cbi/me", { picks: [] }); expect((await ask("GET /cbi/me")).knows).toEqual([]);
    expect((await ask("GET /cbi/clip/:id", {}, { id: "poli1" })).clip.title).toBe("Title poli1"); await expect(ask("GET /cbi/clip/:id", {}, { id: "a b" })).rejects.toThrow();
  });
});
