# Put Jamii Live online

## 1. Convex (server and database)

1. dashboard.convex.dev → **Create project** → name it `jamii-live`. Choose the Europe region if it is offered.
2. Open its **Production** deployment → Settings → **Generate production deploy key**.
3. GitHub → this repository → Settings → Secrets and variables → Actions → **New repository secret**: name `CONVEX_DEPLOY_KEY`, value the key.
4. GitHub → Actions → **Convex backend** → **Run workflow**. This creates all tables and puts the server live. After that it runs on every change to `main`.
5. Convex → Settings → URL: copy the **HTTP Actions URL** (`https://….convex.site`).

## 2. Google Cloud Run (website)

1. Cloud Run → **Create service** → **Continuously deploy from a repository** → choose this repository, branch `^main$`, build type **Dockerfile**.
2. Region: near Kenya, such as `europe-west1`. Allow **public access**. Port 8080.
3. Variables: `CONVEX_SITE_URL` = the address from step 1.5.
4. After the first build, connect your own domain (Cloud Run → Domain mappings, or a load balancer).

## 3. Google sign-in

1. Google Cloud → APIs & Services → **OAuth consent screen**: External, app name Jamii, your support email, then **Publish**.
2. **Credentials → Create credentials → OAuth client ID → Web application**.
3. *Authorised JavaScript origins*: your domain, and the `.run.app` address while you test. No redirect address is needed.
4. Save the client ID in Convex as `AUTH_GOOGLE_ID`.

## 4. Keys

See [SECRETS.md](SECRETS.md). On your own computer, choose the project once:

```bash
npx convex dev --once
```

Then save the filled-in keys:

```bash
pnpm save-keys --prod
```

In the app: Admin → Jamii Pay → **Connect and test** shows what is still missing.

## 5. Move the old data (optional)

Do this once, **before** real people join: it replaces everything in the new database.

1. Old Convex deployment → Backups → make a new backup with file storage → download the zip.
2. Prepare it:

```bash
node scripts/prepare-snapshot.mjs old.zip ready.zip
```

3. Import it:

```bash
npx convex import --prod --replace-all ready.zip
```

People open their old account with Google and a WhatsApp code to the same phone, so save the Reawap keys first. Delete both zip files afterwards: they hold people's phone numbers. Wallets start at zero, because the old wallets' money was never in the Olefi account.
