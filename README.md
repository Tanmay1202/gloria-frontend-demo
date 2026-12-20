# Schnitzelz — Zero-Cost Custom Ordering System & Owner Portal (Canada)

Custom GloriaFood replacement built for **Schnitzelz (Abbotsford, BC, Canada)** at **$0/month recurring cost**:
1. **Customer Ordering Website (`/` in `web/`)**: React + Vite + Tailwind storefront with menu categories, **Choices & Add-ons / Substitutes**, Pickup & Dine-In, scheduled fulfillment, Cash/Card at Counter, and **5% BC GST** in CAD.
2. **Owner Admin Web Portal (`/admin` in `web/`)**: Full web portal matching all mobile app features plus **Sales & Revenue Charts**, **End of Day Report**, **Customer Database + CSV Export**, **Menu & Add-ons CRUD**, **Restaurant Profile & Opening Hours**, and **Website Button Embed + Printable QR Code**.
3. **Owner Android APK (`android/` -> `Schnitzelz-Orders.apk`)**: Native Kotlin + Jetpack Compose app styled cleanly after GloriaFood (`All | In progress | Ready`, compact rows with live countdowns, `ACCEPT` / `Decline` / `1st order` star indicator / receipt printing via Android `PrintManager`, End of Day report, Menu & Add-ons stock toggles, Auto-print, Profile, and Screen redirect toggle), backed by a Foreground Service + Supabase Realtime WebSocket + continuous alarm ringing.
4. **Backend (`supabase/`)**: Supabase Free Tier hosted in **`ca-central-1` (Canada Central)** with PostgreSQL, RLS, server-validated `place_order` RPC, and aggregated analytics RPCs.

---

## Live Deployment & Presentation Checklist

### 1. Push Latest Changes to GitHub & Vercel
```powershell
cd D:\gloria-clone
git add -A
git commit -m "GloriaFood-familiar APK UI, Choices/Addons, and full /admin portal"
git push origin main
```
- **Customer Ordering Site**: `https://<your-vercel-domain>/`
- **Owner Admin Web Portal**: `https://<your-vercel-domain>/admin` (click **Fill Demo Owner Credentials** or sign in with `owner@maplehearth.ca`)

### 2. Install APK on Owner's Android Phone/Tablet
- File: `Schnitzelz-Orders.apk` (also at `android/app/build/outputs/apk/debug/app-debug.apk`)
- Allow Notifications on first launch; optionally enable **Allow Unrestricted Background** in **Settings -> Ring & Sound**.

### 3. Production Handover Checklist (Before Real Client Launch)
1. **Rotate Demo Owner Password**: In Supabase Dashboard -> **Authentication -> Users**, update password for `owner@maplehearth.ca` (or add client's email to `auth.users` and `public.restaurant_owners`).
2. **Build Signed Release APK**: Generate a release `.jks` keystore and run `.\gradlew.bat assembleRelease` in `android/`.
3. **Customize Profile / Menu / Hours**: Edit everything directly in the **`/admin` -> Menu & Add-ons** and **`/admin` -> Settings & Hours** tabs.
