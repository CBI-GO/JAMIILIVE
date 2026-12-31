// 5. NEW convex/jamii/stations.test.ts
// Media houses, station staff permissions, polls, call-in queue, endorsements (verified only) and Leaders counting.
// @vitest-environment node
import { convexTest } from "convex-test";
import { beforeEach, describe, expect, test } from "vitest";
import schema from "../schema";
import { modules } from "../test.setup";
import { sha256Hex } from "./lib";

type T = ReturnType<typeof convexTest>;
let t: T;
const PEOPLE = {
  admin: { phone: "254700000001", name: "ADMIN OWNER", roles: ["client", "admin"], verified: true },
  mary: { phone: "254712345678", name: "MARY WANJIKU", roles: ["client"], verified: true },
  john: { phone: "254722000000", name: "JOHN OTIENO", roles: ["client"], verified: false },
  ann: { phone: "254733000000", name: "ANN AKINYI", roles: ["client"], verified: true },
};
const ids: Record<string, string> = {};
async function call(who: keyof typeof PEOPLE | null, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (who) headers.Authorization = `Bearer tok-${who}`;
  const r = await t.fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  // Tests dig into many reply shapes, so keep the reply as loosely typed as JSON.parse returns it.
  const text = await r.text(); let json: ReturnType<typeof JSON.parse>; try { json = JSON.parse(text); } catch { json = text; }
  return { status: r.status, json };
}
const LOGO = "https://happy-otter-123.convex.cloud/api/storage/abc";

beforeEach(async () => {
  t = convexTest(schema, modules);
  for (const [tok, u] of Object.entries(PEOPLE)) {
    ids[tok] = await t.run(async (ctx) => {
      const id = await ctx.db.insert("ttUsers", { phone: u.phone, name: u.name, roles: u.roles, status: "active", pinFails: 0, lang: "en", qrCode: "Q" + u.phone, referralCode: "R" + u.phone.slice(-5), networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000,
        ...(u.verified ? { verifiedAt: new Date().toISOString(), verifiedName: u.name } : {}) } as never);
      await ctx.db.insert("ttSessions", { tokenHash: await sha256Hex(`tok-${tok}`), userId: id, expiresAt: new Date(Date.now() + 864e5).toISOString() } as never);
      return id as string;
    });
  }
});

