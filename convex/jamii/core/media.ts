/**
 * Big uploads (videos, long voice notes, large documents). /api/media takes files up to 20 MB in one request;
 * anything bigger goes straight to file storage:
 *   1. POST /media/upload-url        → a one-time address
 *   2. the phone sends the file there (with progress) → { storageId }
 *   3. POST /media/finish {storageId} → checked (type and size) → { url, type, mime, size }
 * Files of a type or size that is not allowed are deleted at once.
 */
import { v } from "convex/values";
import { z } from "zod";
import { internalQuery } from "../../_generated/server";
import type { Id } from "../../_generated/dataModel";
import { internal } from "../../_generated/api";
import { parse, requireUser } from "../kit";
import type { Routes } from "../kit";
import { HttpError } from "../lib";

export const MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "video/mp4", "video/webm", "video/quicktime", "video/3gpp", "video/x-matroska",
  "audio/webm", "audio/ogg", "audio/mpeg", "audio/mp4", "audio/aac", "audio/wav", "audio/x-m4a",
  "application/pdf", "text/plain", "text/csv", "application/zip", "application/msword", "application/vnd.ms-excel", "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation"];
/** Biggest file per kind (bytes). */
export const MAX = { video: 500 * 1024 * 1024, audio: 100 * 1024 * 1024, image: 30 * 1024 * 1024, file: 100 * 1024 * 1024 };
export const kindOf = (mime: string) => (mime.startsWith("video/") ? "video" : mime.startsWith("image/") ? "image" : mime.startsWith("audio/") ? "audio" : "file") as keyof typeof MAX;

export const meta = internalQuery({
  args: { id: v.id("_storage") },
  returns: v.union(v.null(), v.object({ size: v.number(), contentType: v.optional(v.string()) })),
  handler: async (ctx, a) => { const m = await ctx.db.system.get(a.id); return m ? { size: m.size, contentType: m.contentType } : null; },
});

export const routes: Routes = {
  "POST /media/upload-url": async (ctx, req) => {
    await requireUser(ctx, req);
    return { json: { url: await ctx.storage.generateUploadUrl() } };
  },
  "POST /media/finish": async (ctx, req) => {
    await requireUser(ctx, req);
    const { storageId, type } = parse(z.object({ storageId: z.string().min(5).max(80), type: z.string().max(120).optional() }), req.body);
    const id = storageId as Id<"_storage">;
    const m = await ctx.runQuery(internal.jamii.core.media.meta, { id }).catch(() => null);
    if (!m) throw new HttpError(400, "The upload did not finish. Try again.", "BAD_UPLOAD");
    const mime = String(m.contentType || type || "").split(";")[0].trim().toLowerCase();
    const kind = kindOf(mime);
    if (!MEDIA_TYPES.includes(mime)) { await ctx.storage.delete(id); throw new HttpError(400, "Send photos, videos, voice notes, audio, PDF, Word, Excel, PowerPoint, text or ZIP files", "BAD_TYPE"); }
    if (m.size > MAX[kind]) { await ctx.storage.delete(id); throw new HttpError(413, `That file is too big (max ${Math.round(MAX[kind] / 1048576)} MB)`, "TOO_BIG"); }
    if (!m.size) { await ctx.storage.delete(id); throw new HttpError(400, "Empty file", "EMPTY"); }
    return { status: 201, json: { url: await ctx.storage.getUrl(id), type: kind, mime, size: m.size } };
  },
};