/**
 * Jamii accounts. Everybody: Google → phone number → a code on WhatsApp (Reawap) → name and PIN → session.
 * Next time: Google and the PIN. The app locks after 5 minutes and only the PIN opens it. Forgot PIN: Google and a new WhatsApp code.
 * Hashing and randomness happen in the HTTP layer (jamii/router.ts).
 */
import { ConvexError, v } from "convex/values";
import { internal } from "../_generated/api";
import { internalMutation, internalQuery, env } from "../_generated/server";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { noRealMoney } from "./core/olefi";
import { jsonOr } from "./kit";
import { claim } from "./chat/contacts";
import { ACCOUNTS_PER_PHONE, accountNumber, capsName, inMs, newClientQrCode, networkOf, normalizePhone, nowIso, randomCode, realPhone } from "./lib";

const fail = (status: number, message: string, code: string) => new ConvexError({ status, message, code });
const badReq = (message: string, code: string) => fail(400, message, code);

const SESSION_MS = 30 * 24 * 3600_000;
const OTP_MS = 5 * 60_000;
const OTP_MAX_ATTEMPTS = 5;
export const REFERRAL_REWARD = 50;

/**
 * The Jamii owner (OWNER_PHONE and OWNER_EMAIL in Convex): this number opens the owner account only together
 * with this Google email. With another Google account it opens that person's own account. The number alone is never enough, because anybody can type a number. Without both settings there is no owner account.
 */
const ownerPhone = () => { try { return env.OWNER_PHONE && env.OWNER_EMAIL ? normalizePhone(env.OWNER_PHONE) : null; } catch { return null; } };
const ownerEmail = () => env.OWNER_EMAIL?.trim().toLowerCase() || null;
const isOwnerPhone = (phone: string) => phone === ownerPhone();
export const isOwner = (u: Doc<"ttUsers"> | null) => !!u && isOwnerPhone(u.phone) && u.roles.length === 1 && u.roles[0] === "admin";
/** Who hears about problems: the owner, or every admin while there is no owner account. */
export async function ownerIds(ctx: QueryCtx): Promise<Array<Id<"ttUsers">>> {
  const phone = ownerPhone(), u = phone ? await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", phone)).first() : null;
  if (isOwner(u)) return [u!._id];
  return (await ctx.db.query("ttUsers").withIndex("by_phone").take(5000)).filter((x) => x.roles.includes("admin")).map((x) => x._id).slice(0, 10);
}
const isOwnerPass = (hx: Pass | null) => !!hx && !!ownerPhone() && hx.emailVerified && hx.email?.toLowerCase() === ownerEmail();

type Pass = { sub: string; email?: string; emailVerified: boolean; name?: string };

async function getPass(ctx: QueryCtx, hxHash: string | undefined): Promise<Pass> {
  if (!hxHash) throw fail(401, "Sign in with Google first", "GOOGLE_REQUIRED");
  const p = await ctx.db.query("ttGooglePasses").withIndex("by_tokenHash", (q) => q.eq("tokenHash", hxHash)).unique();
  if (!p || p.expiresAt < nowIso()) throw fail(401, "Your sign-in expired. Sign in again.", "GOOGLE_REQUIRED");
  return { sub: p.sub, email: p.email, emailVerified: p.emailVerified, name: p.name };
}

/** The owner's number works only with the owner's Google email, and that email only with the owner's number. */
function ownerOnly(phone: string, hx: Pass) {
  if (isOwnerPhone(phone) && !isOwnerPass(hx)) throw badReq("This number cannot be used with this Google account.", "OWNER_ONLY");
  if (!isOwnerPhone(phone) && isOwnerPass(hx)) throw badReq("This Google account opens the owner account. Use another account for another number.", "OWNER_ONLY");
}
/** How a number was proven. "sms" and "kes1" are from before WhatsApp codes. A code shown on the screen while testing proves nothing. */
const PROVEN = ["whatsapp", "sms", "kes1"];
const proven = (u: Doc<"ttUsers">) => PROVEN.includes(u.phoneProof ?? "");
/** Numbers accepted during testing must be proven again when real money starts. */
export const unproven = (u: Doc<"ttUsers"> | null) => !!u && !noRealMoney() && !proven(u) && !isOwner(u);
/** This Google account may open this phone account with the PIN alone: it did so before, after a code to the phone. */
const settled = (u: Doc<"ttUsers"> | null, hx: Pass) => !!u?.pinHash && u.googleSub === hx.sub && !unproven(u);

const byPhone = (ctx: QueryCtx, phone: string) =>
  ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", phone)).first();

/**
 * The Google account decides which account opens, not the phone: this Google's own account on this phone, else a number made by an agent or
 * an admin that nobody has claimed, else the next free account number of this phone. Nothing is opened or made here: the code still has to come.
 */
async function accountOf(ctx: QueryCtx, typed: string, hx: Pass): Promise<string> {
  const phone = realPhone(typed); if (isOwnerPass(hx)) return phone;
  const mine = await ctx.db.query("ttUsers").withIndex("by_googleSub", (q) => q.eq("googleSub", hx.sub)).first();
  if (mine && realPhone(mine.phone) === phone) return mine.phone;
  if (mine) throw badReq("This sign-in is already linked to another phone number.", "GOOGLE_LINKED");
  for (let n = 1; n <= ACCOUNTS_PER_PHONE; n++) {
    const number = accountNumber(phone, n), u = await byPhone(ctx, number);
    if (n === 1 && isOwnerPhone(phone)) continue;
    notSuspended(u); // a suspended person does not get a new account with another Google account
    if (!u || (n === 1 && !u.googleSub)) return number;
  }
  throw badReq(`This phone already has ${ACCOUNTS_PER_PHONE} Jamii accounts. Sign in with one of them.`, "TOO_MANY_ACCOUNTS");
}

