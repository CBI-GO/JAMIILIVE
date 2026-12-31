/**
 * Quick AI: Jamii's AI channel, in every app.
 *   POST /ai/chat       ask anything. The AI can look up the person's own Jamii data and search Jamii and the web.
 *                       Things that reach other people (posting, messaging, notifying) come back as proposals the
 *                       person must confirm in the app; the AI never does them by itself.
 *   POST /ai/image      a new picture from words                POST /ai/video, GET /ai/video/:id   a short video (a job)
 *   POST /ai/vision     questions about a photo                 POST /ai/plan   turn "make it brighter" into editor steps
 *   POST /ai/doc        rewrite, summarise, translate, fix      POST /ai/search Jamii first, then the web, with an answer
 *   POST /ai/admin/notify  the owner tells everyone (admin only)
 * The AI uses the person's own sign-in for every lookup (callApi), so it sees only what they may see.
 */
import { z } from "zod";
import { env } from "../../_generated/server";
import type { ActionCtx } from "../../_generated/server";
import { internal } from "../../_generated/api";
import type { Id } from "../../_generated/dataModel";
import { HttpError } from "../lib";
import type { Routes } from "../kit";
import { parse, requireUser } from "../kit";
import { MODELS, aiOn, chatModels, chat, fromB64, jsonFrom, makeImage, mustBeOn, see } from "./nvidia";
import type { Msg, Tool } from "./nvidia";
import { claudeModel, claudeOn } from "./claude";
import { FEATURES } from "./features";

type CallApi = (ctx: ActionCtx, method: string, path: string, headers: Headers, body?: unknown) => Promise<{ status: number; json: unknown }>;
const D = internal.jamii.ai.data;

/** What the person may look at through the AI (always as themselves). */
const MY_DATA: Record<string, string> = {
  wallet: "/w/home", payments: "/w/activity", chats: "/chat/inbox", events: "/social/my-events", trips: "/travel/bookings",
  orders: "/market/orders", notifications: "/auth/notices", profile: "/auth/me", business_today: "/merchant/dashboard", business_sales: "/erp/reports/sales",
  business_chats: "/chat/biz/inbox", business_stock: "/erp/reports/stock",
  bookings: "/pros/bookings", business_bookings: "/pros/desk", business_papers: "/merchant/papers", adverts: "/adverts/mine", phone_numbers: "/voice/me", newsroom: "/news/desk", tickets: "/client/tickets", market_saved: "/market/saved",
};
const ADMIN_DATA: Record<string, string> = { overview: "/admin/overview", money: "/admin/money", risk: "/admin/risk", fraud: "/platform/fraud", applications: "/admin-apply", reports: "/social/moderation" };

const fn = (name: string, description: string, properties: Record<string, unknown>, required: string[] = []): Tool => ({ type: "function", function: { name, description, parameters: { type: "object", properties, required } } });
const USER_TOOLS: Tool[] = [
  fn("search_jamii", "Search Jamii: people, shops, products, events, trips, posts, videos, TV and radio.", { query: { type: "string" } }, ["query"]),
  fn("search_web", "Search the internet when Jamii has no answer or the question is about the world.", { query: { type: "string" } }, ["query"]),
  fn("my_data", "Read this person's own Jamii information. business_* only works if they work for a business.", { what: { type: "string", enum: Object.keys(MY_DATA) } }, ["what"]),
  fn("make_image", "Create a new picture from a description (poster, product photo, flyer art, illustration). It is shown to the person.", { prompt: { type: "string", description: "A detailed English description of the picture" } }, ["prompt"]),
  fn("open_studio", "Open Jamii's editor: image editor, video editor (cut, text, music, voice, speed, filters, make video with AI), or documents (open, edit, convert).", { tool: { type: "string", enum: ["image", "video", "document"] }, prompt: { type: "string", description: "What to make or do there" } }, ["tool"]),
  fn("propose_post", "Prepare a post for the person to check and send. Nothing is posted until they confirm.", { text: { type: "string" }, where: { type: "string", enum: ["onea", "story", "business_page"] }, use_last_image: { type: "boolean" } }, ["text", "where"]),
  fn("propose_message", "Prepare a Ji Chat message to someone (name, @username or phone). Nothing is sent until they confirm.", { to: { type: "string" }, text: { type: "string" } }, ["to", "text"]),
  fn("propose_notify", "Prepare a notification. 'my_customers' = everyone who chatted with the person's business. 'everyone' = all Jamii users (owner only). Nothing is sent until they confirm.", { audience: { type: "string", enum: ["my_customers", "everyone"] }, title: { type: "string" }, body: { type: "string" }, link: { type: "string", description: "A Jamii page like /market/shop/… (optional)" } }, ["audience", "title", "body"]),
  fn("go_to", "Open a page of Jamii for the person. Use a path from the list of features, or a path found by search.", { path: { type: "string" } }, ["path"]),
];
const ADMIN_TOOLS: Tool[] = [fn("admin_data", "Owner only: read platform numbers and queues.", { what: { type: "string", enum: Object.keys(ADMIN_DATA) } }, ["what"])];

