# Keys

`.env.example` has every key, empty. Keys are saved in **Convex**, never in this repository (it is public).

Copy `.env.example` to `.env.convex`, fill in what you have, then:

```bash
pnpm save-keys --prod
```

Empty lines are skipped. You can also type them in Convex: Settings → Environment Variables.

## Not in Convex

| Name | Where to save it | What |
|---|---|---|
| `CONVEX_DEPLOY_KEY` | GitHub → Settings → Secrets and variables → Actions | Production deploy key from Convex → Settings |
| `CONVEX_SITE_URL` | Google Cloud Run → Variables | `https://<deployment>.convex.site` (public, not a secret) |

## 1. Needed first

| Key | What |
|---|---|
| `APP_URL` | The web address of the app, `https://…` |
| `CORS_ORIGINS` | The same address. Several: separate with commas |
| `AUTH_GOOGLE_ID` | Google Cloud → APIs & Services → Credentials → OAuth client ID (Web). Ends in `.apps.googleusercontent.com`. No Google secret is needed |
| `OWNER_EMAIL`, `OWNER_PHONE` | The owner's Google email and phone. Both are needed. Use an email with 2-step verification: it opens the owner account |
| `OWNER_EMAILS`, `ADMIN_PHONES` | More admins (optional) |

## 2. Reawap (WhatsApp)

| Key | What |
|---|---|
| `REAWAP_API_KEY` | From Reawap. Until it is saved, codes show on the screen, so save it **before** real people join |
| `REAWAP_WEBHOOK_SECRET` | The webhook's secret. Webhook address: `https://<deployment>.convex.site/reawap/webhook` |
| `REAWAP_NUMBER_ID` | Only if your key has more than one number |

## 3. Olefi

Until the first four are saved, all money is test money.

| Key | What |
|---|---|
| `OLEFI_URL`, `OLEFI_CLIENT_ID`, `OLEFI_AUTH_KEY` | From Olefi |
| `OLEFI_ACCOUNT_CODE` | Your collection account's code. `C2B`, `B2C` and `B2B` are added to it. If Olefi gave you other codes, fill in `OLEFI_ACCOUNT_C2B`, `_B2C`, `_B2B` |
| `OLEFI_SANDBOX` | `true` while the keys are for the sandbox |
| `OLEFI_PAYOUTS` | `on` when Olefi has allowed money to go out |
| `UTILITY_PAYBILLS` | `KPLC_PREPAID=…,DSTV=…`: the companies' own paybill numbers |
| `JAMII_MERCHANT_ID` | Jamii's own business: agent and referral rewards are paid from its wallet |

Olefi sends its answers to `https://<deployment>.convex.site/olefi/callback`.

## 4 to 7. Optional

| Keys | What works with them |
|---|---|
| `VAPID_*` | Notifications on phones. Make the pair with `npx web-push generate-vapid-keys`; the subject is `mailto:…` |
| `NVIDIA_API_KEY` or `ANTHROPIC_API_KEY` | Quick AI. The other AI keys have good defaults |
| `MAIL_HOST`, `MAIL_USER`, `MAIL_PASSWORD` | Chat Mail to and from other email addresses. Steps in [CHATMAIL.md](CHATMAIL.md) |
| `CF_STREAM_*` | Going live (Cloudflare Stream) |
| `CF_TURN_*` or `TURN_*` | Calls on strict networks |
| `BRAVE_SEARCH_KEY` or `GOOGLE_CSE_*` | Web results in search |
| `PILOT_*` | Title and goals on the pilot dashboard |
