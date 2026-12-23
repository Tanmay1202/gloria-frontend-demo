# Bear theme, full menu and category days

**Why:** the client says the site feels too dark, breakfast is missing, and breakfast must only be sold on its days.

**Approved by the owner on 2026-12-23** ("Bear, build it").

## Goals
- Bright Bavarian look matching the printed menu: white/cream, menu red, honey yellow, blue-and-white lozenges, red gingham, friendly bear mascot.
- Every item on the printed menus can be ordered (56 were missing).
- Owner chooses the weekdays each category is sold. On other days the category is absent from menu, search and featured dishes, and the server rejects it.
- Breakfast categories default to Wed-Sun; everything else defaults to every day. Days follow the restaurant timezone.

## Non-goals
Time-of-day windows; Android screens for category days; admin portal restyle.

## Approaches
1. **Per-category schedule table (chosen).** No row means every day, so new categories just work.
2. Days on every item: more flexible, but the owner would edit 30+ items to move breakfast.
3. Storefront-only hiding: a stale tab could still order breakfast on Monday.

## Calls made while building
- Enforcement is a trigger on `order_items`, so the 300-line `place_order` function is untouched.
- Earned free rewards are exempt from the day check.
- The migration only adds rows; stock toggles and prices edited by the owner survive.
- iStock-watermarked photos are not used. Fried pickles are not added: no name or price supplied.