const SYSTEM = (me: { name: string; admin: boolean; merchants: { name: string; role: string }[] }, mode: string, page: string) => `You are Quick AI, the assistant inside Jamii, a Kenyan super-app: payments and wallet, Ji Chat (messages and calls), Onea (social), Jamii Market (shopping), GetGo (buses, SGR, flights, rides, parcels, stays, car hire), Jamii Live (TV, radio, videos), Jamii Events (tickets), Jamii Business and Jamii School.
Today is ${new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10)} (Nairobi). The person is ${me.name}.${me.merchants.length ? ` They work for: ${me.merchants.map((m) => `${m.name} (${m.role})`).join(", ")}.` : ""} They are on the page ${page || "/"}.
${mode === "admin" ? "ADMIN MODE: this is the Jamii owner. You may read platform numbers with admin_data and analyse them carefully, with numbers and clear next steps.\n" : ""}Rules:
- Answer in the person's language (English, Kiswahili or Sheng). Be warm, short and practical. Use simple Markdown (bold, lists). Money is KES.
- For anything about their Jamii account use my_data; never guess balances, orders or numbers. Look things up in Jamii first (search_jamii) and the web second.
- You only see this person's own information. Never claim to see other people's private data.
- Posting, messaging and notifying reach other people: use propose_post, propose_message or propose_notify. Say the draft is ready for them to check; never say it was sent.
- Money is never moved by you. To pay or send money, point them to the right page (go_to) where they use their PIN.
- To create a picture use make_image. For editing photos or videos, adding music, text or voice, or converting documents, use open_studio.
- Everything Jamii can do, with its page (use go_to with these paths; never invent one): ${FEATURES.map((f) => `${f.label} ${f.to}`).join("; ")}.
- Medical, legal and money questions: give general information, say it is not professional advice, and offer a professional at /pros.
- Refuse anything illegal, harmful, sexual about minors, hateful or fraudulent. Do not help with scams.`;

const cut = (x: unknown, n = 6000) => { const s = JSON.stringify(x); return s.length > n ? `${s.slice(0, n)}…(cut)` : s; };
const MSG = z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(20000), images: z.array(z.string().max(8_000_000)).max(4).optional() });

