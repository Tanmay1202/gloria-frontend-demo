# Bear theme and category days: plan

**Spec:** ../specs/2026-12-23-bear-theme-category-days-design.md

- [x] 1. `web/src/lib/categoryDays.js` + `categoryDays.test.js` (node:test): `todayKey(timezone, now)`, `isCategoryOpen(schedules, category, day)`, `formatDays(days)`
- [x] 2. `supabase/migrations/20261223000100_category_days_full_menu.sql`: `menu_category_schedules`, trigger, 56 items, breakfast Wed-Sun
- [x] 3. Storefront: filter by today, roll over at midnight, drop closed items from the bag with a message
- [x] 4. Admin: `AdminCategoryDaysPanel.jsx` as a third view in the menu tab
- [x] 5. Theme tokens, `BearMascot.jsx`, menu photos
- [x] 6. Verify: full migration chain on local Postgres, build, browser at desktop and phone width

**Review focus:** Vancouver vs UTC date near midnight; bag filled before midnight; schedule table absent (web deployed before migration); category with no days; free reward from a closed category.
