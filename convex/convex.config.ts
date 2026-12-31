import { defineApp } from "convex/server";
import { v } from "convex/values";

const app = defineApp({
  env: {
    // Everything is optional, so the server starts with no keys at all (test mode: no real money, codes on the screen).
    // The full list with explanations: .env.example and docs/SECRETS.md
    APP_URL: v.optional(v.string()), // the web address of the app, used in links and QR codes
    CORS_ORIGINS: v.optional(v.string()), // web addresses that may call the server, comma separated (empty = any)
    // Google sign-in
    AUTH_GOOGLE_ID: v.optional(v.string()), // OAuth client id (…apps.googleusercontent.com)
    // who runs Jamii
    OWNER_EMAIL: v.optional(v.string()), // the owner's Google email; works only together with OWNER_PHONE
    OWNER_PHONE: v.optional(v.string()),
    OWNER_EMAILS: v.optional(v.string()), // Google emails that are Jamii admins, comma separated
    ADMIN_PHONES: v.optional(v.string()), // phones that get the admin role, after a WhatsApp code
    // Chat Mail: name@jiichat.com. One mailbox at the mail host (HostAfrica) that receives everything for the domain.
    MAIL_DOMAIN: v.optional(v.string()), // jiichat.com unless you say otherwise
    MAIL_HOST: v.optional(v.string()), // mail.jiichat.com
    MAIL_USER: v.optional(v.string()), // the full address of that one mailbox
    MAIL_PASSWORD: v.optional(v.string()),
    MAIL_SMTP_PORT: v.optional(v.string()), // 465 (default) or 587
    MAIL_IMAP_PORT: v.optional(v.string()), // 993 (default)
    MAIL_HOUR_LIMIT: v.optional(v.string()), // how many the host lets out in an hour; the rest waits (default 200)
    // Reawap (WhatsApp): codes only
    REAWAP_API_KEY: v.optional(v.string()),
    REAWAP_WEBHOOK_SECRET: v.optional(v.string()),
    REAWAP_NUMBER_ID: v.optional(v.string()), // only when the key has more than one number
    // Olefi: the company's one collection account. Until the first four are saved no real money moves.
    OLEFI_URL: v.optional(v.string()),
    OLEFI_CLIENT_ID: v.optional(v.string()),
    OLEFI_AUTH_KEY: v.optional(v.string()),
    OLEFI_ACCOUNT_CODE: v.optional(v.string()), // the account's prefix: C2B, B2C and B2B are added to it
    OLEFI_ACCOUNT_C2B: v.optional(v.string()), // or the exact codes
    OLEFI_ACCOUNT_B2C: v.optional(v.string()),
    OLEFI_ACCOUNT_B2B: v.optional(v.string()),
    OLEFI_SANDBOX: v.optional(v.string()), // "true" while the keys are for Olefi's sandbox
    OLEFI_PAYOUTS: v.optional(v.string()), // "on" when Olefi allows the account to send money out
    UTILITY_PAYBILLS: v.optional(v.string()), // KPLC_PREPAID=…,DSTV=… : the companies' own paybill numbers
    PILOT_NAME: v.optional(v.string()), // title and goals on the pilot dashboard
    PILOT_TARGET_EARNERS: v.optional(v.string()),
    PILOT_TARGET_TX_PER_DAY: v.optional(v.string()),
    JAMII_MERCHANT_ID: v.optional(v.string()), // Jamii's own business: agent and referral rewards are paid from its wallet
    CF_STREAM_ACCOUNT_ID: v.optional(v.string()), // Cloudflare Stream: going live works when these three are set
    CF_STREAM_API_TOKEN: v.optional(v.string()),
    CF_STREAM_CUSTOMER_CODE: v.optional(v.string()), // the "customer-xxxx" part of your Stream player address
    BRAVE_SEARCH_KEY: v.optional(v.string()), // web results in search (or the two Google keys); empty = a Google link
    GOOGLE_CSE_KEY: v.optional(v.string()),
    GOOGLE_CSE_CX: v.optional(v.string()),
    // Push notifications to phones and computers (all Jamii apps). Make the pair with: npx web-push generate-vapid-keys
    VAPID_PUBLIC_KEY: v.optional(v.string()),
    VAPID_PRIVATE_KEY: v.optional(v.string()),
    VAPID_SUBJECT: v.optional(v.string()), // mailto:support@your-domain or https://your-domain
    // Ji Chat calls: a TURN server makes calls connect on strict networks. Either Cloudflare TURN (key id + API token)…
    CF_TURN_KEY_ID: v.optional(v.string()),
    CF_TURN_API_TOKEN: v.optional(v.string()),
    // …or any TURN server (comma-separated turn:/turns: addresses, user and password)
    TURN_URLS: v.optional(v.string()),
    TURN_USERNAME: v.optional(v.string()),
    TURN_CREDENTIAL: v.optional(v.string()),
    // Quick AI (NVIDIA build.nvidia.com). Only NVIDIA_API_KEY is needed; the rest have good defaults.
    NVIDIA_API_KEY: v.optional(v.string()), // nvapi-…
    NVIDIA_BASE_URL: v.optional(v.string()), // https://integrate.api.nvidia.com/v1
    NVIDIA_MODEL: v.optional(v.string()), // nvidia/nemotron-3-ultra-550b-a55b
    AI_ENABLED: v.optional(v.string()), // "false" switches Quick AI off
    NVIDIA_GENAI_URL: v.optional(v.string()), // https://ai.api.nvidia.com/v1 (pictures and video)
    NVIDIA_IMAGE_MODEL: v.optional(v.string()), // black-forest-labs/flux.2-klein-4b
    NVIDIA_VIDEO_MODEL: v.optional(v.string()), // nvidia/cosmos3-nano
    NVIDIA_VISION_MODEL: v.optional(v.string()), // nvidia/nemotron-nano-12b-v2-vl
    // Claude (Anthropic) as Quick AI's backup when NVIDIA fails — or first with AI_PREFER=claude. Server only.
    ANTHROPIC_API_KEY: v.optional(v.string()), // sk-ant-…
    ANTHROPIC_MODEL: v.optional(v.string()), // claude-sonnet-5-5 (default) · claude-haiku-5-5 · claude-opus-5-5
    AI_PREFER: v.optional(v.string()), // "claude" to ask Claude first; anything else: NVIDIA first
  },
});

export default app;