export function aiRoutes(callApi: CallApi): Routes {
  const me = async (ctx: ActionCtx, userId: Id<"ttUsers">) => ctx.runQuery(D.who, { userId });
  // The first use counted in a request is given back if that request then fails (NVIDIA down, timeout, bad key…).
  type Kind = "chat" | "image" | "video" | "search";
  const counted = new WeakMap<ActionCtx, { userId: Id<"ttUsers">; kind: Kind }>();
  const refund = (ctx: ActionCtx, userId: Id<"ttUsers">, kind: Kind) => ctx.runMutation(D.refund, { userId, kind }).catch(() => null);
  const spend = async (ctx: ActionCtx, userId: Id<"ttUsers">, kind: Kind, admin: boolean) => {
    const r = await ctx.runMutation(D.use, { userId, kind, admin });
    if (r.ok && !counted.has(ctx)) counted.set(ctx, { userId, kind });
    if (!r.ok) throw new HttpError(429, `You have used today’s Quick AI ${kind === "chat" ? "messages" : kind === "search" ? "searches" : `${kind}s`}. It resets at midnight.`, "AI_LIMIT");
  };
  const storeImage = async (ctx: ActionCtx, bytes: Uint8Array<ArrayBuffer>) => (await ctx.storage.getUrl(await ctx.storage.store(new Blob([bytes], { type: "image/jpeg" })))) ?? "";

  async function webSearch(ctx: ActionCtx, headers: Headers, q: string) {
    const r = await callApi(ctx, "GET", `/search/web?q=${encodeURIComponent(q)}`, headers);
    return (r.json as { items?: Array<{ title: string; url: string; snippet: string; site: string }> })?.items ?? [];
  }
  async function brave(kind: "images" | "videos" | "news", q: string) {
    if (!env.BRAVE_SEARCH_KEY) return [];
    try {
      const r = await fetch(`https://api.search.brave.com/res/v1/${kind}/search?q=${encodeURIComponent(q)}&count=${kind === "images" ? 20 : 10}&country=KE&safesearch=strict`, { headers: { Accept: "application/json", "X-Subscription-Token": env.BRAVE_SEARCH_KEY } });
      if (!r.ok) return [];
      const j = (await r.json()) as { results?: Array<Record<string, unknown>> };
      return (j.results ?? []).map((x) => {
        const th = (x.thumbnail as { src?: string; original?: string } | undefined), props = (x.properties as { url?: string } | undefined), meta = (x.meta_url as { hostname?: string } | undefined), vid = (x.video as { duration?: string; creator?: string } | undefined);
        return { title: String(x.title ?? ""), url: String(x.url ?? ""), image: props?.url ?? th?.original ?? th?.src ?? null, thumb: th?.src ?? null, site: meta?.hostname ?? String(x.source ?? ""), age: String(x.age ?? ""), duration: vid?.duration ?? null, creator: vid?.creator ?? null, description: String(x.description ?? "").replace(/<[^>]+>/g, "") };
      });
    } catch { return []; }
  }

  const routes: Routes = {
    "GET /ai/status": async (ctx, req) => {
      const userId = await requireUser(ctx, req), m = await me(ctx, userId);
      // ?test=1 (owner): ask the AI one tiny question and say which model answered — handy when NVIDIA has a model switched off
      if (req.query.get("test") === "1" && m.admin) {
        try { mustBeOn(); const r = await chat([{ role: "user", content: "Reply with the single word OK." }], { maxTokens: 20, deadline: Date.now() + 60_000 }); return { json: { ok: true, model: r.model, reply: r.content, tried: await chatModels() } }; }
        catch (e) { return { json: { ok: false, error: (e as Error).message, tried: await chatModels().catch(() => []) } }; }
      }
      return { json: { on: aiOn(), admin: m.admin, models: { chat: MODELS.chat(), vision: MODELS.vision(), image: MODELS.image(), video: MODELS.video(), backup: claudeOn() ? claudeModel() : null }, left: await ctx.runQuery(D.usage, { userId, admin: m.admin }), web: !!env.BRAVE_SEARCH_KEY || !!env.GOOGLE_CSE_KEY } };
    },

    "POST /ai/chat": async (ctx, req) => {
      mustBeOn();
      const userId = await requireUser(ctx, req), m = await me(ctx, userId);
      const b = parse(z.object({ messages: z.array(MSG).min(1).max(40), mode: z.enum(["me", "admin"]).default("me"), think: z.boolean().default(false), page: z.string().max(200).default("/") }), req.body);
      if (b.mode === "admin" && !m.admin) throw new HttpError(403, "Admin AI is for the Jamii owner", "FORBIDDEN");
      await spend(ctx, userId, "chat", m.admin);
      // photos the person attached: the vision model describes them, then the main model answers
      // Batch 13: the person's own instructions and, only if memory is on, what they asked Quick AI to remember
      const remembered = await ctx.runQuery(internal.jamii.plus.ai.memoryFor, { userId, wanted: req.headers.get("x-merchant-id") ?? undefined }).catch(() => "");
      const msgs: Msg[] = [{ role: "system", content: SYSTEM(m, b.mode, b.page) + remembered }];
      for (const x of b.messages.slice(-20)) {
        let text = x.content;
        if (x.role === "user" && x.images?.length) {
          const seen = await see(`Describe these ${x.images.length > 1 ? "pictures" : "picture"} in detail for an assistant who cannot see them. Read any text exactly. The person asks: "${x.content.slice(0, 500)}"`, x.images).catch(() => "");
          text = `${x.content}\n\n[The person attached ${x.images.length} picture(s). What they show: ${seen || "could not be read"}]`;
        }
        msgs.push({ role: x.role, content: text });
      }
      const tools = [...USER_TOOLS, ...(b.mode === "admin" ? ADMIN_TOOLS : [])];
      const deadline = Date.now() + 75_000;   // one answer within about 90 seconds, backups included: hosting gateways cut longer requests (the app then just kept "working on it")
      const attachments: Array<{ type: string; url: string; prompt?: string }> = [], actions: Array<Record<string, unknown>> = [], sources: Array<{ title: string; url: string }> = [], used: string[] = [];
      for (let round = 0; round < 5; round++) {
        if (round > 0 && deadline - Date.now() < 15_000) break;   // little time left: answer with what the tools found
        const r = await chat(msgs, { tools, think: b.think, maxTokens: b.think ? 12000 : 3000, deadline });
        if (!r.toolCalls.length) return { json: { reply: r.content || "I could not find an answer. Try asking in another way.", attachments, actions, sources, used, model: r.model, think: r.reasoning ? r.reasoning.slice(0, 4000) : null } };
        msgs.push({ role: "assistant", content: r.content || null, tool_calls: r.toolCalls });
        for (const call of r.toolCalls.slice(0, 6)) {
          let args: Record<string, unknown> = {}; try { args = JSON.parse(call.function.arguments || "{}"); } catch { /* empty */ }
          const name = call.function.name; used.push(name);
          let out: unknown;
          try {
            if (name === "search_jamii") out = (await callApi(ctx, "GET", `/search?q=${encodeURIComponent(String(args.query ?? "").slice(0, 60))}`, req.headers)).json;
            else if (name === "search_web") { const items = await webSearch(ctx, req.headers, String(args.query ?? "")); items.slice(0, 5).forEach((x) => sources.push({ title: x.title, url: x.url })); out = items.slice(0, 8); }
            else if (name === "my_data") { const path = MY_DATA[String(args.what)]; out = path ? (await callApi(ctx, "GET", path, req.headers)).json : { error: "unknown" }; }
            else if (name === "admin_data") { if (b.mode !== "admin") out = { error: "admin only" }; else { const path = ADMIN_DATA[String(args.what)]; out = path ? (await callApi(ctx, "GET", path, req.headers)).json : { error: "unknown" }; } }
            else if (name === "make_image") { await spend(ctx, userId, "image", m.admin); const bytes = await makeImage(String(args.prompt ?? "")).catch(async (e: unknown) => { await refund(ctx, userId, "image"); throw e; }); const url = await storeImage(ctx, bytes); attachments.push({ type: "image", url, prompt: String(args.prompt ?? "") }); out = { ok: true, shown_to_person: true }; }
            else if (name === "open_studio") { actions.push({ kind: "studio", tool: args.tool, prompt: args.prompt ?? "" }); out = { ok: true, note: "A button to open it is shown to the person" }; }
            else if (name === "propose_post") { actions.push({ kind: "post", text: args.text, where: args.where, image: args.use_last_image ? attachments.at(-1)?.url ?? null : null }); out = { ok: true, note: "Draft shown; the person must confirm" }; }
            else if (name === "propose_message") { actions.push({ kind: "message", to: args.to, text: args.text }); out = { ok: true, note: "Draft shown; the person must confirm" }; }
            else if (name === "propose_notify") {
              if (args.audience === "everyone" && !m.admin) out = { error: "Only the Jamii owner can notify everyone" };
              else if (args.audience === "my_customers" && !m.merchants.length) out = { error: "This person has no business on Jamii" };
              else { actions.push({ kind: "notify", audience: args.audience, title: args.title, body: args.body, link: args.link ?? null }); out = { ok: true, note: "Draft shown; the person must confirm" }; }
            }
            else if (name === "go_to") { const path = String(args.path ?? "/"); if (path.startsWith("/") && !path.startsWith("//")) actions.push({ kind: "go", path }); out = { ok: true }; }
            else out = { error: "unknown tool" };
          } catch (e) { out = { error: (e as Error).message }; }
          msgs.push({ role: "tool", tool_call_id: call.id, name, content: cut(out) });
        }
      }
      const last = await chat([...msgs, { role: "user", content: "Answer now with what you have." }], { maxTokens: 2000, deadline: deadline + 12_000 });
      return { json: { reply: last.content, attachments, actions, sources, used, model: last.model, think: null } };
    },

    "POST /ai/image": async (ctx, req) => {
      mustBeOn();
      const userId = await requireUser(ctx, req), m = await me(ctx, userId), { prompt, improve } = parse(z.object({ prompt: z.string().trim().min(3).max(2000), improve: z.boolean().default(true) }), req.body);
      await spend(ctx, userId, "image", m.admin);
      let p = prompt;
      if (improve) { const r = await chat([{ role: "system", content: "Rewrite the request as one detailed English prompt for an image generator: subject, setting, style, lighting, colours, composition. Keep any words that must appear in quotes. Reply with the prompt only." }, { role: "user", content: prompt }], { maxTokens: 300 }).catch(() => null); if (r?.content) p = r.content.slice(0, 1500); }
      return { json: { url: await storeImage(ctx, await makeImage(p)), prompt: p } };
    },
    "POST /ai/video": async (ctx, req) => {
      mustBeOn();
      const userId = await requireUser(ctx, req), m = await me(ctx, userId);
      const b = parse(z.object({ prompt: z.string().trim().min(3).max(2000), seconds: z.number().min(1).max(8).default(4), shape: z.enum(["16_9", "9_16", "1_1"]).default("9_16"), image: z.string().max(8_000_000).optional() }), req.body);
      await spend(ctx, userId, "video", m.admin);
      // a photo to animate goes into file storage (rows must stay small); the job keeps only its id and deletes it when done
      const { image, ...rest } = b;
      let imageId: Id<"_storage"> | undefined, imageUrl: string | undefined;
      if (image?.startsWith("data:")) {
        const mt = /^data:([^;,]+)/.exec(image)?.[1] || "image/jpeg";
        imageId = await ctx.storage.store(new Blob([fromB64(image)], { type: mt }));
      } else if (image) imageUrl = image;
      const id = await ctx.runMutation(D.newJob, { userId, prompt: b.prompt, input: JSON.stringify({ ...rest, ...(imageId ? { imageId } : {}), ...(imageUrl ? { image: imageUrl } : {}) }) });
      return { status: 202, json: { id, status: "working" } };
    },
    "GET /ai/video/:id": async (ctx, req) => {
      const userId = await requireUser(ctx, req), j = await ctx.runQuery(D.job, { id: req.params.id, userId });
      if (!j) throw new HttpError(404, "Not found", "NOT_FOUND");
      return { json: j };
    },
    "POST /ai/vision": async (ctx, req) => {
      mustBeOn();
      const userId = await requireUser(ctx, req), m = await me(ctx, userId), b = parse(z.object({ images: z.array(z.string().max(8_000_000)).min(1).max(4), question: z.string().max(2000).default("Describe this picture in detail.") }), req.body);
      await spend(ctx, userId, "chat", m.admin);
      return { json: { text: await see(b.question, b.images) } };
    },
    /** Turn an instruction into steps for the in-app image or video editor. */
    /**
     * Turn an instruction into steps for the in-app editors (image, video), or answer a "how do I…?" question (help).
     * The editors apply the steps on the device; nothing is uploaded.
     */
    "POST /ai/plan": async (ctx, req) => {
      mustBeOn();
      const userId = await requireUser(ctx, req), m = await me(ctx, userId), b = parse(z.object({ instruction: z.string().trim().min(2).max(1500), kind: z.enum(["image", "video", "doc", "help"]), state: z.record(z.string(), z.unknown()).default({}), tool: z.string().max(40).optional() }), req.body);
      await spend(ctx, userId, "chat", m.admin);
      if (b.kind === "help") {
        const r = await chat([{ role: "system", content: `You are the friendly helper inside Jamii's AI Studio (${b.tool || "editor"}). Explain in short numbered steps how to do what the person asks, using the buttons this editor has: ${cut(b.state, 1500)}. If it can be done automatically, end with one line: "Tap Do it for me". Reply in the person's language (English or Kiswahili).` }, { role: "user", content: b.instruction }], { maxTokens: 900 });
        return { json: { say: r.content } };
      }
      const schema = b.kind === "image"
        ? `{"say": "one short sentence",
 "set": {"brightness": 100, "contrast": 100, "saturate": 100, "exposure": 0, "hue": 0, "warmth": 0, "tint": 0, "blur": 0, "sharpen": 0, "grain": 0, "sepia": 0, "grayscale": 0, "vignette": 0, "preset": "none|vivid|warm|cool|mono|vintage|drama|fade|film|noir|golden"},
 "crop": "free|1:1|4:5|3:4|9:16|16:9|2:3", "rotate": 90, "flip": "x|y",
 "canvas": {"preset": "photo|instagram_post|instagram_story|facebook_cover|youtube_thumbnail|a4_flyer|poster|business_card|whatsapp_status", "bg": "#ffffff"},
 "add": [{"type": "text", "text": "…", "x": 0.5, "y": 0.85, "size": 0.07, "color": "#ffffff", "font": "Poppins|Montserrat|Georgia|Impact|Bebas|Pacifico|Courier", "weight": 800, "stroke": "#000000", "shadow": true, "bg": "#00000080", "align": "center"},
         {"type": "shape", "shape": "rect|circle|line|arrow|star|badge", "x": 0.5, "y": 0.5, "w": 0.4, "h": 0.1, "fill": "#E50914", "stroke": "#ffffff", "radius": 0.02},
         {"type": "sticker", "emoji": "🔥", "x": 0.8, "y": 0.15, "size": 0.12}],
 "removeBg": false,
 "remake": "only if the change needs new content (a new sky, new objects, other clothes): a full description of the new picture, else empty"}`
        : b.kind === "video"
          ? `{"say": "one short sentence",
 "set": {"ratio": "9:16|1:1|16:9|4:5", "bg": "#000000|blur"},
 "clip": {"speed": 1, "volume": 1, "filter": "none|vivid|warm|cool|mono|vintage|drama|fade|film|noir|golden", "transition": "none|fade|slide|zoom|wipe", "trimStart": 0, "trimEnd": null},
 "allClips": {"filter": "…", "transition": "…", "volume": 1},
 "add": [{"type": "text", "text": "…", "from": 0, "to": 3, "x": 0.5, "y": 0.85, "size": 0.07, "color": "#ffffff", "bg": "#00000080", "anim": "none|fade|pop|slide|typewriter"},
         {"type": "sticker", "emoji": "🔥", "from": 0, "to": 3, "x": 0.8, "y": 0.2, "size": 0.12}],
 "music": {"volume": 0.6, "fadeIn": true, "fadeOut": true},
 "generate": "only if they want a brand-new AI video clip: a full description, else empty"}`
          : `{"say": "one short sentence", "html": "the whole document again as clean HTML (h1–h3, p, ul/ol/li, table, strong, em), changed as asked"}`;
      const r = await chat([{ role: "system", content: `You control Jamii's ${b.kind} editor. Reply with ONE JSON object only, no other words, in this shape (values are examples; leave out what does not change; x and y are 0–1 from the top-left; sizes are a share of the width):\n${schema}` }, { role: "user", content: `Current editor: ${cut(b.state, b.kind === "doc" ? 60_000 : 2500)}\nThe person says: ${b.instruction}` }], { maxTokens: b.kind === "doc" ? 8000 : 1400, temperature: 0.3 });
      return { json: jsonFrom(r.content) ?? { say: r.content.slice(0, 400) } };
    },
    "POST /ai/doc": async (ctx, req) => {
      mustBeOn();
      const userId = await requireUser(ctx, req), m = await me(ctx, userId);
      const b = parse(z.object({ text: z.string().max(200_000), action: z.enum(["summarise", "rewrite", "formal", "simple", "fix", "translate_sw", "translate_en", "bullets", "table", "letter", "custom"]), instruction: z.string().max(2000).optional() }), req.body);
      await spend(ctx, userId, "chat", m.admin);
      const ask = { summarise: "Summarise it clearly with a short title and the key points.", rewrite: "Rewrite it to read better, keeping the meaning.", formal: "Rewrite it in a formal, professional tone.", simple: "Rewrite it in plain, simple language.", fix: "Fix spelling, grammar and punctuation only. Keep everything else.", translate_sw: "Translate it into Kiswahili.", translate_en: "Translate it into English.", bullets: "Turn it into clear bullet points with headings.", table: "Turn the information into a Markdown table.", letter: "Turn it into a well-formatted letter.", custom: b.instruction ?? "Improve it." }[b.action];
      const r = await chat([{ role: "system", content: "You edit documents. Reply with the finished document only, in Markdown, no notes before or after." }, { role: "user", content: `${ask}\n\n---\n${b.text.slice(0, 180_000)}` }], { maxTokens: 8000 });
      return { json: { text: r.content } };
    },
    /** Global search: Jamii first, then the web, then an answer that cites both. */
    "POST /ai/search": async (ctx, req) => {
      const userId = await requireUser(ctx, req), m = await me(ctx, userId), { q, answer } = parse(z.object({ q: z.string().trim().min(2).max(200), answer: z.boolean().default(true) }), req.body);
      const [jamii, web, images, videos, news] = await Promise.all([
        callApi(ctx, "GET", `/search?q=${encodeURIComponent(q.slice(0, 60))}`, req.headers).then((r) => r.json).catch(() => null),
        webSearch(ctx, req.headers, q).catch(() => []), brave("images", q), brave("videos", q), brave("news", q),
      ]);
      let ai: { text: string; sources: Array<{ n: number; title: string; url: string; site: string }> } | null = null;
      if (answer && aiOn()) {
        try {
          await spend(ctx, userId, "search", m.admin);
          const src = [...web.slice(0, 8).map((x) => ({ title: x.title, url: x.url, site: x.site, text: x.snippet })), ...news.slice(0, 3).map((x) => ({ title: x.title, url: x.url, site: x.site, text: x.description }))].map((x, i) => ({ n: i + 1, ...x }));
          const r = await chat([{ role: "system", content: "You write the answer box at the top of Jamii's search results (Kenya). First use what is on Jamii (shops, products, events, trips, people, posts), then the web results. Be short: 2–5 sentences or a few bullets. Cite web sources as [1], [2] by their number. Say plainly if the results do not answer it. Do not invent facts, prices or links." }, { role: "user", content: `Search: ${q}\n\nOn Jamii: ${cut(jamii, 5000)}\n\nWeb results: ${cut(src, 6000)}` }], { maxTokens: 900 });
          ai = { text: r.content, sources: src.map(({ n, title, url, site }) => ({ n, title, url, site })) };
        } catch { ai = null; await refund(ctx, userId, "search"); }
      }
      return { json: { q, ai, jamii, web, images, videos, news } };
    },
    "POST /ai/admin/notify": async (ctx, req) => {
      const userId = await requireUser(ctx, req), m = await me(ctx, userId);
      if (!m.admin) throw new HttpError(403, "Only the Jamii owner can notify everyone", "FORBIDDEN");
      const b = parse(z.object({ title: z.string().trim().min(2).max(140), body: z.string().trim().max(280).default(""), link: z.string().max(300).regex(/^\/(?!\/)/).default("/notifications") }), req.body);
      await ctx.runMutation(D.notifyEveryone, { title: b.title, body: b.body, link: b.link, cursor: null, sent: 0 });
      return { json: { ok: true } };
    },
  };
  for (const [k, h] of Object.entries(routes)) {
    routes[k] = async (ctx, req) => {
      try { return await h(ctx, req); }
      catch (e) {
        const c = counted.get(ctx);
        if (c && !(e instanceof HttpError && e.code === "AI_LIMIT")) await refund(ctx, c.userId, c.kind);
        throw e;
      }
    };
  }
  return routes;
}