/** Stop a phone account being taken over by a different Google account. */
function sameGoogle(user: Doc<"ttUsers"> | null, hx: Pass) {
  if (user?.googleSub && user.googleSub !== hx.sub)
    throw badReq("This phone number is linked to another sign-in. Sign in with that account, or call Jamii support.", "LINKED_ELSEWHERE");
}
function notSuspended(user: Doc<"ttUsers"> | null) {
  if (user && user.status !== "active") throw badReq("This account is suspended. Call Jamii support.", "SUSPENDED");
}

async function audit(ctx: MutationCtx, userId: Id<"ttUsers"> | undefined, action: string, meta?: Record<string, unknown>) {
  await ctx.db.insert("ttAudit", { userId, action, entity: "user", entityId: userId ?? "", meta: meta ? JSON.stringify(meta) : undefined });
}

const ownerEmails = () => (env.OWNER_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
const adminPhones = () => (env.ADMIN_PHONES ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export const userOut = (u: Doc<"ttUsers">) => ({
  id: u._id, phone: u.phone, name: u.name, roles: u.roles, email: u.email ?? null, verified: !!u.verifiedAt,
  verifiedName: u.verifiedName ?? null, username: u.username ?? null, accountType: u.accountType ?? null, hasPin: !!u.pinHash,
});

/** Business logins waiting for this person: both the verified email and the phone must match. */
async function acceptInvites(ctx: MutationCtx, userId: Id<"ttUsers">, phone: string, email: string) {
  const invites = await ctx.db.query("ttBusinessInvites").withIndex("by_email", (q) => q.eq("email", email.toLowerCase())).take(20);
  for (const i of invites) {
    if (i.acceptedAt || i.phone !== phone) continue;
    await joinBusiness(ctx, i.merchantId, userId, i.role, i.staffRole);
    await ctx.db.patch("ttBusinessInvites", i._id, { acceptedAt: nowIso() });
  }
}

/** Add (or change) a person in a business and give them the business screens. An owner is never downgraded. */
export async function joinBusiness(ctx: MutationCtx, merchantId: Id<"ttMerchants">, userId: Id<"ttUsers">, role: string, staffRole?: string) {
  const old = await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", merchantId).eq("userId", userId)).first();
  if (!old) await ctx.db.insert("ttMerchantMembers", { merchantId, userId, role, staffRole, status: "active" });
  else if (old.role !== "owner") await ctx.db.patch("ttMerchantMembers", old._id, { role, staffRole: staffRole ?? old.staffRole });
  const u = await ctx.db.get("ttUsers", userId);
  if (u && isOwnerPhone(u.phone)) throw badReq("The owner account cannot join a business.", "OWNER_ONLY");
  if (u && !u.roles.includes("merchant")) await ctx.db.patch("ttUsers", userId, { roles: [...u.roles, "merchant"] });
}

/** While codes show on screen, a business account made by an admin can only be claimed with an invited email. */
async function guardUnclaimedBusiness(ctx: QueryCtx, user: Doc<"ttUsers"> | null, hx: Pass, proof: string) {
  if (!user || user.googleSub || PROVEN.includes(proof)) return;
  const member = await ctx.db.query("ttMerchantMembers").withIndex("by_userId", (q) => q.eq("userId", user._id)).first();
  if (!member && !user.roles.includes("admin")) return;
  const email = hx.emailVerified ? hx.email?.toLowerCase() : undefined;
  const invites = email ? await ctx.db.query("ttBusinessInvites").withIndex("by_email", (q) => q.eq("email", email)).take(20) : [];
  if (!invites.some((i) => i.phone === user.phone))
    throw badReq("This number belongs to a business account. Sign in with the email the business gave Jamii, or call Jamii support.", "BUSINESS_EMAIL_REQUIRED");
}

/** With an authenticator app switched on, the session opens nothing until that code is right. */
async function openSession(ctx: MutationCtx, user: Doc<"ttUsers">, sessionHash: string): Promise<{ user: ReturnType<typeof userOut>; totpRequired?: boolean }> {
  await ctx.db.insert("ttSessions", user.totpOn ? { tokenHash: sessionHash, userId: user._id, expiresAt: inMs(10 * 60_000), pre: true } : { tokenHash: sessionHash, userId: user._id, expiresAt: inMs(SESSION_MS) });
  return user.totpOn ? { user: { id: user._id, name: user.name } as ReturnType<typeof userOut>, totpRequired: true } : { user: userOut(user) };
}
/** Last step of every sign-in: admin role, link the Google account, open a session. */
async function finishLogin(ctx: MutationCtx, given: Doc<"ttUsers">, hx: Pass, sessionHash: string): Promise<{ user: ReturnType<typeof userOut>; totpRequired?: boolean }> {
  const user = (await ctx.db.get("ttUsers", given._id)) ?? given; // callers may have just changed it
  ownerOnly(user.phone, hx);
  const roles = [...user.roles];
  // A code shown on screen proves nothing about who owns the phone, so an admin phone must be proven by WhatsApp.
  const adminEmail = hx.emailVerified && !!hx.email && ownerEmails().includes(hx.email.toLowerCase());
  const provenPhone = proven(user) && adminPhones().includes(user.phone);
  if ((adminEmail || provenPhone) && !roles.includes("admin")) {
    roles.push("admin");
    await audit(ctx, user._id, "admin.granted", { by: adminEmail ? "email" : "phone" });
  }
  if (user.googleSub !== hx.sub) {
    const other = await ctx.db.query("ttUsers").withIndex("by_googleSub", (q) => q.eq("googleSub", hx.sub)).first();
    if (other && other._id !== user._id) throw badReq("This sign-in is already linked to another phone number.", "GOOGLE_LINKED");
    await audit(ctx, user._id, "google.link", { email: hx.email });
  }
  await ctx.db.patch("ttUsers", user._id, {
    roles, googleSub: hx.sub, googleEmail: hx.email, lastLoginAt: nowIso(), pinFails: 0, pinLockedUntil: undefined,
  });
  const opened = await openSession(ctx, user, sessionHash);
  if (opened.totpRequired) return opened; // nothing else until the code is right
  if (hx.emailVerified && hx.email) await acceptInvites(ctx, user._id, user.phone, hx.email);
  const fresh = await ctx.db.get("ttUsers", user._id);
  if (!fresh) throw fail(500, "Account not found", "NOT_FOUND");
  return { user: userOut(fresh) };
}

// ---------------- Step 0: Google ----------------
export const createGooglePass = internalMutation({
  args: { tokenHash: v.string(), sub: v.string(), email: v.optional(v.string()), emailVerified: v.boolean(), name: v.optional(v.string()) },
  handler: async (ctx, a) => {
    await ctx.db.insert("ttGooglePasses", { ...a, expiresAt: inMs(30 * 60_000) });
    const own = ownerPhone();
    if (own && isOwnerPass(a)) { const o = await byPhone(ctx, own), ready = isOwner(o) && o?.googleSub === a.sub && !!o.pinHash; notSuspended(o); return { owner: true, linked: ready, phone: own, hasPin: ready, accountName: o?.name ?? null }; }
    const u = await ctx.db.query("ttUsers").withIndex("by_googleSub", (q) => q.eq("googleSub", a.sub)).first();
    notSuspended(u);
    return { owner: false, linked: !!u, phone: u?.phone ?? null, hasPin: settled(u, a), accountName: u?.name ?? null };
  },
});

/** The owner's first sign-in (and a new PIN later): the Google email is the proof. The account keeps only the admin role. */
export const ownerSetup = internalMutation({
  args: { hxHash: v.string(), pinHash: v.string(), sessionHash: v.string() },
  handler: async (ctx, a) => {
    const hx = await getPass(ctx, a.hxHash), now = nowIso();
    const own = ownerPhone();
    if (!own || !isOwnerPass(hx)) throw fail(403, "Only the owner's Google account can do this", "OWNER_ONLY");
    // the owner's Google account may have been used for a customer account before: that account keeps its number and PIN
    for (const x of await ctx.db.query("ttUsers").withIndex("by_googleSub", (q) => q.eq("googleSub", hx.sub)).take(20))
      if (x.phone !== own) { await ctx.db.patch("ttUsers", x._id, { googleSub: undefined, googleEmail: undefined, roles: x.roles.filter((r) => r !== "admin") }); for (const s of await ctx.db.query("ttSessions").withIndex("by_userId", (q) => q.eq("userId", x._id)).take(200)) await ctx.db.delete("ttSessions", s._id); await audit(ctx, x._id, "google.unlink", { by: "owner" }); }
    const old = await byPhone(ctx, own); notSuspended(old);
    if (isOwner(old) && old?.googleSub && old.googleSub !== hx.sub) throw badReq("The owner account is linked to another sign-in. Use the same way to sign in as the first time.", "LINKED_ELSEWHERE");
    const set = { roles: ["admin"], googleSub: hx.sub, googleEmail: hx.email, pinHash: a.pinHash, pinFails: 0, pinLockedUntil: undefined, phoneVerifiedAt: old?.phoneVerifiedAt ?? now, adminPerms: undefined };
    let id = old?._id;
    if (old) { await ctx.db.patch("ttUsers", old._id, set); for (const s of await ctx.db.query("ttSessions").withIndex("by_userId", (q) => q.eq("userId", old._id)).take(200)) await ctx.db.delete("ttSessions", s._id); }
    else id = await ctx.db.insert("ttUsers", { ...set, phone: own, name: (hx.name && capsName(hx.name)) || "JAMII OWNER", status: "active", promptsEnabled: false, consentAt: now, lang: "en", qrCode: newClientQrCode(), referralCode: randomCode(6), networkCode: "63902", maxPerTxn: 0, dailyLimit: 0 });
    const user = id ? await ctx.db.get("ttUsers", id) : null; if (!user) throw fail(500, "Account not found", "NOT_FOUND");
    await audit(ctx, user._id, "owner.setup");
    return finishLogin(ctx, user, hx, a.sessionHash);
  },
});

// ---------------- Step 1: what does this phone need? ----------------
export const start = internalQuery({
  args: { phone: v.string(), hxHash: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const hx = await getPass(ctx, a.hxHash); ownerOnly(await accountOf(ctx, a.phone, hx), hx);
    const u = await byPhone(ctx, await accountOf(ctx, a.phone, hx)); notSuspended(u); sameGoogle(u, hx);
    return { phone: a.phone, exists: !!u, hasPin: settled(u, hx), name: settled(u, hx) ? u?.name ?? null : null, locked: !!(u?.pinLockedUntil && u.pinLockedUntil > nowIso()) };
  },
});

// ---------------- Step 2: a code to the phone ----------------
export const issueCode = internalMutation({
  args: { phone: v.string(), purpose: v.string(), hxHash: v.optional(v.string()), codeHash: v.string(), proof: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const hx = await getPass(ctx, a.hxHash);
    const number = await accountOf(ctx, a.phone, hx), u = await byPhone(ctx, number), phone = realPhone(a.phone); // codes are counted for the real phone
    ownerOnly(number, hx); notSuspended(u); sameGoogle(u, hx);
    if (a.purpose === "pin_reset" && !u) throw badReq("No Jamii account with this number yet. Create one instead.", "NO_ACCOUNT");
    if (a.purpose === "signup" && settled(u, hx)) throw badReq('This number already has a Jamii account. Enter your PIN, or tap "Forgot PIN".', "HAS_ACCOUNT");
    if (a.proof === "screen" && u && proven(u)) throw badReq("WhatsApp is not connected yet, so this account cannot be opened with a code. Try again later.", "WHATSAPP_NOT_READY");
    // throttle: 1 per 30 seconds, 5 per hour (20 while testing)
    const most = noRealMoney() ? 20 : 5;
    const recent = await ctx.db.query("ttOtps").withIndex("by_phone_and_purpose", (q) => q.eq("phone", phone).eq("purpose", "login")).order("desc").take(20);
    const ago = (ms: number) => recent.filter((r) => r._creationTime > Date.now() - ms).length;
    if (ago(30_000) > 0) throw badReq("Please wait 30 seconds before requesting another code", "OTP_THROTTLED");
    if (ago(3600_000) >= most) throw badReq("Too many codes requested. Try again in an hour.", "OTP_THROTTLED");
    await ctx.db.insert("ttOtps", { phone, purpose: "login", codeHash: a.codeHash, proof: a.proof ?? "screen", expiresAt: inMs(OTP_MS), attempts: 0 });
    return null;
  },
});

export const verifyCode = internalMutation({
  args: { phone: v.string(), purpose: v.string(), hxHash: v.optional(v.string()), codeHash: v.string(), checkTokenHash: v.string() },
  handler: async (ctx, a) => {
    const hx = await getPass(ctx, a.hxHash);
    const phone = realPhone(a.phone), number = await accountOf(ctx, phone, hx); sameGoogle(await byPhone(ctx, number), hx);
    const row = await ctx.db.query("ttOtps").withIndex("by_phone_and_purpose", (q) => q.eq("phone", phone).eq("purpose", "login")).order("desc").first();
    if (!row || row.consumedAt) return { error: "No code found. Request a new one.", code: "OTP_INVALID" };
    if (row.expiresAt < nowIso()) return { error: "Code expired. Request a new one.", code: "OTP_EXPIRED" };
    if (row.attempts >= OTP_MAX_ATTEMPTS) return { error: "Too many wrong attempts. Request a new code.", code: "OTP_LOCKED" };
    if (row.codeHash !== a.codeHash) {
      // saved (not thrown) so the wrong try counts
      await ctx.db.patch("ttOtps", row._id, { attempts: row.attempts + 1 });
      return { error: "Wrong code", code: "OTP_INVALID" };
    }
    await ctx.db.patch("ttOtps", row._id, { consumedAt: nowIso() });
    const checkId = await ctx.db.insert("ttPhoneChecks", {
      phone, purpose: a.purpose, method: row.proof ?? "screen", tokenHash: a.checkTokenHash, expiresAt: inMs(30 * 60_000),
    });
    return { checkId, number: number === phone ? null : number }; // told only after the right code: this phone has another account
  },
});

// ---------------- Step 3: names + PIN (new account) or a new PIN (forgot PIN) ----------------
export const setup = internalMutation({
  args: {
    checkId: v.string(), checkTokenHash: v.string(), pinHash: v.string(), hxHash: v.optional(v.string()), sessionHash: v.string(),
    firstName: v.optional(v.string()), lastName: v.optional(v.string()), name: v.optional(v.string()),
    username: v.optional(v.string()), email: v.optional(v.string()),
    lang: v.optional(v.string()), ref: v.optional(v.string()), campaign: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    const hx = await getPass(ctx, a.hxHash);
    const checkId = ctx.db.normalizeId("ttPhoneChecks", a.checkId);
    const check = checkId ? await ctx.db.get("ttPhoneChecks", checkId) : null;
    if (!check || check.tokenHash !== a.checkTokenHash) throw badReq("Check not found", "VERIFY_NOT_FOUND");
    if (check.consumedAt) throw badReq("This check was already used. Start again.", "VERIFY_USED");
    if (check.expiresAt < nowIso()) throw badReq("This check expired. Start again.", "VERIFY_EXPIRED");
    if (check.method !== "whatsapp" && !noRealMoney()) throw badReq("This check was only a test. Start again.", "VERIFY_EXPIRED");
    const phone = await accountOf(ctx, check.phone, hx);
    if (isOwnerPhone(phone)) throw badReq("Use Continue with Google to open the owner account.", "OWNER_ONLY");
    const linked = await ctx.db.query("ttUsers").withIndex("by_googleSub", (q) => q.eq("googleSub", hx.sub)).first();
    if (linked && linked.phone !== phone) throw badReq("This sign-in is already linked to another phone number.", "GOOGLE_LINKED");

    let user = await byPhone(ctx, phone);
    sameGoogle(user, hx);
    await guardUnclaimedBusiness(ctx, user, hx, check.method);
    const now = nowIso();
    const proof = { phoneProof: check.method };
    const closeOthers = async (userId: Id<"ttUsers">) => { for (const s of await ctx.db.query("ttSessions").withIndex("by_userId", (q) => q.eq("userId", userId)).take(200)) await ctx.db.delete("ttSessions", s._id); };

    if (check.purpose === "pin_reset") {
      if (!user) throw badReq("No account", "NO_ACCOUNT");
      await ctx.db.patch("ttPhoneChecks", check._id, { consumedAt: now });
      await ctx.db.patch("ttUsers", user._id, { pinHash: a.pinHash, pinFails: 0, pinLockedUntil: undefined, phoneVerifiedAt: user.phoneVerifiedAt ?? now, ...proof });
      await closeOthers(user._id); // whoever was signed in with the old PIN is out
      await audit(ctx, user._id, "pin.reset");
      return finishLogin(ctx, user, hx, a.sessionHash);
    }

    // a typed name has no tick until an admin has checked the person's ID
    const typedName = (a.firstName && a.lastName ? capsName(a.firstName, a.lastName) : a.name ? capsName(a.name) : null) ?? user?.name ?? null;
    if (!typedName) throw badReq("Please type your first and last name", "NAME_REQUIRED");
    const named = { verifiedName: undefined, verifiedAt: undefined, nameStatus: "typed" };
    const username = a.username?.trim() || undefined;
    if (username) {
      const taken = await ctx.db.query("ttUsers").withIndex("by_usernameLower", (q) => q.eq("usernameLower", username.toLowerCase())).first();
      if (taken && taken.phone !== phone) throw badReq("That username is taken. Try another.", "USERNAME_TAKEN");
    }
    const email = a.email?.trim().toLowerCase() || undefined;
    if (email) {
      const taken = await ctx.db.query("ttUsers").withIndex("by_email", (q) => q.eq("email", email)).first();
      if (taken && taken.phone !== phone) throw badReq("That email is already used by another Jamii account.", "EMAIL_TAKEN");
    }
    await ctx.db.patch("ttPhoneChecks", check._id, { consumedAt: now });

    if (!user) {
      const id = await ctx.db.insert("ttUsers", {
        phone, name: username || typedName, roles: ["client"], status: "active", email, username, usernameLower: username?.toLowerCase(),
        pinHash: a.pinHash, pinFails: 0, phoneVerifiedAt: now, ...proof, ...named, promptsEnabled: true, consentAt: now, lang: a.lang === "sw" ? "sw" : "en",
        qrCode: newClientQrCode(), referralCode: randomCode(6), networkCode: networkOf(phone), maxPerTxn: 5000, dailyLimit: 20000,
      });
      if (a.ref && phone === realPhone(phone)) { // no reward for a second account on the same phone
        const referrer = await ctx.db.query("ttUsers").withIndex("by_referralCode", (q) => q.eq("referralCode", a.ref!.toUpperCase())).first();
        if (referrer && referrer._id !== id) {
          await ctx.db.patch("ttUsers", id, { referredBy: referrer._id });
          await ctx.db.insert("ttReferrals", { referrerId: referrer._id, refereeId: id, reward: REFERRAL_REWARD });
        }
      }
      if (a.campaign) await ctx.db.patch("ttUsers", id, { campaignCode: a.campaign.toUpperCase() });
      await claim(ctx, realPhone(phone), id);
      await audit(ctx, id, "register", { channel: "app" });
      user = await ctx.db.get("ttUsers", id);
    } else {
      // account made earlier (by an agent or an admin), or only tested until now: confirm it
      await closeOthers(user._id);
      await ctx.db.patch("ttUsers", user._id, {
        pinHash: a.pinHash, username: username ?? user.username, usernameLower: (username ?? user.username)?.toLowerCase(),
        name: username ?? typedName, email: user.email ?? email, phoneVerifiedAt: now, ...proof, pinFails: 0, pinLockedUntil: undefined,
        ...(user.verifiedAt ? {} : named), promptsEnabled: user.promptsEnabled ?? true, consentAt: user.consentAt ?? now,
        roles: user.roles.includes("client") ? user.roles : [...user.roles, "client"],
      });
      await audit(ctx, user._id, "account.confirm");
      user = await ctx.db.get("ttUsers", user._id);
    }
    if (!user) throw fail(500, "Account not found", "NOT_FOUND");
    return finishLogin(ctx, user, hx, a.sessionHash);
  },
});

// ---------------- Everyday sign-in: Google and PIN ----------------
export const pinLoginLookup = internalQuery({
  args: { phone: v.string(), hxHash: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const hx = await getPass(ctx, a.hxHash);
    const number = await accountOf(ctx, a.phone, hx), u = await byPhone(ctx, number);
    ownerOnly(number, hx);
    if (!u || !u.pinHash) throw badReq("Wrong phone number or PIN", "BAD_PIN");
    notSuspended(u);
    sameGoogle(u, hx);
    if (!settled(u, hx)) throw badReq("Confirm your number with a WhatsApp code first.", "PHONE_RECHECK");
    if (u.pinLockedUntil && u.pinLockedUntil > nowIso()) throw badReq('Too many wrong PINs. Tap "Forgot PIN" to reset it.', "PIN_LOCKED");
    return { userId: u._id, pinHash: u.pinHash };
  },
});

export const pinLoginResult = internalMutation({
  args: { userId: v.id("ttUsers"), ok: v.boolean(), hxHash: v.optional(v.string()), sessionHash: v.string() },
  handler: async (ctx, a) => {
    const hx = await getPass(ctx, a.hxHash);
    const u = await ctx.db.get("ttUsers", a.userId);
    if (!u) throw badReq("Wrong phone number or PIN", "BAD_PIN");
    sameGoogle(u, hx);
    if (!a.ok) {
      const fails = u.pinFails + 1;
      await ctx.db.patch("ttUsers", u._id, { pinFails: fails, pinLockedUntil: fails >= 5 ? inMs(30 * 60_000) : undefined });
      await audit(ctx, u._id, fails >= 5 ? "auth.pin_locked" : "auth.pin_failed", { tries: fails }); // Settings → Account activity
      if (fails >= 5) return { error: 'Too many wrong PINs. Tap "Forgot PIN" to reset it.', code: "PIN_LOCKED" };
      return { error: `Wrong PIN. ${5 - fails} tries left.`, code: "BAD_PIN" };
    }
    return finishLogin(ctx, u, hx, a.sessionHash);
  },
});

// ---------------- Lost phone: a one-time recovery code and a new PIN (Batch 5) ----------------
/**
 * The person proves who they are with one of their recovery codes (stored only as hashes), sets a new PIN and is signed in.
 * The code is used up; wrong codes count like wrong PINs (5 = locked for 30 minutes). Google is still
 * needed first, and two-step login still asks for its code: recovery never skips the other checks.
 */
export const recoveryLogin = internalMutation({
  args: { phone: v.string(), hxHash: v.optional(v.string()), codeHash: v.string(), pinHash: v.string(), sessionHash: v.string(), signOutOthers: v.boolean() },
  handler: async (ctx, a) => {
    const hx = await getPass(ctx, a.hxHash), u = await byPhone(ctx, await accountOf(ctx, a.phone, hx)), wrong = { error: "Wrong phone number or recovery code", code: "BAD_RECOVERY" };
    if (!u) return wrong;
    notSuspended(u);
    if (u.pinLockedUntil && u.pinLockedUntil > nowIso()) return { error: "Too many wrong tries. Wait 30 minutes, then try again.", code: "PIN_LOCKED" };
    ownerOnly(u.phone, hx); sameGoogle(u, hx);
    if (unproven(u)) return { error: "Confirm your number with a WhatsApp code first.", code: "PHONE_RECHECK" }; // same rule as PIN sign-in
    const row = await ctx.db.query("ttRecoveryCodes").withIndex("by_codeHash", (q) => q.eq("codeHash", a.codeHash)).first();
    if (!row || row.userId !== u._id || row.usedAt !== undefined) {
      const fails = u.pinFails + 1;
      await ctx.db.patch("ttUsers", u._id, { pinFails: fails, pinLockedUntil: fails >= 5 ? inMs(30 * 60_000) : undefined });
      await audit(ctx, u._id, "auth.recovery_failed", { tries: fails, used: !!row?.usedAt && row.userId === u._id });
      if (row?.usedAt !== undefined && row.userId === u._id) await ctx.db.insert("ttNotices", { userId: u._id, title: "Someone tried a used recovery code", body: "A recovery code that was already used was typed for your account. If this was not you, change your PIN and make new recovery codes.", link: "/settings#recovery" });
      return fails >= 5 ? { error: "Too many wrong tries. Wait 30 minutes, then try again.", code: "PIN_LOCKED" } : wrong;
    }
    await ctx.db.patch("ttRecoveryCodes", row._id, { usedAt: Date.now() });
    await ctx.db.patch("ttUsers", u._id, { pinHash: a.pinHash });
    let ended = 0;
    if (a.signOutOthers) for (const s of await ctx.db.query("ttSessions").withIndex("by_userId", (q) => q.eq("userId", u._id)).take(200)) { await ctx.db.delete("ttSessions", s._id); ended++; }
    const left = (await ctx.db.query("ttRecoveryCodes").withIndex("by_userId", (q) => q.eq("userId", u._id)).take(50)).filter((x) => x.usedAt === undefined && x._id !== row._id).length;
    await audit(ctx, u._id, "auth.recovery_used", { left, ended });
    await ctx.db.insert("ttNotices", { userId: u._id, title: "A recovery code was used", body: `Your PIN was reset with a recovery code. ${left} code${left === 1 ? "" : "s"} left.${ended ? " Every other device was signed out." : " Check Settings → Devices and sign out any phone you no longer have."}`, link: "/settings#devices" });
    return { ...(await finishLogin(ctx, u, hx, a.sessionHash)), codesLeft: left, signedOut: ended };
  },
});

// ---------------- Signed in ----------------
export const sessionUser = internalQuery({
  args: { tokenHash: v.string() },
  handler: async (ctx, a) => {
    const s = await ctx.db.query("ttSessions").withIndex("by_tokenHash", (q) => q.eq("tokenHash", a.tokenHash)).unique();
    if (!s || s.pre || s.expiresAt < nowIso()) return null;
    const u = await ctx.db.get("ttUsers", s.userId);
    if (!u || unproven(u)) return null; // a sign-in from the testing days ends when real money starts
    return { id: u._id, status: u.status, locked: !!s.lockedAt, sessionId: s._id, lastSeenAt: s.lastSeenAt ?? null, deviceId: s.deviceId ?? null, app: s.app ?? null };
  },
});

// ---------------- the 5-minute lock ----------------
/** The phone was left alone: this session opens nothing until the PIN is typed. Other devices are not touched. */
export const lock = internalMutation({
  args: { tokenHash: v.string() },
  handler: async (ctx, a) => {
    const s = await ctx.db.query("ttSessions").withIndex("by_tokenHash", (q) => q.eq("tokenHash", a.tokenHash)).unique();
    if (s && !s.lockedAt) await ctx.db.patch("ttSessions", s._id, { lockedAt: nowIso() });
    return { ok: true };
  },
});
export const unlockLookup = internalQuery({
  args: { tokenHash: v.string() },
  handler: async (ctx, a) => {
    const s = await ctx.db.query("ttSessions").withIndex("by_tokenHash", (q) => q.eq("tokenHash", a.tokenHash)).unique(), u = s && !s.pre && s.expiresAt > nowIso() ? await ctx.db.get("ttUsers", s.userId) : null;
    if (!u?.pinHash) throw fail(401, "Session expired, please log in again", "UNAUTHENTICATED");
    notSuspended(u);
    if (u.pinLockedUntil && u.pinLockedUntil > nowIso()) throw badReq("Too many wrong PINs. Wait 30 minutes, or sign out and tap Forgot PIN.", "PIN_LOCKED");
    return { pinHash: u.pinHash };
  },
});
export const unlockResult = internalMutation({
  args: { tokenHash: v.string(), ok: v.boolean() },
  handler: async (ctx, a): Promise<{ ok: true } | { error: string; code: string }> => {
    const s = await ctx.db.query("ttSessions").withIndex("by_tokenHash", (q) => q.eq("tokenHash", a.tokenHash)).unique(), u = s ? await ctx.db.get("ttUsers", s.userId) : null;
    if (!s || !u) return { error: "Please log in again", code: "UNAUTHENTICATED" };
    if (!a.ok) {
      const fails = u.pinFails + 1;
      await ctx.db.patch("ttUsers", u._id, { pinFails: fails, pinLockedUntil: fails >= 5 ? inMs(30 * 60_000) : undefined });
      await audit(ctx, u._id, fails >= 5 ? "auth.pin_locked" : "auth.pin_failed", { tries: fails }); // Settings → Account activity
      return fails >= 5 ? { error: "Too many wrong PINs. Wait 30 minutes, or sign out and tap Forgot PIN.", code: "PIN_LOCKED" } : { error: `Wrong PIN. ${5 - fails} tries left.`, code: "BAD_PIN" };
    }
    await ctx.db.patch("ttUsers", u._id, { pinFails: 0, pinLockedUntil: undefined });
    await ctx.db.patch("ttSessions", s._id, { lockedAt: undefined });
    return { ok: true };
  },
});

export const me = internalQuery({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a) => {
    const u = await ctx.db.get("ttUsers", a.userId);
    if (!u) throw fail(401, "Account not found", "UNAUTHENTICATED");
    const unread = (await ctx.db.query("ttNotices").withIndex("by_userId_and_readAt", (q) => q.eq("userId", u._id).eq("readAt", undefined)).take(100)).length;
    const members = await ctx.db.query("ttMerchantMembers").withIndex("by_userId", (q) => q.eq("userId", u._id)).take(50);
    const merchants = [];
    for (const mm of members) {
      const m = await ctx.db.get("ttMerchants", mm.merchantId);
      if (!m || m.status === "closed") continue;
      merchants.push({
        id: m._id, business_name: m.name, status: m.status, org_type: m.kind === "county" ? "county" : "business", kind: m.kind, slug: m.slug ?? null,
        branding: jsonOr<Record<string, unknown>>(m.branding, {}), verified: m.verified, kyc_status: m.kycStatus, role: mm.role,
        staff_role: mm.staffRole ?? null, staff_role_label: mm.staffRole ?? null, member_status: mm.status, biz_category: m.bizCategory ?? null,
        staff_mode: mm.role !== "owner" && !!mm.staffRole && !["owner", "admin"].includes(mm.staffRole),
      });
    }
    const agent = await ctx.db.query("ttAdminAgents").withIndex("by_userId", (q) => q.eq("userId", u._id)).first();
    return {
      user: {
        id: u._id, phone: u.phone, name: u.name, roles: u.roles, status: u.status, email: u.email ?? null, username: u.username ?? null,
        verified_name: u.verifiedName ?? null, verified_at: u.verifiedAt ?? null,
        verified: !!u.verifiedAt, verifiedName: u.verifiedName ?? null, accountType: u.accountType ?? null,
        hasPin: !!u.pinHash, emailVerified: !!u.emailVerifiedAt, unread, owner: isOwner(u), wallet_open: u.waasStatus === "active",
      },
      merchants,
      agent: agent ? { status: agent.status, territory: agent.territory ?? null } : null,
    };
  },
});

export const profile = internalQuery({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a) => {
    const u = await ctx.db.get("ttUsers", a.userId);
    if (!u) throw fail(401, "Account not found", "UNAUTHENTICATED");
    return { user: userOut(u), googleSecondStep: [] };
  },
});

