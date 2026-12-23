# Schnitzelz online ordering

Ordering for Schnitzelz (Abbotsford, BC) with no monthly fee. It has four parts:

| Part | Folder | What it does |
| --- | --- | --- |
| Customer site (`/`) | `web/` | Menu, paid add-ons, pickup, dine-in and delivery, pay at the counter or door, live order status |
| Owner portal (`/admin`) | `web/` | Orders with a bell, menu, category days, offers, customers, reports, opening hours |
| Owner Android app | `android/` | Rings loudly for new orders all day; accept, decline, print |
| Backend | `supabase/` | Database, order rules, owner login, offer emails |

The site is hosted on Cloudflare Pages, which rebuilds it when `main` changes on GitHub.
It needs `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the Pages settings.

## Tests

```powershell
npm test --prefix web
```

```powershell
npm test --prefix tests/db
```

```powershell
android\gradlew.bat -p android testReleaseUnitTest
```

The database tests run the real migrations in memory. They never touch the live database.

## Releasing

Database first, then the site, then the app. The new database rules accept orders from the previous
site, but the new site needs the new rules.

1. `supabase db push --dry-run`, read what it lists, then `supabase db push`
2. Push to `main`; Cloudflare publishes the site
3. `android\gradlew.bat -p android assembleRelease`, then install the APK on the restaurant's device

### Signing the app

Without a key of its own, the app is signed with the debug key of the PC that builds it. To use the
restaurant's key, create a keystore and add `android/keystore.properties` (ignored by git):

```
storeFile=release.jks
storePassword=...
keyAlias=schnitzelz
keyPassword=...
```

Keep a backup of the keystore. Without it, later versions cannot update the installed app. Changing
from the debug key to a release key means uninstalling the old app once.

## Before the first real customer

1. In Supabase, **Authentication > Users**, create the restaurant's own login with a new password and
   add its id to the `restaurant_owners` table. Remove the old demo login or change its password: it
   was published in earlier versions of this repository.
2. Make the GitHub repository private.
3. In `/admin`, check opening hours, delivery fee and minimum, phone number and address.
4. On the restaurant's device, install the app, sign in, allow notifications and unrestricted battery
   use, and press the test bell.
5. Place one real order from a phone. Check that it rings, accept it, and mark it completed.

## Everyday notes

- Customers can order only while the restaurant is open. Tick **Closed** in Settings for holidays.
- **Pause** stops online orders at once. **Out of stock** hides a single dish.
- If the app shows "Not receiving orders", check the internet, or sign in again.
- The free Supabase plan pauses a project after about a week with no activity.
- Export customers and reports from `/admin` regularly, so there is always a copy outside the database.
