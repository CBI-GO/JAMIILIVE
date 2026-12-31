import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import schema from "../schema";
import { internal } from "../_generated/api";
import { modules } from "../test.setup";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx } from "../_generated/server";
import { handlers } from "./netiplay/data";
import { routes } from "./netiplay/routes";

type T = ReturnType<typeof convexTest>;
const person = (t: T, phone: string, roles = ["client"]): Promise<Id<"ttUsers">> => t.run((ctx) => ctx.db.insert("ttUsers", {
  phone, name: "MARY WANJIKU", roles, status: "active", pinFails: 0, lang: "en",
  qrCode: "AQ" + phone.slice(-9), referralCode: "R" + phone.slice(-6), networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000,
}));
async function ask(t: T, method: string, path: string, userId: string | undefined, o: { body?: unknown; params?: Record<string, string>; query?: Record<string, string> } = {}) {
  const key = `${method} ${path}`, N = internal.jamii.netiplay.data;
  const a = { key, params: o.params ?? {}, query: o.query ?? {}, bodyJson: JSON.stringify(o.body ?? {}), appUrl: "", ...(userId ? { userId: userId as never } : {}) };
  const out = JSON.parse("read" in handlers[key] ? await t.query(N.get, a) : await t.mutation(N.post, a));
  return out && typeof out === "object" && "$created" in out ? out.$created : out;
}
const film = { kind: "movie", title: "Nairobi Nights", year: 2025, synopsis: "A city story.", genres: ["Drama", "Kenyan"], age: "16", source: "own", rightsHolder: "Mary Films Ltd", rightsNote: "We made it and own all rights.", downloadable: true, poster: "https://example.com/p.jpg", confirm: true };