export const setName = internalMutation({
  args: { userId: v.id("ttUsers"), name: v.string() },
  handler: async (ctx, a) => {
    const u = await ctx.db.get("ttUsers", a.userId);
    if (!u) throw fail(401, "Account not found", "UNAUTHENTICATED");
    // a verified (blue tick) name cannot be edited
    if (!u.verifiedAt) await ctx.db.patch("ttUsers", u._id, { name: a.name });
    const fresh = await ctx.db.get("ttUsers", u._id);
    return { user: fresh ? { id: fresh._id, phone: fresh.phone, name: fresh.name, roles: fresh.roles } : null };
  },
});

export const updateProfile = internalMutation({
  args: { userId: v.id("ttUsers"), username: v.optional(v.string()), email: v.optional(v.string()), accountType: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const u = await ctx.db.get("ttUsers", a.userId);
    if (!u) throw fail(401, "Account not found", "UNAUTHENTICATED");
    if (a.username) {
      const taken = await ctx.db.query("ttUsers").withIndex("by_usernameLower", (q) => q.eq("usernameLower", a.username!.toLowerCase())).first();
      if (taken && taken._id !== u._id) throw badReq("That username is taken. Try another.", "USERNAME_TAKEN");
    }
    const email = a.email === undefined ? u.email : a.email ? a.email.toLowerCase() : undefined;
    if (email && email !== u.email) {
      const taken = await ctx.db.query("ttUsers").withIndex("by_email", (q) => q.eq("email", email)).first();
      if (taken && taken._id !== u._id) throw badReq("That email is already used by another Jamii account.", "EMAIL_TAKEN");
    }
    const username = a.username === undefined ? u.username : a.username || undefined;
    await ctx.db.patch("ttUsers", u._id, {
      username, usernameLower: username?.toLowerCase(), name: username ?? u.verifiedName ?? u.name, email,
      emailVerifiedAt: email !== u.email ? undefined : u.emailVerifiedAt, accountType: a.accountType ?? u.accountType,
    });
    const fresh = await ctx.db.get("ttUsers", u._id);
    if (!fresh) throw fail(401, "Account not found", "UNAUTHENTICATED");
    return { user: userOut(fresh) };
  },
});

