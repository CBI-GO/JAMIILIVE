# Jamii Live

One app: pay, shop, chat, watch, travel, events, businesses and schools.

| Part | Where it runs |
|---|---|
| Website | Google Cloud Run (`Dockerfile`, `server.mjs`) |
| Server and database | Convex (`convex/`) |
| Sign-in | Google, then a WhatsApp code to the phone (Reawap), then a PIN |
| Money | Jamii Wallet: Jamii's own ledger in Convex, over one Olefi collection account |

Names: **Jamii Wallet** (the money), **Jamii Pay / JiPay** (paying), **JamiiTap / JiTap** (sending money).

- [docs/PLAN.md](docs/PLAN.md): what changed, how it works, screenshots
- [docs/DEPLOY.md](docs/DEPLOY.md): put it live, step by step, and move the old data
- [docs/SECRETS.md](docs/SECRETS.md): every key and where to get it

## Work on it

```bash
pnpm install
```
```bash
npx convex dev
```
```bash
pnpm dev
```

Checks: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build`.

With no keys at all the app runs in test mode: no real money moves and codes show on the screen.
