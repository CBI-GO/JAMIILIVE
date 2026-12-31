/** Every address of the server: /api/... (jamii/router.ts), photo and file uploads, and the messages from Olefi and Reawap. */
import { httpRouter } from "convex/server";
import { env, httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { readCallback } from "./jamii/core/olefi";
import { fromReawap, type ReawapEvent } from "./jamii/core/reawap";
import { take } from "./jamii/core/webhooks";
import { normalizePhone } from "./jamii/lib";
import { corsHeaders, sessionUserId, jamiiApi } from "./jamii/router";

// ---------------- photos/videos for events and chats → Convex file storage ----------------
const MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/webm", "video/quicktime",
  // Jamii Chat: voice notes, music and documents
  "audio/webm", "audio/ogg", "audio/mpeg", "audio/mp4", "audio/aac", "audio/wav", "audio/x-m4a",
  "application/pdf", "text/plain", "text/csv", "application/zip", "application/msword", "application/vnd.ms-excel", "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation"];
const MEDIA_MAX = 20 * 1024 * 1024;

const json = (request: Request, status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...corsHeaders(request) } });

const uploadMedia = httpAction(async (ctx, request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(request) });
  const userId = await sessionUserId(ctx, request.headers.get("authorization"));
  if (!userId) return json(request, 401, { error: "Session expired, please log in again", code: "UNAUTHENTICATED" });
  const mime = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!MEDIA_TYPES.includes(mime)) return json(request, 400, { error: "Send photos, videos, voice notes, audio, PDF, Word, Excel, PowerPoint, text or ZIP files", code: "BAD_TYPE" });
  const blob = await request.blob();
  if (!blob.size) return json(request, 400, { error: "Empty file", code: "EMPTY" });
  if (blob.size > MEDIA_MAX) return json(request, 413, { error: "That file is too big (max 20 MB)", code: "TOO_BIG" });
  const storageId = await ctx.storage.store(new Blob([await blob.arrayBuffer()], { type: mime }));
  const url = await ctx.storage.getUrl(storageId);
  const type = mime.startsWith("video/") ? "video" : mime.startsWith("image/") ? "image" : mime.startsWith("audio/") ? "audio" : "file";
  return json(request, 201, { url, type, mime, size: blob.size });
});

// ---------------- Olefi: how a prompt or a payout ended ----------------
const olefi = httpAction(async (ctx, request) => {
  const raw = await request.text(), r = await readCallback(request.headers, new URL(request.url).pathname, raw);
  if (r) await take(ctx, r, raw, "olefi");
  return new Response("ok"); // also when it was refused: a stranger learns nothing
});

// ---------------- Reawap: WhatsApp delivery ticks, and what customers write ----------------
const reawap = httpAction(async (ctx, request) => {
  const raw = await request.text();
  if (!(await fromReawap(request.headers.get("reawap-signature"), raw))) return new Response("Forbidden", { status: 403 });
  let e: ReawapEvent; try { e = JSON.parse(raw) as ReawapEvent; } catch { return new Response("ok"); }
  const d = e.data ?? {}, what = (e.type ?? request.headers.get("reawap-event") ?? "").replace(/^message\./, "");
  if (!d.id) return new Response("ok");
  if (["sent", "delivered", "read", "failed"].includes(what)) { await ctx.runMutation(internal.jamii.core.reawap.tick, { reawapId: d.id, status: what }); return new Response("ok"); }
  const group = d.isGroup || /@g\.us|@broadcast|status@/i.test(`${d.from ?? ""} ${d.chatId ?? ""}`);
  if (what !== "received" || !d.from || d.fromMe || group || (env.REAWAP_NUMBER_ID && (e.numberId ?? d.numberId ?? env.REAWAP_NUMBER_ID) !== env.REAWAP_NUMBER_ID)) return new Response("ok");
  let phone: string; try { phone = normalizePhone(d.from.replace(/@.*$/, "")); } catch { return new Response("ok"); }
  if (!(await ctx.runMutation(internal.jamii.core.webhooks.record, { source: "whatsapp", eventKey: `wa:${d.id}`, payload: "{}" }))) return new Response("ok"); // sent twice
  await ctx.runMutation(internal.jamii.more.data.post, { key: "POST /chat#", params: {}, query: {}, bodyJson: JSON.stringify({ phone, text: (typeof d.text === "string" ? d.text : "").slice(0, 200) }), appUrl: (env.APP_URL ?? "").replace(/\/$/, "") });
  return new Response("ok");
});

const http = httpRouter();
http.route({ path: "/olefi/callback", method: "POST", handler: olefi });
http.route({ path: "/reawap/webhook", method: "POST", handler: reawap });
http.route({ path: "/api/media", method: "POST", handler: uploadMedia });
http.route({ path: "/api/media", method: "OPTIONS", handler: uploadMedia });
for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const) {
  http.route({ pathPrefix: "/api/", method, handler: jamiiApi });
}
export default http;