export const pinHashFor = internalQuery({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a) => (await ctx.db.get("ttUsers", a.userId))?.pinHash ?? null,
});

export const setPin = internalMutation({
  args: { userId: v.id("ttUsers"), pinHash: v.string() },
  handler: async (ctx, a) => {
    await ctx.db.patch("ttUsers", a.userId, { pinHash: a.pinHash });
    await audit(ctx, a.userId, "pin.change");
    return { ok: true };
  },
});

export const notices = internalQuery({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a) => {
    const rows = await ctx.db.query("ttNotices").withIndex("by_userId", (q) => q.eq("userId", a.userId)).order("desc").take(30);
    return {
      items: rows.map((n) => ({ id: n._id, title: n.title, body: n.body ?? null, link: n.link ?? null, read_at: n.readAt ?? null, created_at: new Date(n._creationTime).toISOString() })),
    };
  },
});

export const readNotices = internalMutation({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a) => {
    const rows = await ctx.db.query("ttNotices").withIndex("by_userId_and_readAt", (q) => q.eq("userId", a.userId).eq("readAt", undefined)).take(100);
    const now = nowIso();
    for (const n of rows) await ctx.db.patch("ttNotices", n._id, { readAt: now });
    return { ok: true };
  },
});

// ---------------- devices and sessions (Settings → Devices) ----------------
const SEEN_EVERY_MS = 10 * 60_000;
const clip = (x: string | undefined, n: number) => (x ? x.slice(0, n) : undefined);

