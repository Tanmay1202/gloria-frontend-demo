-- Category availability by weekday + the rest of the printed menus
-- (Breakfast, Meatball Dishes, Fries & Poutine, Side Orders).
-- Additive only: existing items, prices and stock toggles are left alone.

-- 1. Which weekdays each category is sold. No row = every day.
create table if not exists public.menu_category_schedules (
  category text primary key,
  available_days text[] not null default array['mon','tue','wed','thu','fri','sat','sun']
    check (available_days <@ array['mon','tue','wed','thu','fri','sat','sun']),
  updated_at timestamptz not null default now()
);

alter table public.menu_category_schedules enable row level security;

drop policy if exists "Public can read category schedules" on public.menu_category_schedules;
create policy "Public can read category schedules"
  on public.menu_category_schedules for select
  to anon, authenticated
  using (true);

drop policy if exists "Owners can manage category schedules" on public.menu_category_schedules;
create policy "Owners can manage category schedules"
  on public.menu_category_schedules for all
  to authenticated
  using (public.is_restaurant_owner())
  with check (public.is_restaurant_owner());

grant select on public.menu_category_schedules to anon, authenticated;
grant insert, update, delete on public.menu_category_schedules to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'menu_category_schedules'
  ) then
    alter publication supabase_realtime add table public.menu_category_schedules;
  end if;
end $$;

-- 2. Reject order lines from a category that is not sold today. Raising here
-- rolls back the whole place_order call. Earned free rewards are honoured.
create or replace function public.enforce_category_days()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today text;
  v_category text;
begin
  if new.unit_price_cents = 0 and new.item_name like '% (FREE REWARD)' then
    return new;
  end if;

  select trim(lower(to_char(now() at time zone coalesce(timezone, 'America/Vancouver'), 'dy')))
  into v_today
  from public.restaurant_settings
  where id = 1;

  select s.category into v_category
  from public.menu_items m
  join public.menu_category_schedules s on s.category = m.category
  where m.id = new.menu_item_id
    and not (v_today = any(s.available_days));

  if found then
    raise exception '% is not available today. Please remove % from your order.', v_category, new.item_name;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_order_items_category_days on public.order_items;
create trigger trg_order_items_category_days
before insert on public.order_items
for each row
execute function public.enforce_category_days();

-- 3. Breakfast is served Wednesday to Sunday by default.
insert into public.menu_category_schedules (category, available_days)
select c, array['wed','thu','fri','sat','sun']
from unnest(array[
  'Breakfast Platters', 'Omelettes', 'Bennies',
  'Quick Favourites', 'Breakfast Sides', 'Breakfast Drinks'
]) as c
on conflict (category) do nothing;

-- 4. Missing menu items. Desserts & Drinks move to the end of the menu.
update public.menu_items
set sort_order = sort_order + 2000
where category in ('Desserts', 'Drinks') and sort_order < 2000;

do $$
declare
  g_toast uuid;
  g_side_toast uuid;
  g_eggs uuid;
  g_bun_meat uuid;
  g_classic_meat uuid;
  g_omelette_toppings uuid;
  g_lasagna_addons uuid;
