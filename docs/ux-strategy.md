# Schnitzelz UX strategy

December 2026. What we learned, what we decided, and what is in the site because of it.

## The goal

Two outcomes, in this order:

1. A hungry first-time visitor finishes an order without help.
2. That person's second order takes less effort than their first.

Looking good serves both. It earns trust, but it never gets between a person and their food.

## What the research says

| Finding | Source | What it means here |
|---|---|---|
| 55% of online food shoppers ordered within 15 minutes of deciding to eat, and 15% within 5 | Baymard survey, 1,113 US shoppers | Speed beats storytelling. Food must be orderable from the first screen |
| Repeat ordering is "undersupported" on the big food sites | Baymard 2026 benchmark, 8 sites and apps | A one-tap reorder on the home page is a real advantage |
| "Orientation and return paths failed at every step" | Same | The menu must always show where you are |
| People who cannot edit a cart item assume they must delete and rebuild it, and some give up | Baymard testing | Every cart line needs an Edit link |
| Unexpected fees are the strongest discouragement | Baymard survey | Show the delivery fee before delivery is chosen |
| 1 in 2 shoppers took an add-on last time, but checkout should not add new cross-sells | Baymard survey | Suggest a drink or dessert beside the items, never at the final step |
| 59% have skipped a restaurant because basics such as menu or hours were hard to find | Menufy survey, 1,000 US adults (a vendor) | Hours, address and directions go on the first screen |
| Scroll effects that delay text frustrate people; effects past 500 ms feel slow; taking over the scroll hurts task success | Nielsen Norman Group | No fade-in sections and no scroll takeover |
| Coffee-card holders bought about 20% faster as they got close to the reward | Kivetz, Urminsky and Zheng | Show the stamp card wherever progress changes |

Limits: most of the survey data is from the US, some comes from companies that sell ordering
software, and none of it is about Schnitzelz. Treat it as a good starting guess, then check it
against the restaurant's own orders.

## Design idea: the table

Schnitzelz is a sit-down family kitchen, and its best asset is the real plate. So the page opens on
a set table: four real dishes on a Bavarian cloth that turns like a lazy Susan. Whatever comes to
the front is served up to you, with its price and an Order Now button.

That is the one bold element. Everything around it is quiet: flat cream, one red for actions, the
client's own lettering, and photos that show the whole plate once a dish is opened.

## Motion rules

1. **Motion answers a person.** They turn the table, open a dish or add it. The only movement the
   page starts by itself is the table settling once on load.
2. **Motion explains.** A photo grows into its dish page, so you know where you are. An added dish
   travels to the order, so you know where it went.
3. **Interface motion stays under half a second.** Only the table and the travelling dish, which
   never block a tap, may take slightly longer.
4. **Text never waits for an effect.**
5. **People who ask their device for less motion get none of it,** and lose no function.

## What we changed

**Decide faster**
- Orderable 3D table on the first screen, usable by drag, swipe or keyboard-friendly buttons
- Opening time, address with directions, and delivery fee next to it
- Every dish on the same compact photo card, two per row on phones, with the price on the photo
- The category bar jumps through the menu and always highlights where you are

**Order with confidence**
- Edit on every cart line that has choices, with the earlier choices kept
- Delivery fee printed on the Delivery button itself
- Dish photo grows into the dish page; an added dish travels to the order
- Drink and dessert suggestions sit with the items, not at the final button

**Come back**
- "Welcome back" with the last order, today's prices and one tap to repeat it
- Details remembered on the customer's own device, with a visible way to forget them
- Stamp card on the home page and after ordering; a completed order presses its stamp

## What we chose not to do

- No autoplaying carousels, countdowns, "only 2 left" or pop-ups. They sell once and cost trust.
- No heavy 3D library. The table is CSS and about 200 lines of code, so it stays fast on phones.
- No invented reviews or "most popular" claims. We can add these when there is data behind them.

## How to tell if it works

All of these can be read from the orders already stored:

| Measure | Why it matters |
|---|---|
| Share of customers who order again within 60 days | The main goal |
| Average order value | Shows whether suggestions help |
| Share of meals ordered with a drink or dessert | Same, more directly |
| Orders per week from the site | Overall direction |

Record the first four weeks as the baseline, then change one thing at a time.

## Next, in order of value

1. A smaller reward at 3 to 5 orders. Ten is a long wait for a first treat.
2. Photos for the dishes that have none.
3. Real customer reviews, once the restaurant can supply them.

## Sources

- [Baymard: quantitative insights on food delivery and takeout, 2026](https://baymard.com/research-articles/food-delivery-and-takeout-quantitative-ux-insights-2026)
- [Baymard: food delivery and takeout UX benchmark, 2026](https://baymard.com/research-articles/food-delivery-and-takeout-ux-benchmark-2026)
- [Baymard: food delivery and takeout launch article](https://baymard.com/research-articles/food-delivery-takeout-launch)
- [Nielsen Norman Group: scroll-triggered animations](https://www.nngroup.com/articles/scroll-animations/)
- [Nielsen Norman Group: scroll fading](https://www.nngroup.com/articles/scroll-fading-101/)
- [Nielsen Norman Group: scrolljacking](https://www.nngroup.com/articles/scrolljacking-101/)
- [Menufy: five things costing your restaurant orders](https://restaurant.menufy.com/article/5-things-costing-your-restaurant-orders)
- [Chicago Booth Review: going, going, goal](https://www.chicagobooth.edu/review/going-goal)
