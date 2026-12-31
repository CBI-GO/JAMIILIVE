import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "../schema";
import { internal } from "../_generated/api";
import { modules } from "../test.setup";
import type { Id } from "../_generated/dataModel";
import { handlers as chatHandlers } from "./chat/data";
import { handlers as callHandlers } from "./chat/calls";

type T = ReturnType<typeof convexTest>;
const person = (t: T, phone: string, name = "MARY WANJIKU"): Promise<Id<"ttUsers">> => t.run((ctx) => ctx.db.insert("ttUsers", {
  phone, name, roles: ["client"], status: "active", pinFails: 0, lang: "en",
  qrCode: "AQ" + phone.slice(-9), referralCode: "R" + phone.slice(-6), networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000,
}));
async function ask(t: T, method: string, path: string, userId: string, o: { body?: unknown; params?: Record<string, string>; query?: Record<string, string>; calls?: boolean } = {}) {
  const N = o.calls ? internal.jamii.chat.calls : internal.jamii.chat.data, H = o.calls ? callHandlers : chatHandlers, key = `${method} ${path}`;
  const a = { key, params: o.params ?? {}, query: o.query ?? {}, bodyJson: JSON.stringify(o.body ?? {}), appUrl: "", userId: userId as never };
  const out = JSON.parse("read" in H[key] ? await t.query(N.get, a) : await t.mutation(N.post, a));
  return out && typeof out === "object" && "$created" in out ? out.$created : out;
}