begin
  if exists (select 1 from public.menu_items where category = 'Breakfast Platters') then
    return;
  end if;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Choose Your Toast', 'single', true, 1, 100) returning id into g_toast;
  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Choose Your Toast (Side)', 'single', true, 1, 102) returning id into g_side_toast;
  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('How Would You Like Your Eggs?', 'single', true, 1, 104) returning id into g_eggs;
  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Ham, Bacon or Sausage', 'single', true, 1, 106) returning id into g_bun_meat;
  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Bacon or Sausage', 'single', true, 1, 108) returning id into g_classic_meat;
  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Pick Your Omelette Toppings', 'multiple', false, 10, 110) returning id into g_omelette_toppings;

  insert into public.addon_options (group_id, name, price_cents, sort_order) values
    (g_toast, 'White', 0, 10),
    (g_toast, 'Brown', 0, 20),
    (g_toast, 'Sourdough', 0, 30),
    (g_toast, 'Rye', 0, 40),
    (g_toast, 'Pancake', 0, 50),
    (g_side_toast, 'Brown', 0, 10),
    (g_side_toast, 'White', 0, 20),
    (g_side_toast, 'Sourdough', 0, 30),
    (g_side_toast, 'Rye', 0, 40),
    (g_eggs, 'Sunny Side Up', 0, 10),
    (g_eggs, 'Over Easy', 0, 20),
    (g_eggs, 'Over Medium', 0, 30),
    (g_eggs, 'Over Hard', 0, 40),
    (g_eggs, 'Scrambled', 0, 50),
    (g_eggs, 'Poached', 0, 60),
    (g_bun_meat, 'Ham', 0, 10),
    (g_bun_meat, 'Bacon', 0, 20),
    (g_bun_meat, 'Sausage', 0, 30),
    (g_classic_meat, 'Three Bacon', 0, 10),
    (g_classic_meat, 'Three Sausage', 0, 20),
    (g_omelette_toppings, 'Mushrooms', 99, 10),
    (g_omelette_toppings, 'Bell Peppers', 99, 20),
    (g_omelette_toppings, 'Onion', 99, 30),
    (g_omelette_toppings, 'Diced Tomatoes', 99, 40),
    (g_omelette_toppings, 'Spinach', 99, 50),
    (g_omelette_toppings, 'Bacon', 199, 60),
    (g_omelette_toppings, 'Diced Ham', 199, 70),
    (g_omelette_toppings, 'Farmer Sausage', 199, 80),
    (g_omelette_toppings, 'Breakfast Sausage', 199, 90),
    (g_omelette_toppings, 'Hollandaise Sauce', 199, 100);

  insert into public.menu_items
    (category, name, description, price_cents, dietary_tags, sort_order, addon_group_ids, image_url)
  values
    ('Meatball Dishes', 'Parmesan Meatball', 'Meatballs smothered in Tomato, Bell Pepper & Onion sauce, garnished with Parmesan Cheese.', 1299, '{}', 600, '{}', '/images/schnitzelz/parmesan-meatball.webp'),
    ('Meatball Dishes', 'Teriyaki Meatballs', 'Italian meatballs smothered in homemade Teriyaki Sauce & garnished with Sesame Seeds.', 1299, '{}', 610, '{}', '/images/schnitzelz/teriyaki-meatballs.webp'),
    ('Meatball Dishes', 'Curry Meat Balls', 'Italian Beef meat balls smothered in homemade curry sauce.', 1299, '{}', 620, '{}', '/images/schnitzelz/curry-meatballs.webp'),

    ('Fries & Poutine', 'Traditional Poutine Fries', 'Crunchy Fries topped with Cheese Curds and Gravy.', 1099, '{}', 700, '{}', '/images/schnitzelz/poutine-fries.webp'),
    ('Fries & Poutine', 'Curry Poutine', 'Special Crunchy Fries drenched in curry sauce & Cheese Curds and Chicken Chunks.', 1399, '{}', 710, '{}', null),
    ('Fries & Poutine', 'BBQ Chicken Poutine', 'Crunchy Fries topped with Chicken Chunks smothered in BBQ sauce.', 1299, '{}', 720, '{}', null),
    ('Fries & Poutine', 'Mexican Poutine', 'Crunchy Fries topped with Salsa, Sour Cream, Olives, Tomatoes, Jalapenos, Mozzarella & Cheddar Cheese.', 1399, '{}', 730, '{}', null),
    ('Fries & Poutine', 'Chilli Poutine', 'Crunchy Fries topped with Beef & Vegetables Chilli and garnished with Mozzarella & Cheddar Cheese.', 1299, '{}', 740, '{}', null),
    ('Fries & Poutine', 'Veggie Poutine', 'Crunchy Fries topped with Sour Cream, Mozzarella & Cheddar Cheese with Chopped Tomatoes, Caramelized Onions, Mushrooms & Bell Pepper.', 1299, array['V'], 750, '{}', null),

    ('Side Orders', 'Side of Fries', 'A side of our crunchy fries.', 499, '{}', 800, '{}', '/images/schnitzelz/side-fries.webp'),
    ('Side Orders', 'Gravy Side Order 8oz', '8oz of our gravy, for dipping fries or pouring over schnitzel.', 299, '{}', 810, '{}', null),
    ('Side Orders', 'Bearnaise Gravy 8oz', '8oz of our Bearnaise sauce, the one we serve on the Neptune and Champignon.', 499, '{}', 820, '{}', null),
    ('Side Orders', 'Asian Pita Bread', '2 pieces of pita bread. Goes well with a side of curry sauce.', 499, '{}', 830, '{}', null),
    ('Side Orders', 'Four Bean Salad 8oz', '8oz of the bean salad we serve with our platters.', 399, '{}', 840, '{}', '/images/schnitzelz/side-bean-salad.webp'),
    ('Side Orders', 'Mashed Potatoes & Gravy', 'Mashed potatoes topped with our gravy.', 399, '{}', 850, '{}', null),
    ('Side Orders', 'Sauerkraut 8oz Container', '8oz container of sauerkraut, a classic with schnitzel.', 399, '{}', 860, '{}', null),
    ('Side Orders', 'Side of Meat Sauce', 'A side of our homemade meat sauce.', 399, '{}', 870, '{}', '/images/schnitzelz/side-meat-sauce.webp'),
    ('Side Orders', 'Curry Sauce', 'A side of our medium spicy Asian curry sauce.', 499, '{}', 880, '{}', null),
    ('Side Orders', 'Coleslaw Side Order', 'A side of coleslaw.', 399, '{}', 890, '{}', null),
    ('Side Orders', 'Peppercorn Gravy 8oz', '8oz of our Madagascar peppercorn sauce.', 399, '{}', 900, '{}', null),
    ('Side Orders', 'Garlic Bun Toast', 'Toasted garlic bun. Goes well with goulash soup.', 150, '{}', 910, '{}', null),

    ('Breakfast Platters', 'Senior Breakfast', 'Our special breakfast plate for seniors.', 799, '{}', 1000, '{}', '/images/schnitzelz/senior-breakfast.webp'),
    ('Breakfast Platters', 'The Big One', '3 Breakfast Sausages, 3 Crispy Bacon, 2 Eggs any style. Served with Hash Browns & Toast.', 1499, '{}', 1010, array[g_eggs, g_toast], '/images/schnitzelz/big-breakfast.webp'),
    ('Breakfast Platters', 'Classic Breakfast', 'Three Bacon or Sausage, Two Eggs any style. Served with Hash Browns & Toast.', 1299, '{}', 1020, array[g_classic_meat, g_eggs, g_toast], '/images/schnitzelz/classic-breakfast.webp'),
    ('Breakfast Platters', 'Country Farmer', 'Smoked Farmer Sausage with Two Eggs any style. Served with Hash Browns & Toast.', 1299, '{}', 1030, array[g_eggs, g_toast], null),
    ('Breakfast Platters', 'Loaded Scramble', 'Diced Ham, Bacon & Smoked Farmer Sausage, Two Scrambled Eggs & Swiss Cheese. Served with Hash Browns & Toast.', 1499, '{}', 1040, array[g_toast], null),
    ('Breakfast Platters', 'The Lighter One', '1 Breakfast Sausage, 1 Bacon, 1 Egg any style, One Toast & Hash Browns.', 999, '{}', 1050, array[g_eggs, g_toast], '/images/schnitzelz/lighter-breakfast.webp'),

    ('Omelettes', 'Meat Lovers Omelette', '3 Egg Omelette with Farmer Sausage, Bacon & Diced Ham, Sautéed Onion and Swiss Cheese. With Hash Browns & Toast.', 1399, '{}', 1100, array[g_toast], '/images/schnitzelz/omelette.webp'),
    ('Omelettes', 'Vegetarian Omelette', '3 Egg Omelette with sautéed Bell Peppers, Onions, Mushrooms, Tomatoes, Spinach & Cheese. With Hash Browns & Toast.', 1199, array['V'], 1110, array[g_toast], '/images/schnitzelz/omelette-tomato.webp'),
    ('Omelettes', 'Benny Omelette', '3 Egg Omelette, Diced Ham, Tomatoes, topped with Hollandaise Sauce. With Hash Browns & Toast.', 1399, '{}', 1120, array[g_toast], null),
    ('Omelettes', 'Mushrooms Omelette', '3 Egg Omelette loaded with sautéed Mushrooms & Swiss Cheese. With Hash Browns & Toast.', 1199, '{}', 1130, array[g_toast], '/images/schnitzelz/omelette.webp'),
    ('Omelettes', 'Create Your Own Omelette', '3 Egg Omelette with melted Swiss Cheese. Pick your own toppings. With Hash Browns & Toast.', 999, '{}', 1140, array[g_omelette_toppings, g_toast], '/images/schnitzelz/omelette-tomato.webp'),

    ('Bennies', 'Traditional Benny', '2 Poached Eggs and slice of Ham on Toasted English Muffin, topped with signature Hollandaise Sauce & Hash Browns.', 1299, '{}', 1200, '{}', '/images/schnitzelz/ham-benny.webp'),
    ('Bennies', 'Farmer''s Benny', '2 Poached Eggs, Smoked Farmer Sausage, topped with Hollandaise Sauce on Toasted English Muffin with Hash Browns.', 1299, '{}', 1210, '{}', null),
    ('Bennies', 'Sausage & Egg Benny', 'Round Breakfast Sausage with 2 Poached Eggs, topped with Hollandaise Sauce on Toasted English Muffin with Hash Browns.', 1299, '{}', 1220, '{}', null),
    ('Bennies', 'Fresh Greek Benny', '2 Poached Eggs, Tomatoes, Bell Peppers, Spinach, Greek spice with Hollandaise Sauce on Toasted English Muffin & topped with Feta Cheese.', 1299, '{}', 1230, '{}', null),

    ('Quick Favourites', 'Breakfast on Bun', 'Ham or Bacon or Sausage with Fried Egg & Swiss Cheese on a White Fluffy Sesame Bun. Served with Hash Browns.', 999, '{}', 1300, array[g_bun_meat], null),
    ('Quick Favourites', 'The Scrambled Wrap', '2 Scrambled Eggs, Swiss Cheese and Smoked Sausage in a Tortilla Wrap, grilled on Panini. Served with Hash Browns.', 1099, '{}', 1310, '{}', null),
    ('Quick Favourites', 'Cinnamon French Toast', '3 Texas Toast, dipped in egg & cinnamon and sprinkled with icing sugar. Served with Whipped Butter & Syrup.', 1099, '{}', 1320, '{}', null),
    ('Quick Favourites', 'Stack of Pancakes', 'Buttermilk Pancakes served with Whipped Butter & Syrup.', 1099, '{}', 1330, '{}', '/images/schnitzelz/pancakes.webp'),
    ('Quick Favourites', 'Hash it Up', 'Cubed Hash Browns, Sautéed Onion, Mushrooms, Bell Peppers, Tomatoes & topped with Hollandaise Sauce.', 1099, '{}', 1340, '{}', null),

    ('Breakfast Sides', 'Bacon', '3 crispy slices of bacon.', 499, '{}', 1400, '{}', '/images/schnitzelz/side-bacon.webp'),
    ('Breakfast Sides', 'Ham Sandwich', '2 Slices.', 299, '{}', 1410, '{}', null),
    ('Breakfast Sides', 'Smoked Farmer Sausage', 'A side of our smoked farmer sausage.', 499, '{}', 1420, '{}', null),
    ('Breakfast Sides', '1 Egg Any Style', 'One egg, cooked the way you like it.', 199, '{}', 1430, array[g_eggs], '/images/schnitzelz/side-egg.webp'),
    ('Breakfast Sides', 'Hashbrowns', 'A side of our cubed hash browns.', 350, '{}', 1440, '{}', '/images/schnitzelz/side-hashbrowns.webp'),
    ('Breakfast Sides', 'Extra Swiss Cheese', 'Add extra Swiss cheese to your breakfast.', 199, '{}', 1450, '{}', null),
    ('Breakfast Sides', 'Breakfast Sausage', '3 breakfast sausage links.', 499, '{}', 1460, '{}', '/images/schnitzelz/side-sausage.webp'),
    ('Breakfast Sides', 'Toast', 'Your choice of brown, white, sourdough or rye.', 199, '{}', 1470, array[g_side_toast], '/images/schnitzelz/side-toast.webp'),
    ('Breakfast Sides', 'Soup of Day with Bun', 'Today''s soup, served with a bun. Ask us what''s on.', 599, '{}', 1480, '{}', null),

    ('Breakfast Drinks', 'Coffee', 'A hot cup of coffee.', 275, '{}', 1500, '{}', '/images/schnitzelz/coffee.webp'),
    ('Breakfast Drinks', 'Tea', 'A hot cup of tea.', 275, '{}', 1510, '{}', null),
    ('Breakfast Drinks', 'Hot Chocolate', 'A warm cup of hot chocolate.', 275, '{}', 1520, '{}', null),
    ('Breakfast Drinks', 'Apple Juice', 'Chilled apple juice.', 275, '{}', 1530, '{}', null),
    ('Breakfast Drinks', 'Orange Juice', 'Chilled orange juice.', 275, '{}', 1540, '{}', null),
    ('Breakfast Drinks', 'Cup of Milk', 'A cold cup of milk.', 275, '{}', 1550, '{}', null);

  -- Refresh the photo only if the owner has not changed it.
  update public.menu_items
  set image_url = '/images/schnitzelz/fried-mushrooms-basket.webp'
  where name = 'Deep Fried Mushrooms'
    and image_url = '/images/schnitzelz/fried-mushrooms.webp';
end $$;
