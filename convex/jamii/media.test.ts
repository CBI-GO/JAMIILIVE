import { convexTest } from "convex-test";
import { describe, expect, test, vi } from "vitest";
import schema from "../schema";
import { modules } from "../test.setup";
import type { ActionCtx } from "../_generated/server";
import { routes } from "./core/media";

describe("Big uploads (videos)", () => {
  test("a stored video is checked and given a link; a file of the wrong type is deleted", async () => {
    const t = convexTest(schema, modules);
    const spy = vi.spyOn(await import("./kit"), "requireUser").mockResolvedValue("u1" as never);
    const q = t.query as unknown as (r: unknown, x: unknown) => Promise<unknown>;
    const run = (body: unknown) => routes["POST /media/finish"]({ runQuery: (r: unknown, x: unknown) => q(r, x), storage: { getUrl: (id: string) => t.run((c) => c.storage.getUrl(id as never)), delete: (id: string) => t.run((c) => c.storage.delete(id as never)) } } as unknown as ActionCtx,
      { method: "POST", path: "/media/finish", query: new URLSearchParams(), body, rawBody: "", headers: new Headers(), params: {} });
    const vid = await t.run((c) => c.storage.store(new Blob([new Uint8Array(2048)], { type: "video/mp4" })));
    const r = await run({ storageId: vid });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ type: "video", mime: "video/mp4", size: 2048 });
    expect(String((r.json as { url: string }).url)).toMatch(/^https?:/);
    const bad = await t.run((c) => c.storage.store(new Blob([new Uint8Array(10)], { type: "application/x-msdownload" })));
    await expect(run({ storageId: bad })).rejects.toThrow(/Send photos, videos/);
    expect(await t.run((c) => c.storage.get(bad))).toBeNull();
    spy.mockRestore();
  });
});