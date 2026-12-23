# Deploying AquaFlow on Cloudflare Workers

AquaFlow ships with dual runtime support using shared Express routes (`src/server/api.ts`) and Drizzle queries (`src/db/queries.ts`):

- **Google Cloud Run / AI Studio:** `server.ts` (uses Cloud SQL Unix socket `SQL_*` env vars and `firebase-admin`).
- **Cloudflare Workers:** `src/worker.ts` (uses `cloudflare:node` `httpServerHandler`, `jose` JWKS verification, and a per-request `pg.Client`).

## 1. Connect PostgreSQL

Cloudflare Workers cannot use Cloud SQL Unix domain sockets (`/app/cloudsql/...`). Connect over TCP/TLS using **Cloudflare Hyperdrive** (recommended) or a `DATABASE_URL` secret.

### Option A: Cloudflare Hyperdrive (Recommended)
```bash
npx wrangler hyperdrive create aquaflow-db \
  --connection-string="postgres://USER:PASSWORD@HOST:5432/DATABASE?sslmode=require"
```
Uncomment `[[hyperdrive]]` in `wrangler.toml` and paste the returned config `id`.

### Option B: Direct Secret (`DATABASE_URL`)
```bash
npx wrangler secret put DATABASE_URL
```
> If connecting to Google Cloud SQL from Cloudflare Workers, enable a public IP with SSL/TLS and authorize the connection (or use an edge-ready PostgreSQL host such as Neon or Supabase).

## 2. Apply Schema & Auth Allowlist

1. Push the Drizzle schema to your target PostgreSQL database (`users`, `user_preferences`, `drink_logs`).
2. In Firebase Console → Authentication → Settings → Authorized domains, add your `*.workers.dev` or custom domain so Google Sign-In popups succeed.

## 3. Build & Deploy

```bash
npm run build
npx wrangler deploy
```

For Cloudflare Workers Builds (Git integration):
- **Build command:** `npm run build`
- **Deploy command:** `npx wrangler deploy`
