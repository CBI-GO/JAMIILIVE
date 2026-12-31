/** Netiplay HTTP routes: data.ts (watching, studio, rights checks) and the admin's Internet Archive import. */
import { z } from "zod";
import { internal } from "../../_generated/api";
import type { Routes } from "../kit";
import * as kit from "../kit";
import { HttpError } from "../lib";
import { routesFrom } from "../core/area";
import * as data from "./data";

const N = internal.jamii.netiplay.data;

type ArchiveFile = { name: string; format?: string; size?: string };
type ArchiveMeta = {
  metadata?: { identifier?: string; mediatype?: string; title?: string; year?: string; date?: string; description?: string | string[]; licenseurl?: string; runtime?: string; subject?: string | string[] };
  files?: ArchiveFile[];
};

/** "https://archive.org/details/abc" or just "abc" → "abc". */
function archiveId(item: string) {
  const s = item.trim();
  const m = s.match(/archive\.org\/(?:details|download)\/([^/?#]+)/);
  const id = m ? m[1] : s;
  if (!/^[A-Za-z0-9._-]{2,100}$/.test(id)) throw new HttpError(400, "Paste an archive.org film address", "BAD_ITEM");
  return id;
}

/** Only public-domain marks and open licences that allow showing the film (no "non-commercial"). */
function licenceOk(url: string) {
  const u = url.toLowerCase();
  if (u.includes("/publicdomain/")) return true;
  return u.includes("creativecommons.org/licenses/") && !u.includes("-nc");
}

/** "1:35:58" or "95 min" → minutes. */
function minutesOf(runtime?: string) {
  if (!runtime) return undefined;
  const parts = runtime.split(":").map((x) => Number(x));
  if (parts.length >= 2 && parts.every((x) => Number.isFinite(x))) {
    const [h, m] = parts.length === 3 ? [parts[0], parts[1]] : [0, parts[0]];
    return Math.max(1, h * 60 + m);
  }
  const n = parseInt(runtime, 10);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Prefer the full-quality h.264 file, else the largest mp4. */
function bestVideo(files: ArchiveFile[]) {
  const mp4 = files.filter((f) => f.name.toLowerCase().endsWith(".mp4"));
  return mp4.find((f) => (f.format ?? "").toLowerCase().includes("h.264")) ?? [...mp4].sort((a, b) => Number(b.size ?? 0) - Number(a.size ?? 0))[0];
}

const plain = (s: string) => s.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

export const routes: Routes = {
  ...routesFrom(data.handlers, N.get, N.post),
  "POST /netiplay/admin/import": async (ctx, req) => {
    const userId = await kit.requireUser(ctx, req);
    if (!(await ctx.runQuery(N.isAdminUser, { userId }))) throw new HttpError(403, "Only a Jamii admin can import films", "FORBIDDEN");
    const b = kit.parse(z.object({ item: z.string().min(2).max(300), confirmWhy: z.string().trim().min(10).max(500).optional() }), req.body);
    const id = archiveId(b.item);

    const res = await fetch(`https://archive.org/metadata/${encodeURIComponent(id)}`);
    if (!res.ok) throw new HttpError(502, "Could not reach archive.org. Try again.", "EXTERNAL_SERVICE_ERROR");
    const meta = (await res.json()) as ArchiveMeta;
    const md = meta.metadata;
    if (!md?.identifier || md.mediatype !== "movies") throw new HttpError(400, "That archive.org item is not a film", "BAD_ITEM");

    const licence = md.licenseurl ?? "";
    let rightsNote: string;
    if (licence) {
      if (!licenceOk(licence)) throw new HttpError(400, "This film's licence does not allow Jamii to show it", "RIGHTS_UNCLEAR");
      rightsNote = `Licence: ${licence}`;
    } else {
      if (!b.confirmWhy) throw new HttpError(400, "archive.org shows no licence for this film. To add it, write why it is public domain.", "RIGHTS_UNCLEAR");
      rightsNote = b.confirmWhy;
    }

    const file = bestVideo(meta.files ?? []);
    if (!file) throw new HttpError(400, "This item has no mp4 video to play", "NO_VIDEO");
    const yearNum = parseInt(md.year ?? md.date ?? "", 10);
    const description = Array.isArray(md.description) ? md.description.join(" ") : md.description ?? "";
    const subjects = (Array.isArray(md.subject) ? md.subject : (md.subject ?? "").split(";")).map((s) => s.trim());

    const titleId = await ctx.runMutation(N.addImported, {
      ownerId: userId, kind: "movie", title: (md.title ?? id).slice(0, 140),
      year: Number.isFinite(yearNum) && yearNum >= 1888 && yearNum <= 2100 ? yearNum : undefined,
      synopsis: plain(description).slice(0, 3000), genres: ["Classic", ...subjects], minutes: minutesOf(md.runtime),
      poster: `https://archive.org/services/img/${encodeURIComponent(id)}`,
      url: `https://archive.org/download/${encodeURIComponent(id)}/${encodeURIComponent(file.name)}`,
      rightsNote, downloadable: true, live: true,
    });
    return { status: 201, json: { id: titleId } };
  },
};
