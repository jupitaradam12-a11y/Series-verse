# SERIESVERSE — Cloudflare Pages Migration & Deployment Guide

Cloudflare Pages hosts static frontend assets (`dist/`) and short-lived serverless **Pages Functions** (`functions/api/[[route]].ts`). It does **not** run a persistent Express server (`server.ts`) or store uploaded files on local disk (`uploads/posters/`).

## What Is Included in This Repo

- `server.ts` — Full Express + local JSON/disk server (runs inside AI Studio and any Node.js host such as Cloud Run, Railway, or Fly.io).
- `wrangler.toml` — Cloudflare Pages configuration with documented D1 & R2 bindings.
- `migrations/0001_initial_schema.sql` — Cloudflare D1 (SQLite) schema including a `UNIQUE` index on verified `reward_events.transaction_id`.
- `functions/api/[[route]].ts` — Starter Pages Function using Web Crypto API (`crypto.subtle`) for HMAC-SHA256 rewarded-ad SSV callbacks, server-clock expiry checks, public/private group separation, and D1 queries.

## Required Cloudflare Resources

1. **Create D1 Database**
   ```bash
   npx wrangler d1 create seriesverse-db
   npx wrangler d1 migrations apply seriesverse-db --remote
   ```
   Copy the returned `database_id` into `wrangler.toml`.

2. **Create R2 Bucket (for Poster Uploads)**
   ```bash
   npx wrangler r2 bucket create seriesverse-posters
   ```
   Bind it as `POSTERS_BUCKET` in `wrangler.toml` (or Cloudflare Pages → Settings → Functions → R2 bucket bindings). Replace local disk writes in your upload function with `env.POSTERS_BUCKET.put(...)`.

3. **Configure Secrets (Never Commit to Git)**
   Set via Cloudflare Dashboard → Pages Project → Settings → Environment Variables (or Wrangler):
   - `ADMIN_EMAIL`
   - `ADMIN_PASSWORD`
   - `REWARDED_AD_WEBHOOK_SECRET` (required for live HMAC-SHA256 rewarded-ad SSV verification)
   - `REWARDED_AD_PROVIDER_NAME` (optional)
   - `REWARDED_AD_APP_ID` (optional)
   - `REWARDED_AD_UNIT_ID` (optional)

4. **Build & Deploy**
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Preserve any existing GitHub CI/CD workflows; Cloudflare Pages automatically detects `functions/` during deployment.

## Migrating Existing Data (`data/nocturne-db.json` → D1)

1. Export existing `categories`, `dramas`, `users`, `membershipHistory`, `chatThreads`, `chatMessages`, `rewardEvents`, and `membershipAuditLogs` from `data/nocturne-db.json` (note `dramas` includes `official_watch_info` and `official_watch_url`).
2. Insert `site_settings`, `public_social_links`, `private_whatsapp_groups`, `membership_settings`, and `guidelines` (Urdu & English) into the `app_config` table under their respective `key` names.
3. Upload images from `uploads/posters/` to the `seriesverse-posters` R2 bucket and configure a public custom domain or Worker route for `/uploads/posters/*`.

## Rewarded-Ad Server-Side Verification (SSV) Contract

Send a `POST` request to `/api/ads/rewarded/callback` with JSON body:

```json
{
  "transactionId": "unique-network-event-id",
  "userId": "usr-...",
  "timestamp": "1735689600",
  "provider": "your-ad-network",
  "signature": "<hex HMAC-SHA256 of `${transactionId}:${userId}:${timestamp}:${provider}` using REWARDED_AD_WEBHOOK_SECRET>"
}
```

- Requests older than ±10 minutes or with invalid signatures return `403`.
- Duplicate `transactionId` values return `409`.
- Missing `REWARDED_AD_WEBHOOK_SECRET` safely returns `503`.
- At **15** verified ads → **Golden Plan** auto-activates for **3 months** (Golden Movies WhatsApp Group only).
- At **25** verified ads → **Diamond Plan** auto-activates for **6 months** (Diamond Movies + Apps Download WhatsApp Groups), directly without requiring prior Golden activation.
- Expired memberships automatically transition to `remove_pending` in `membership_history`, block private group-link API responses immediately, and reset current-cycle ad progress to `0` so old ads are never reused for renewals.
- **WhatsApp Removal Note**: Removing website membership does **not** automatically remove a participant from a WhatsApp group. Admins manually remove expired participants inside WhatsApp using their registered WhatsApp number, then confirm **Mark as Removed** in the Admin Dashboard (`Expired Members`).