/**
 * Called from requireUser at most every 10 minutes per session: when and where it was last used.
 * The first time a session says which device it is, the person gets a notice if they already use Jamii somewhere else.
 */
export const touchSession = internalMutation({
  args: { sessionId: v.id("ttSessions"), deviceId: v.optional(v.string()), device: v.optional(v.string()), app: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const s = await ctx.db.get("ttSessions", a.sessionId);
    if (!s) return null;
    const first = !s.deviceId && !!a.deviceId;
    await ctx.db.patch("ttSessions", s._id, {
      lastSeenAt: nowIso(),
      ...(a.deviceId ? { deviceId: clip(a.deviceId, 64) } : {}),
      ...(a.device ? { device: clip(a.device, 60) } : {}),
      ...(a.app ? { app: clip(a.app, 60) } : {}),
    });
    if (first) {
      const others = (await ctx.db.query("ttSessions").withIndex("by_userId", (q) => q.eq("userId", s.userId)).take(50))
        .filter((x) => x._id !== s._id && !x.pre && x.expiresAt > nowIso() && x.deviceId && x.deviceId !== a.deviceId);
      if (others.length) {
        await ctx.db.insert("ttNotices", { userId: s.userId, title: "New sign-in to your Jamii account", body: `${clip(a.device, 60) ?? "A new device"} signed in. Not you? Open Settings → Devices and sign it out, then change your PIN.`, link: "/settings#devices" });
        await ctx.db.insert("ttAudit", { userId: s.userId, action: "auth.new_device", entity: "session", entityId: s._id, meta: JSON.stringify({ device: clip(a.device, 60) ?? null }) });
      }
    }
    return null;
  },
});
export const seenEvery = SEEN_EVERY_MS;

