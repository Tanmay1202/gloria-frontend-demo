# Maple & Hearth Bistro — Zero-Cost Custom Ordering System (Canada)

Custom GloriaFood replacement built for a Canadian restaurant at **$0/month recurring cost**:
1. **Customer Ordering Website (`web/`)**: React + Vite + Tailwind static site (deployable free on Vercel, Netlify, or Cloudflare Pages).
2. **Owner Counter Device App (`android/`)**: Native Kotlin + Jetpack Compose Android APK with foreground service, live Supabase Realtime WebSocket + fallback polling, and continuous looping ringtone/vibration alerts.
3. **Backend (`supabase/`)**: Supabase Free Tier hosted in **`ca-central-1` (Canada Central)** with PostgreSQL, Row Level Security (RLS), server-validated pricing RPCs, and Realtime push updates.

---

## Key Features Implemented

- **Canadian Defaults (CAD / Ontario HST)**:
  - Currency in **CAD ($)** using integer cents in PostgreSQL (`price_cents`) to eliminate rounding drift.
  - Configurable provincial tax in `public.restaurant_settings` (default: **Ontario HST 13%**, `tax_rate_bps = 1300`, `timezone = America/Toronto`).
- **Order Types & Counter Payments**:
  - **Dine-In** (with optional Table Number) and **Takeaway (Counter Pickup)**.
  - **Cash on Counter** and **Card on Counter** (Debit/Credit tap at counter).
- **Unique Order IDs & Live Customer Tracking**:
  - Every order receives a unique sequential human-readable code (`MH-1001`, `MH-1002`, ...) plus a UUID primary key and scoped `tracking_token`.
  - Customers can watch their order progress live (`Order Sent` -> `Preparing` -> `Ready` -> `Completed`).
- **Owner Counter APK (`ca.maplehearth.owner`)**:
  - Rings loudly in a loop (system ringtone on `USAGE_ALARM` with built-in Counter Bell chime fallback + vibration) as soon as a new `pending` order arrives — even when the screen is off/dimmed via a Foreground Service + WakeLock/WifiLock.
  - Clean 4-tab workflow: **Incoming** -> **Preparing** -> **Ready** -> **Done**.
  - Top-bar **Open / Paused** switch syncs directly to the website in real time.

---

## Project Structure

- `supabase/migrations/20261220000100_init_restaurant_orders.sql` — Database schema, RLS policies, `place_order` / `get_order_status` RPCs, Realtime publication, and Canadian demo menu.
- `web/` — Customer-facing restaurant ordering website.
- `android/` — Native Android Studio / Gradle project for the Owner APK.

---

## Running & Deploying (Zero Cost)

### 1. Customer Website (`web/`)
```powershell
cd D:\gloria-clone\web
npm install
npm run dev
```
For production on **Vercel** ($0/mo Hobby tier):
1. Push this repository to GitHub/GitLab/Bitbucket and import it in the **Vercel Dashboard**.
2. Set **Root Directory** to `web` (it uses [`web/vercel.json`](web/vercel.json) with Framework `Vite`, `npm run build`, output `dist`, and SPA rewrites).
3. Add the two Environment Variables in Vercel Project Settings (values from `web/.env`):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Click **Deploy** (or via CLI after `vercel login`: `cd D:\gloria-clone\web; vercel --prod`).

### 2. Owner Android App (`android/`)
Build the APK from `D:\gloria-clone\android`:
```powershell
.\gradlew.bat assembleDebug
```
Install `app/build/outputs/apk/debug/app-debug.apk` onto the owner's Android phone or counter tablet.

### 3. Production Handover Checklist (Before Real Client Launch)
1. **Change Demo Owner Password**: In Supabase Dashboard -> **Authentication -> Users**, change the password for `owner@maplehearth.ca` (or add the owner's real email to `auth.users` and `public.restaurant_owners`), and sign in cleanly in the APK.
2. **Customize Restaurant & Menu**: Update the single row in `public.restaurant_settings` (name, address, phone, tax rate for the client's province, e.g. `500` bps for Alberta 5% GST or `1200` bps for BC) and edit `public.menu_items`.
3. **Disable Battery Optimization on Counter Tablet**: Inside the APK Settings sheet (gear icon), tap **Allow Unrestricted Background** if shown so Android doesn't sleep the listener overnight.