describe("Ji Chat", () => {
  test("one-to-one: send, ticks go sent → delivered → read, reply, react, edit, delete for everyone", async () => {
    const t = convexTest(schema, modules), mary = await person(t, "254712000001"), john = await person(t, "254712000002", "JOHN OTIENO");
    const { id } = await ask(t, "POST", "/chat/direct", mary, { body: { phone: "0712000002" } });
    expect((await ask(t, "POST", "/chat/direct", john, { body: { userId: mary } })).id).toBe(id); // the same chat both ways
    const m1 = await ask(t, "POST", "/chat/:id/messages", mary, { params: { id }, body: { body: "Habari John" } });
    let page = await ask(t, "GET", "/chat/:id", mary, { params: { id } });
    expect(page.messages.at(-1)).toMatchObject({ body: "Habari John", mine: true, ticks: "sent" });
    expect((await ask(t, "GET", "/chat/inbox", john)).items[0]).toMatchObject({ name: "MARY WANJIKU", unread: 1 });
    await ask(t, "POST", "/chat/sync", john, { body: { since: 0 } }); // John's phone got it
    page = await ask(t, "GET", "/chat/:id", mary, { params: { id } });
    expect(page.messages.at(-1).ticks).toBe("got");
    await ask(t, "POST", "/chat/:id/pull", john, { params: { id }, body: { after: 0 } }); // John opened the chat
    page = await ask(t, "GET", "/chat/:id", mary, { params: { id } });
    expect(page.messages.at(-1).ticks).toBe("read");
    expect((await ask(t, "GET", "/chat/inbox", john)).items[0].unread).toBe(0);
    const m2 = await ask(t, "POST", "/chat/:id/messages", john, { params: { id }, body: { body: "Poa sana", replyTo: m1.id } });
    await ask(t, "POST", "/chat/messages/:id/react", mary, { params: { id: m2.id }, body: { emoji: "❤️" } });
    await ask(t, "PATCH", "/chat/messages/:id", john, { params: { id: m2.id }, body: { body: "Poa sana!" } });
    page = await ask(t, "GET", "/chat/:id", john, { params: { id } });
    expect(page.messages.at(-1)).toMatchObject({ body: "Poa sana!", edited: true, reply: { body: "Habari John" }, reactions: [{ emoji: "❤️", count: 1, mine: false }] });
    await expect(ask(t, "PATCH", "/chat/messages/:id", mary, { params: { id: m2.id }, body: { body: "not mine" } })).rejects.toThrow(/own messages/);
    await ask(t, "DELETE", "/chat/messages/:id", john, { params: { id: m2.id }, query: { forAll: "1" } });
    page = await ask(t, "GET", "/chat/:id", mary, { params: { id } });
    expect(page.messages.at(-1)).toMatchObject({ deleted: true, body: null });
  });

  test("blocking stops messages; read receipts off hides blue ticks", async () => {
    const t = convexTest(schema, modules), mary = await person(t, "254712000001"), john = await person(t, "254712000002", "JOHN OTIENO");
    const { id } = await ask(t, "POST", "/chat/direct", mary, { body: { userId: john } });
    await ask(t, "PUT", "/chat/settings", john, { body: { readReceipts: false } });
    await ask(t, "POST", "/chat/:id/messages", mary, { params: { id }, body: { body: "Uko?" } });
    await ask(t, "POST", "/chat/:id/pull", john, { params: { id }, body: { after: 0 } });
    expect((await ask(t, "GET", "/chat/:id", mary, { params: { id } })).messages.at(-1).ticks).toBe("got");
    await ask(t, "POST", "/chat/block/:userId", john, { params: { userId: mary }, body: { on: true } });
    await expect(ask(t, "POST", "/chat/:id/messages", mary, { params: { id }, body: { body: "Hello?" } })).rejects.toThrow(/cannot send/);
  });

  test("groups: admins, only-admins mode, invite link, polls, leaving", async () => {
    const t = convexTest(schema, modules), a = await person(t, "254712000001"), b = await person(t, "254712000002", "JOHN OTIENO"), c = await person(t, "254712000003", "AMINA HASSAN");
    const g = await ask(t, "POST", "/chat/groups", a, { body: { name: "Chama ya Mama", members: [b] } });
    let page = await ask(t, "GET", "/chat/:id", b, { params: { id: g.id } });
    expect(page.chat).toMatchObject({ name: "Chama ya Mama", members: 2, admin: false });
    const code = (await ask(t, "GET", "/chat/:id", a, { params: { id: g.id } })).chat.invite_code;
    expect((await ask(t, "POST", "/chat/join/:code", c, { params: { code } })).inside).toBe(true);
    await ask(t, "PATCH", "/chat/:id", a, { params: { id: g.id }, body: { onlyAdminsPost: true } });
    await expect(ask(t, "POST", "/chat/:id/messages", b, { params: { id: g.id }, body: { body: "hi" } })).rejects.toThrow(/Only admins/);
    const poll = await ask(t, "POST", "/chat/:id/messages", a, { params: { id: g.id }, body: { kind: "poll", data: { question: "Next meeting?", options: ["Sat", "Sun"] } } });
    await ask(t, "POST", "/chat/messages/:id/vote", b, { params: { id: poll.id }, body: { options: [1] } });
    await ask(t, "POST", "/chat/messages/:id/vote", c, { params: { id: poll.id }, body: { options: [1] } });
    page = await ask(t, "GET", "/chat/:id", a, { params: { id: g.id } });
    expect(page.messages.at(-1).poll.options.map((o: { votes: number }) => o.votes)).toEqual([0, 2]);
    await ask(t, "POST", "/chat/:id/leave", c, { params: { id: g.id } });
    expect((await ask(t, "GET", "/chat/:id", a, { params: { id: g.id } })).chat.members).toBe(2);
    await expect(ask(t, "GET", "/chat/:id", c, { params: { id: g.id } })).rejects.toThrow(/not in this chat/);
  });

  test("calls: ring, answer, signals pass between the two, hang up", async () => {
    const t = convexTest(schema, modules), mary = await person(t, "254712000001"), john = await person(t, "254712000002", "JOHN OTIENO");
    const { id } = await ask(t, "POST", "/chat/direct", mary, { body: { userId: john } });
    const call = await ask(t, "POST", "/chat/:id/calls", mary, { params: { id }, body: { kind: "video" }, calls: true });
    await ask(t, "POST", "/chat/calls/:id/join", mary, { params: { id: call.id }, body: { cam: true }, calls: true }); // the caller's screen opens: John must still ring
    expect((await ask(t, "POST", "/chat/sync", john, { body: { since: 0 } })).calls[0]).toMatchObject({ id: call.id, kind: "video" });
    const joined = await ask(t, "POST", "/chat/calls/:id/join", john, { params: { id: call.id }, body: { cam: true }, calls: true });
    expect(joined.status).toBe("live");
    await ask(t, "POST", "/chat/calls/:id/signal", mary, { params: { id: call.id }, body: { to: john, kind: "offer", data: "{\"sdp\":\"x\"}" }, calls: true });
    const beat = await ask(t, "POST", "/chat/calls/:id/beat", john, { params: { id: call.id }, body: { after: 0, cam: true, mic: true }, calls: true });
    expect(beat.signals).toEqual([expect.objectContaining({ from: mary, kind: "offer" })]);
    expect(beat.people.length).toBe(2);
    await ask(t, "POST", "/chat/calls/:id/leave", john, { params: { id: call.id }, calls: true });
    expect((await ask(t, "GET", "/chat/calls/:id", mary, { params: { id: call.id }, calls: true })).status).toBe("ended");
    expect((await ask(t, "GET", "/chat/calls", mary, { calls: true })).items[0]).toMatchObject({ kind: "video", out: true, name: "JOHN OTIENO" });
  });

  test("business chat: the customer writes, staff answer as the business, greeting first", async () => {
    const t = convexTest(schema, modules), owner = await person(t, "254712000001", "SHOP OWNER"), cust = await person(t, "254712000002", "JOHN OTIENO");
    const merchantId = await t.run((ctx) => ctx.db.insert("ttMerchants", { ownerId: owner, name: "Mama Mboga", kind: "shop", status: "active", country: "KE", currency: "KES", settlementMode: "waas", kycStatus: "approved", feePercent: 0, verified: true }));
    await t.run((ctx) => ctx.db.insert("ttChatBizSettings", { merchantId, greeting: "Karibu Mama Mboga!", quickReplies: [], labels: [] }));
    const { id } = await ask(t, "POST", "/chat/business", cust, { body: { merchantId } });
    await ask(t, "POST", "/chat/:id/messages", cust, { params: { id }, body: { body: "Do you have sukuma?" } });
    const page = await ask(t, "GET", "/chat/:id", cust, { params: { id } });
    expect(page.chat.name).toBe("Mama Mboga");
    expect(page.messages.map((m: { body: string }) => m.body)).toEqual(["Karibu Mama Mboga!", "Do you have sukuma?"]);
    const staff = { key: "POST /chat/biz/:id/messages", params: { id }, query: {}, bodyJson: JSON.stringify({ body: "Yes, KES 20 a bunch" }), appUrl: "", userId: owner, merchantId, role: "owner" };
    await t.mutation(internal.jamii.chat.data.post, staff);
    const after = await ask(t, "GET", "/chat/:id", cust, { params: { id } });
    expect(after.messages.at(-1)).toMatchObject({ body: "Yes, KES 20 a bunch", mine: false, from: { name: "Mama Mboga" } });
  });
});