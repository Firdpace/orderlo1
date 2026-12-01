# Orderlo

Mobile-first multi-vendor ordering for kitchenware and cooking ingredients.

## Buyer flow

1. Log in with Hong Kong phone + password (new signups await admin approval)
2. Start from **product type** or **vendor**
3. Add items — each vendor keeps a **separate cart**
4. Meet that vendor’s **MOQ** (amount or quantity)
5. Add shops (name + delivery address) under **個人資料**
6. **Copy WhatsApp message** from the cart (pick a shop first) and paste into WhatsApp yourself

## Admin flow

1. Only **+852 66169905** sees Admin; unlock with Admin PIN (default `1234`)
2. Approve / enable / disable users
3. With Supabase configured: open **Sessions** per user to see devices and revoke logins
4. Set the sales WhatsApp number and upload vendor quotations (Excel/CSV preferred)
5. Upload **overwrites** that vendor’s previous product list and bumps the quotation version

## Catalog data

Vendors and products ship in the Vite bundle from `src/data/importedCatalog.json` (seed). They are **not** loaded from Supabase. Supabase is only for multi-device auth/sessions.

## Cloud auth (multi-device sessions)

Copy `.env.example` → `.env.local` and set:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Apply `supabase/migrations/20261019180000_profiles_sessions.sql` in the Supabase SQL Editor.  
Disable **Confirm email** under Auth settings (phone UX uses email aliases `852XXXXXXXX@orderlo.local`).

Optional seed (service role, local only — never put the service role key in frontend/hosting env):

```bash
SUPABASE_URL=https://ovftzpdjkcsrmeyynrzf.supabase.co \
SUPABASE_SERVICE_ROLE_KEY=... \
npm run seed:supabase
```

Seed passwords: admin `+85266169905` / `orderlo`; other seed phones / `000000` (6 zeros; Supabase Auth min length).

Without these env vars the app stays local-first (bundled catalog + local seed login still work). Accounts that exist only in Supabase cannot sign in until the vars are set. Admin shows “cloud auth not configured” in the Sessions area.

### Cloudflare Pages (production)

Vite bakes `VITE_*` at **build** time. After cutting over from Vercel, set the same two vars on Cloudflare Pages and trigger a new deployment:

1. Cloudflare Dashboard → Workers & Pages → **orderlo** (or your Pages project) → **Settings** → **Environment variables**
2. Add for **Production** (and Preview if you use it):
   - `VITE_SUPABASE_URL` — copy from Vercel project env, or Supabase → **Project Settings** → **API** → **Project URL** (e.g. `https://ovftzpdjkcsrmeyynrzf.supabase.co`)
   - `VITE_SUPABASE_ANON_KEY` — copy from Vercel, or Supabase → **API** → **anon** / **public** key (ASCII JWT starting with `eyJ`, or publishable key starting with `sb_`)
3. Do **not** add `SUPABASE_SERVICE_ROLE_KEY` to Pages
4. **Deployments** → **Retry deployment** / **Create deployment** on the latest `main` commit so the new build inlines the vars
5. Confirm on phone: https://orderlo.firdpace.site (or https://orderlo.pages.dev) — log in with a Supabase-registered number; Admin should no longer warn that cloud auth is missing

Build settings (if not already): framework Vite, build command `npm run build`, output directory `dist`. SPA fallback is in `public/_redirects`.

## Run

```bash
npm install
npm run dev -- --host
```