export const listSessions = internalQuery({
  args: { userId: v.id("ttUsers"), current: v.id("ttSessions") },
  handler: async (ctx, a) => {
    const rows = (await ctx.db.query("ttSessions").withIndex("by_userId", (q) => q.eq("userId", a.userId)).take(100)).filter((s) => !s.pre && s.expiresAt > nowIso());
    const items = rows.map((s) => ({
      id: s._id, device: s.device ?? "Unknown device", app: s.app ?? null, signed_in_at: new Date(s._creationTime).toISOString(),
      last_seen_at: s.lastSeenAt ?? new Date(s._creationTime).toISOString(), current: s._id === a.current, locked: !!s.lockedAt,
    }));
    return { items: items.sort((x, y) => Number(y.current) - Number(x.current) || y.last_seen_at.localeCompare(x.last_seen_at)) };
  },
});

/** Sign out one device (must be this person's own session). */
export const endSession = internalMutation({
  args: { userId: v.id("ttUsers"), id: v.string(), current: v.id("ttSessions") },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttSessions", a.id), s = id ? await ctx.db.get("ttSessions", id) : null;
    if (!s || s.userId !== a.userId) throw fail(404, "That device is not signed in any more", "NOT_FOUND");
    await ctx.db.delete("ttSessions", s._id);
    await ctx.db.insert("ttAudit", { userId: a.userId, action: s._id === a.current ? "auth.logout" : "auth.device_signed_out", entity: "session", entityId: s._id, meta: JSON.stringify({ device: s.device ?? null }) });
    return { ok: true, current: s._id === a.current };
  },
});

