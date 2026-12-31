/** Quick AI answers a customer for a business that switched it on: only from what the business wrote and sells. A person can always take over. */
import { v } from "convex/values";
import { internal } from "../../_generated/api";
import { internalAction, internalMutation, internalQuery } from "../../_generated/server";
import { formatKes } from "../kit";
import { aiOn, chat } from "../ai/nvidia";
import { send } from "./data";

const HOUR = 3600_000, A_DAY = 30;
export const facts = internalQuery({
  args: { chatId: v.id("ttChats") },
  handler: async (ctx, { chatId }) => {
    const c = await ctx.db.get("ttChats", chatId), m = c?.merchantId ? await ctx.db.get("ttMerchants", c.merchantId) : null; if (!c || !m) return null;
    const s = await ctx.db.query("ttChatBizSettings").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).unique(); if (!s?.aiOn) return null;
    const last = (await ctx.db.query("ttChatMessages").withIndex("by_chatId_and_at", (q) => q.eq("chatId", chatId).gt("at", Date.now() - 24 * HOUR)).order("desc").take(80)), robot = (x: { data?: string }) => !!x.data && /"(ai|away)":true/.test(x.data);
    // a person of the business answered in the last 10 minutes: stay quiet. Also at most 30 answers a day in one chat.
    if (last.some((x) => x.asBusiness && !robot(x) && x.at > Date.now() - HOUR / 6 && x.body !== s.greeting) || last.filter(robot).length >= A_DAY || last[0]?.asBusiness || !last[0]?.body) return null;
    const shop = await ctx.db.query("ttMarketShops").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).first(), items = shop ? (await ctx.db.query("ttMarketItems").withIndex("by_shopId", (q) => q.eq("shopId", shop._id)).take(60)).filter((i) => i.status === "active" || i.status === "live").map((i) => `${i.title}: ${formatKes(i.priceCents ?? 0)}`) : [];
    const pro = await ctx.db.query("ttPros").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).unique(), services = pro ? (await ctx.db.query("ttProServices").withIndex("by_proId", (q) => q.eq("proId", pro._id)).take(40)).filter((x) => x.on).map((x) => `${x.name}: ${formatKes(x.cents)}, ${x.minutes} minutes`) : [];
    return { name: m.name, about: s.about ?? "", know: s.aiFacts ?? "", hours: s.hours ?? "", quick: s.quickReplies.map((x) => x.text).join("\n"), items, services, link: pro ? `/pros/${pro._id}` : shop ? `/market/shop/${shop._id}` : null, talk: last.slice(0, 10).reverse().filter((x) => x.body).map((x) => ({ role: x.asBusiness ? ("assistant" as const) : ("user" as const), content: x.body! })), at: last[0].at };
  },
});
export const save = internalMutation({ args: { chatId: v.id("ttChats"), text: v.string(), at: v.number() }, handler: async (ctx, a): Promise<null> => { const c = await ctx.db.get("ttChats", a.chatId), m = c?.merchantId ? await ctx.db.get("ttMerchants", c.merchantId) : null; if (!c || !m || c.lastAt > a.at) return null; await send(ctx, c, m.ownerId, { kind: "text", body: a.text, asBusiness: m._id, data: { ai: true } }); return null; } });
export const answer = internalAction({
  args: { chatId: v.id("ttChats") },
  handler: async (ctx, { chatId }): Promise<null> => {
    if (!aiOn()) return null;
    const f = await ctx.runQuery(internal.jamii.chat.bizai.facts, { chatId }); if (!f) return null;
    try {
      const r = await chat([{ role: "system", content: `You answer customers of "${f.name}" in a chat. Use ONLY the facts below. If the answer is not there, say a person will answer soon. Never promise a price, discount, time or delivery that is not written. Never ask for a PIN, a password or money. Answer in the customer's language, in at most 3 short sentences, plain text.\nABOUT: ${f.about}\nFACTS: ${f.know}\nOPENING HOURS (day 0 = Sunday): ${f.hours}\nUSUAL ANSWERS: ${f.quick}\nPRODUCTS: ${f.items.join("; ") || "none listed"}\nSERVICES: ${f.services.join("; ") || "none listed"}${f.link ? `\nTo order or book, they open the business page in Jamii.` : ""}` }, ...f.talk], { maxTokens: 300, temperature: 0.2 }), text = r.content.trim();
      if (text) await ctx.runMutation(internal.jamii.chat.bizai.save, { chatId, text: text.slice(0, 1500), at: f.at });
    } catch (e) { console.warn("business AI answer failed", String(e)); }
    return null;
  },
});