describe("media houses", () => {
  test("only verified people ask; Jamii approves; stations need an uploaded logo", async () => {
    expect((await call("john", "POST", "/media/houses", { name: "Johns FM Group" })).status).toBe(403);
    const h = await call("mary", "POST", "/media/houses", { name: "Mashinani Media", logoUrl: LOGO });
    expect(h.status).toBe(201); expect(h.json.house.status).toBe("asked");
    const hid = h.json.house.id;
    expect((await call("mary", "POST", `/media/houses/${hid}/stations`, { kind: "radio", name: "Mashinani FM", logoUrl: LOGO })).status).toBe(400); // not approved yet
    expect((await call("admin", "POST", `/media/admin/houses/${hid}`, { status: "active" })).status).toBe(200);
    expect((await call("mary", "POST", `/media/houses/${hid}/stations`, { kind: "radio", name: "Mashinani FM", logoUrl: "https://example.com/logo.png" })).status).toBe(400); // a link, not an upload
    const st = await call("mary", "POST", `/media/houses/${hid}/stations`, { kind: "radio", name: "Mashinani FM", logoUrl: LOGO, category: "music" });
    expect(st.status).toBe(201);
    const mine = await call("mary", "GET", "/media/mine");
    expect(mine.json.houses[0].stations[0].name).toBe("Mashinani FM");
  });

  test("staff get only the boxes ticked; polls and the call-in queue work", async () => {
    const hid = (await call("admin", "POST", "/media/houses", { name: "Lake Media" })).json.house.id; // admins are approved at once
    const sid = (await call("admin", "POST", `/media/houses/${hid}/stations`, { kind: "tv", name: "Lake TV", logoUrl: LOGO })).json.station.id;
    // Ann is a presenter: on-air tools and posts, but no adverts and no programme guide
    expect((await call("admin", "POST", `/media/houses/${hid}/staff`, { phone: "0733000000", channelId: sid, role: "Presenter", perms: ["manage_live", "manage_content"] })).status).toBe(200);
    const room = await call("ann", "GET", `/media/stations/${sid}/room`);
    expect(room.status).toBe(200); expect(room.json.perms.sort()).toEqual(["manage_content", "manage_live"]);
    expect(room.json.numbers).toBeNull(); // no "See numbers" box
    expect((await call("ann", "POST", `/live/stations/${sid}/programs`, { title: "Morning show", days: [1], from: "06:00", to: "09:00" })).status).toBe(403);
    expect((await call("john", "GET", `/media/stations/${sid}/room`)).status).toBe(403);
    // a presenter cannot hand out boxes she does not have, nor add staff at all
    expect((await call("ann", "POST", `/media/houses/${hid}/staff`, { phone: "0722000000", role: "Helper", perms: ["manage_ads"] })).status).toBe(403);
    // poll
    const poll = await call("ann", "POST", `/media/stations/${sid}/polls`, { question: "Best matatu route?", options: ["Thika Road", "Mombasa Road"], minutes: 10 });
    expect(poll.status).toBe(201);
    const pid = poll.json.poll.id;
    await call("john", "POST", `/media/polls/${pid}/vote`, { choice: 0 });
    await call("mary", "POST", `/media/polls/${pid}/vote`, { choice: 0 });
    const changed = await call("mary", "POST", `/media/polls/${pid}/vote`, { choice: 1 }); // changing a vote moves it
    expect(changed.json.poll.options.map((o: { votes: number }) => o.votes)).toEqual([1, 1]);
    // queue
    const q = await call("john", "POST", `/media/stations/${sid}/calls`, { kind: "request", topic: "Sauti Sol - Suzanna" });
    expect(q.status).toBe(201); expect(q.json.ahead).toBe(0);
    expect((await call("john", "POST", `/media/stations/${sid}/calls`, { kind: "call", topic: "again" })).status).toBe(400); // one at a time
    expect((await call("mary", "POST", `/media/stations/${sid}/calls`, { kind: "shoutout", topic: "Hi mum" })).json.ahead).toBe(1);
    const r2 = await call("ann", "GET", `/media/stations/${sid}/room`);
    expect(r2.json.calls.length).toBe(2);
    expect((await call("ann", "POST", `/media/calls/${q.json.id}/onair`)).status).toBe(200);
    expect((await call("john", "GET", `/media/stations/${sid}/calls/mine`)).json.call.status).toBe("onair");
    // closed comments stop new comments on the station
    await call("ann", "POST", `/media/stations/${sid}/comments`, { off: true });
    expect((await call("mary", "POST", `/engage/ch/${sid}/comments`, { body: "hello" })).status).toBe(400);
  });
});

describe("endorsements and leaders", () => {
  test("only verified people endorse verified people; leaders count fairly", async () => {
    expect((await call("john", "POST", `/engage/u/${ids.mary}/endorse`, { on: true })).status).toBe(403); // John is not verified
    expect((await call("mary", "POST", `/engage/u/${ids.john}/endorse`, { on: true })).status).toBe(400); // John cannot be endorsed
    expect((await call("mary", "POST", `/engage/u/${ids.mary}/endorse`, { on: true })).status).toBe(400); // not yourself
    const ok = await call("ann", "POST", `/engage/u/${ids.mary}/endorse`, { on: true, note: "Great creator" });
    expect(ok.status).toBe(200); expect(ok.json.endorsements).toBe(1);
    const who = await call(null, "GET", `/engage/u/${ids.mary}/endorsers`);
    expect(who.status).toBe(200);
    const board = await call(null, "GET", "/leaders?category=people&period=day&metric=endorse");
    expect(board.status).toBe(200);
    expect(board.json.items[0]?.name).toContain("MARY");
  });
});