/** Sign out every other device; this one stays signed in. */
export const endOtherSessions = internalMutation({
  args: { userId: v.id("ttUsers"), current: v.id("ttSessions") },
  handler: async (ctx, a) => {
    let n = 0;
    for (const s of await ctx.db.query("ttSessions").withIndex("by_userId", (q) => q.eq("userId", a.userId)).take(200)) if (s._id !== a.current) { await ctx.db.delete("ttSessions", s._id); n++; }
    await ctx.db.insert("ttAudit", { userId: a.userId, action: "auth.signed_out_others", entity: "user", entityId: a.userId, meta: JSON.stringify({ n }) });
    return { ok: true, signed_out: n };
  },
});

/** Log out: the session stops working on the server too (not only forgotten by the phone). */
export const endSessionByToken = internalMutation({
  args: { tokenHash: v.string() },
  handler: async (ctx, a) => {
    const s = await ctx.db.query("ttSessions").withIndex("by_tokenHash", (q) => q.eq("tokenHash", a.tokenHash)).unique();
    if (s) { await ctx.db.delete("ttSessions", s._id); await ctx.db.insert("ttAudit", { userId: s.userId, action: "auth.logout", entity: "session", entityId: s._id }); }
    return { ok: true };
  },
});

// ---------------- one save per Idempotency-Key (router.ts) ----------------
const IDEM_MS = 24 * 3600_000;
/** "new": go ahead (now marked busy); "busy": the same request is still running; "done": here is the first answer. */
export const idemStart = internalMutation({
  args: { keyHash: v.string() },
  handler: async (ctx, a): Promise<{ state: "new" | "busy" } | { state: "done"; status: number; body: string }> => {
    const x = await ctx.db.query("ttIdem").withIndex("by_keyHash", (q) => q.eq("keyHash", a.keyHash)).unique();
    if (x && x.at > Date.now() - IDEM_MS) {
      if (x.state === "done") return { state: "done", status: x.status ?? 200, body: x.body ?? "null" };
      if (x.at > Date.now() - 5 * 60_000) return { state: "busy" };
    }
    if (x) await ctx.db.patch("ttIdem", x._id, { state: "busy", status: undefined, body: undefined, at: Date.now() });
    else await ctx.db.insert("ttIdem", { keyHash: a.keyHash, state: "busy", at: Date.now() });
    return { state: "new" };
  },
});
export const idemFinish = internalMutation({
  args: { keyHash: v.string(), status: v.optional(v.number()), body: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const x = await ctx.db.query("ttIdem").withIndex("by_keyHash", (q) => q.eq("keyHash", a.keyHash)).unique();
    if (!x) return null;
    // a failed request is forgotten, so trying again really tries again
    if (a.status === undefined || a.body === undefined) await ctx.db.delete("ttIdem", x._id);
    else await ctx.db.patch("ttIdem", x._id, { state: "done", status: a.status, body: a.body, at: Date.now() });
    return null;
  },
});
/** Hourly: forget answers older than a day. */
export const idemSweep = internalMutation({
  args: {},
  handler: async (ctx) => {
    for (const x of await ctx.db.query("ttIdem").order("asc").take(500)) { if (x.at > Date.now() - IDEM_MS) continue; await ctx.db.delete("ttIdem", x._id); }
    return null;
  },
});