describe("Netiplay", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  test("a rights holder adds a film; nobody sees it until an admin checks it; then it plays, counts views and can be kept offline", async () => {
    const t = convexTest(schema, modules), maker = await person(t, "254712000001"), viewer = await person(t, "254712000002"), admin = await person(t, "254712000003", ["client", "admin"]);
    await expect(ask(t, "POST", "/netiplay/titles", maker, { body: { ...film, confirm: false } })).rejects.toThrow(/rights/);
    const { id } = await ask(t, "POST", "/netiplay/titles", maker, { body: film });
    await expect(ask(t, "GET", "/netiplay/t/:id", viewer, { params: { id } })).rejects.toThrow(/not on Netiplay/);
    await expect(ask(t, "POST", "/netiplay/titles/:id/submit", maker, { params: { id } })).rejects.toThrow(/Upload the film/);
    // a random link is refused; an upload (or an archive.org / storage address) is fine
    await expect(ask(t, "POST", "/netiplay/titles/:id/video", maker, { params: { id }, body: { url: "https://piratefilms.example/x.mp4" } })).rejects.toThrow(/Upload the video/);
    const storageId = await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array([0, 0, 0, 24])], { type: "video/mp4" })));
    await ask(t, "POST", "/netiplay/titles/:id/video", maker, { params: { id }, body: { storageId } });
    expect((await ask(t, "POST", "/netiplay/titles/:id/submit", maker, { params: { id } })).status).toBe("review");
    expect((await ask(t, "GET", "/netiplay/studio", admin)).review.map((x: { id: string }) => x.id)).toContain(id);
    await expect(ask(t, "GET", "/netiplay/t/:id", viewer, { params: { id } })).rejects.toThrow(/not on Netiplay/);
    await ask(t, "POST", "/netiplay/admin/titles/:id", admin, { params: { id }, body: { decision: "approve" } });

    const home = await ask(t, "GET", "/netiplay/home", undefined);
    expect(home.rows.find((r: { key: string }) => r.key === "new").items[0]).toMatchObject({ title: "Nairobi Nights", downloadable: true });
    const page = await ask(t, "GET", "/netiplay/t/:id", viewer, { params: { id } });
    expect(page.play).toMatch(/^https?:/); expect(page.rights.holder).toBe("Mary Films Ltd"); expect(page.mine).toBe(false);
    await ask(t, "POST", "/netiplay/progress", viewer, { body: { titleId: id, at: 600, dur: 5400 } });
    await ask(t, "POST", "/netiplay/progress", viewer, { body: { titleId: id, at: 900, dur: 5400 } });
    expect((await ask(t, "GET", "/netiplay/t/:id", viewer, { params: { id } }))).toMatchObject({ views: 1, progress: { at: 900 } });
    expect((await ask(t, "GET", "/netiplay/home", viewer)).resume[0]).toMatchObject({ title: "Nairobi Nights", at: 900 });
    expect((await ask(t, "POST", "/netiplay/list/:id", viewer, { params: { id } })).listed).toBe(true);
    expect((await ask(t, "GET", "/netiplay/list", viewer)).items).toHaveLength(1);
    // only the owner (or an admin) can change it; a change by the owner sends it back for checking
    await expect(ask(t, "POST", "/netiplay/titles/:id", viewer, { params: { id }, body: { title: "Mine now" } })).rejects.toThrow(/Only the person/);
    await ask(t, "POST", "/netiplay/titles/:id", maker, { params: { id }, body: { synopsis: "New words" } });
    await expect(ask(t, "GET", "/netiplay/t/:id", viewer, { params: { id } })).rejects.toThrow(/not on Netiplay/);
  });

  test("a licence that has ended hides the title; a report reaches the admin, who can take it down", async () => {
    const t = convexTest(schema, modules), maker = await person(t, "254712000001", ["client", "admin"]), viewer = await person(t, "254712000002");
    const storageId = await t.run((ctx) => ctx.storage.store(new Blob([new Uint8Array([1])], { type: "video/mp4" })));
    const { id } = await ask(t, "POST", "/netiplay/titles", maker, { body: { ...film, source: "licensed", rightsUntil: Date.now() + 60_000 } });
    await ask(t, "POST", "/netiplay/titles/:id/video", maker, { params: { id }, body: { storageId } });
    expect((await ask(t, "POST", "/netiplay/titles/:id/submit", maker, { params: { id } })).status).toBe("live"); // admins go live at once
    await ask(t, "POST", "/netiplay/report/:id", viewer, { params: { id }, body: { reason: "This is my film, uploaded without permission" } });
    expect((await ask(t, "GET", "/netiplay/studio", maker)).reports[0]).toMatchObject({ title: "Nairobi Nights" });
    await ask(t, "POST", "/netiplay/admin/titles/:id", maker, { params: { id }, body: { decision: "remove", reason: "Rights dispute" } });
    expect((await ask(t, "GET", "/netiplay/home", undefined)).total).toBe(0);
    await ask(t, "POST", "/netiplay/admin/titles/:id", maker, { params: { id }, body: { decision: "approve" } });
    expect((await ask(t, "GET", "/netiplay/home", undefined)).total).toBe(1);
    await t.run((ctx) => ctx.db.patch("ttNpTitles", id as Id<"ttNpTitles">, { rightsUntil: Date.now() - 1 }));
    expect((await ask(t, "GET", "/netiplay/home", undefined)).total).toBe(0);
  });

  test("archive.org import takes only public-domain or open-licence films", async () => {
    const t = convexTest(schema, modules), admin = await person(t, "254712000003", ["client", "admin"]);
    vi.spyOn(await import("./kit"), "requireUser").mockResolvedValue(admin as never);
    const meta = (licenseurl: string) => ({ metadata: { identifier: "night_of_the_living_dead", mediatype: "movies", title: "Night of the Living Dead", year: "1968", description: "<p>Classic.</p>", licenseurl, runtime: "1:35:58" }, files: [{ name: "night.ogv", format: "Ogg Video" }, { name: "night_512kb.mp4", format: "512Kb MPEG4", size: "300000000" }, { name: "night.mp4", format: "h.264", size: "900000000" }] });
    const run = async (licence: string, extra: Record<string, unknown> = {}) => {
      vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(meta(licence)), { status: 200 })));
      const q = t.query as unknown as (r: unknown, x: unknown) => Promise<unknown>, m = t.mutation as unknown as (r: unknown, x: unknown) => Promise<unknown>;
      const ctx = { runQuery: (ref: unknown, x: unknown) => q(ref, x), runMutation: (ref: unknown, x: unknown) => m(ref, x) } as unknown as ActionCtx;
      return routes["POST /netiplay/admin/import"](ctx, { method: "POST", path: "/netiplay/admin/import", query: new URLSearchParams(), body: { item: "https://archive.org/details/night_of_the_living_dead", ...extra }, rawBody: "", headers: new Headers(), params: {} });
    };
    await expect(run("http://creativecommons.org/licenses/by-nc/3.0/")).rejects.toThrow(/does not allow/);
    await expect(run("")).rejects.toThrow(/write why/);
    const r = await run("http://creativecommons.org/publicdomain/mark/1.0/");
    expect(r.status).toBe(201);
    const page = await ask(t, "GET", "/netiplay/t/:id", undefined, { params: { id: (r.json as { id: string }).id } });
    expect(page).toMatchObject({ title: "Night of the Living Dead", year: 1968, minutes: 95, rights: { source: "public_domain" }, play: "https://archive.org/download/night_of_the_living_dead/night.mp4" });
    expect((await run("", { confirmWhy: "US film from 1968 published without a copyright notice" })).status).toBe(201);
  });
});