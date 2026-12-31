import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "../schema";
import { internal } from "../_generated/api";
import { modules } from "../test.setup";
import type { Id } from "../_generated/dataModel";

async function newClient(t: ReturnType<typeof convexTest>, phone = "254712345678"): Promise<Id<"ttUsers">> {
  return t.run((ctx) =>
    ctx.db.insert("ttUsers", {
      phone, name: "MARY WANJIKU", roles: ["client"], status: "active", pinFails: 0, lang: "en",
      qrCode: "AABCDEFGHJKL", referralCode: "REF123", networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000,
    }),
  );
}

describe("Jamii settings", () => {
  test("turning prompts on records consent and saves limits", async () => {
    const t = convexTest(schema, modules);
    const userId = await newClient(t);
    await t.mutation(internal.jamii.client.updateSettings, { userId, promptsEnabled: true, maxPerTxn: 3000, lang: "sw" });
    const p = await t.query(internal.jamii.client.profile, { userId });
    expect(p.client.promptsEnabled).toBe(true);
    expect(p.client.consentAt).not.toBeNull();
    expect(p.client.maxPerTxn).toBe(3000);
    expect(p.client.lang).toBe("sw");
  });

  test("limits out of range are refused", async () => {
    const t = convexTest(schema, modules);
    const userId = await newClient(t);
    await expect(t.mutation(internal.jamii.client.updateSettings, { userId, dailyLimit: 0 })).rejects.toThrow();
    await expect(t.mutation(internal.jamii.client.updateSettings, { userId, maxPerTxn: 300000 })).rejects.toThrow();
    await expect(t.mutation(internal.jamii.client.updateSettings, { userId, networkCode: "999" })).rejects.toThrow();
  });

  test("a customer cannot block someone else's card", async () => {
    const t = convexTest(schema, modules);
    const owner = await newClient(t);
    const other = await newClient(t, "254799999999");
    await t.run((ctx) => ctx.db.insert("ttQrCards", { userId: owner, code: "C12345678901", kind: "qr_card", status: "active", activatedAt: new Date().toISOString() }));
    await expect(t.mutation(internal.jamii.client.voidCard, { userId: other, code: "C12345678901" })).rejects.toThrow();
    await t.mutation(internal.jamii.client.voidCard, { userId: owner, code: "C12345678901" });
    const p = await t.query(internal.jamii.client.profile, { userId: owner });
    expect(p.cards[0].status).toBe("void");
  });

  test("new QR replaces the old one", async () => {
    const t = convexTest(schema, modules);
    const userId = await newClient(t);
    const r = await t.mutation(internal.jamii.client.rotateQr, { userId });
    expect(r.qrCode).not.toBe("AABCDEFGHJKL");
    expect(r.qrPayload).toBe(`JAMII:${r.qrCode}`);
  });

  test("vehicles are cleaned and not added twice", async () => {
    const t = convexTest(schema, modules);
    const userId = await newClient(t);
    await t.mutation(internal.jamii.client.addVehicle, { userId, plate: "kbx 123a" });
    await t.mutation(internal.jamii.client.addVehicle, { userId, plate: "KBX-123A" });
    const v = await t.query(internal.jamii.client.vehicles, { userId });
    expect(v.vehicles.map((x) => x.plate)).toEqual(["KBX123A"]);
    await expect(t.mutation(internal.jamii.client.addVehicle, { userId, plate: "ab" })).rejects.toThrow();
  });

  test("photos must be small images", async () => {
    const t = convexTest(schema, modules);
    const userId = await newClient(t);
    await expect(t.mutation(internal.jamii.client.setPhoto, { userId, image: "not a photo" })).rejects.toThrow();
    await t.mutation(internal.jamii.client.setPhoto, { userId, image: "data:image/png;base64,AAAA" });
    expect((await t.query(internal.jamii.client.profile, { userId })).client.photo).toBe("data:image/png;base64,AAAA");
    await t.mutation(internal.jamii.client.deletePhoto, { userId });
    expect((await t.query(internal.jamii.client.profile, { userId })).client.photo).toBeNull();
  });
});
