-- Add image_url column to menu_items and seed complete authentic Schnitzelz menu with local optimized photos
alter table public.menu_items
  add column if not exists image_url text;

-- Update restaurant_settings opening_hours & hours_label to match Schnitzelz real hours
update public.restaurant_settings
set
  name = 'Schnitzelz',
  tagline = 'Handmade Bavarian Schnitzels & Burgers — Great Food Served Schnappy',
  address = '4-33324 South Fraser Way, Abbotsford, BC V2S 2B4, Canada',
  phone = '+1 604-758-2255',
  hours_label = 'Mon-Tue 11:00 AM - 9:00 PM · Wed-Sun 8:00 AM - 9:00 PM',
  opening_hours = '{
    "mon": {"open": "11:00", "close": "21:00", "closed": false},
    "tue": {"open": "11:00", "close": "21:00", "closed": false},
    "wed": {"open": "08:00", "close": "21:00", "closed": false},
    "thu": {"open": "08:00", "close": "21:00", "closed": false},
    "fri": {"open": "08:00", "close": "21:00", "closed": false},
    "sat": {"open": "08:00", "close": "21:00", "closed": false},
    "sun": {"open": "08:00", "close": "21:00", "closed": false}
  }'::jsonb,
  updated_at = now()
where id = 1;

-- Re-seed clean authentic Schnitzelz menu matching schnitzelz.ca + app screenshots
delete from public.menu_items;
delete from public.addon_groups;

do $$
declare
  g_substitute uuid;
  g_burger_addons uuid;
  g_platter_side uuid;
  g_platter_salad uuid;
  g_lasagna_addons uuid;
  g_breakfast_eggs uuid;
  g_breakfast_toast uuid;
  g_extras uuid;
begin
  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Substitute', 'single', false, 1, 10) returning id into g_substitute;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Add-ons for Burgers', 'multiple', false, 5, 20) returning id into g_burger_addons;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Choice of Platter Side', 'single', false, 1, 30) returning id into g_platter_side;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Choice of Salad', 'single', false, 1, 35) returning id into g_platter_salad;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Add-ons for Lasagna', 'multiple', false, 4, 40) returning id into g_lasagna_addons;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Choice of Eggs', 'single', false, 1, 50) returning id into g_breakfast_eggs;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Breakfast Toast Choices', 'single', false, 1, 60) returning id into g_breakfast_toast;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Extras', 'multiple', false, 5, 70) returning id into g_extras;

  insert into public.addon_options (group_id, name, price_cents, sort_order) values
    (g_substitute, 'Pork', 0, 10),
    (g_substitute, 'Chicken', 0, 20),
    (g_substitute, 'Turkey', 0, 25),
    (g_substitute, 'Beef', 150, 30),

    (g_burger_addons, 'Add Sauteed Mushrooms', 99, 10),
    (g_burger_addons, 'Add Cheddar Cheese', 149, 20),
    (g_burger_addons, 'Add Crispy Bacon', 225, 30),
    (g_burger_addons, 'Upgrade Fries to Poutine', 399, 40),

    (g_platter_side, 'Crunchy Coated Fries', 0, 10),
    (g_platter_side, 'Mashed Potatoes & Gravy', 0, 20),
    (g_platter_side, 'Buttered Spaetzle', 150, 30),

    (g_platter_salad, '4-Bean Salad', 0, 10),
    (g_platter_salad, 'Creamy Coleslaw', 0, 20),

    (g_lasagna_addons, 'Extra Garlic Bun', 249, 10),
    (g_lasagna_addons, 'Extra Melted Cheese', 225, 20),

    (g_breakfast_eggs, 'Scrambled', 0, 10),
    (g_breakfast_eggs, 'Over Easy', 0, 20),
    (g_breakfast_eggs, 'Sunny Side Up', 0, 30),

    (g_breakfast_toast, 'Sourdough', 0, 10),
    (g_breakfast_toast, 'Whole Wheat', 0, 20),
    (g_breakfast_toast, 'Rye Toast', 0, 30),

    (g_extras, 'Side Hunter Mushroom Gravy', 249, 10),
    (g_extras, 'Extra Zinger Dip', 125, 20);

  -- BURGERS (All served with special coated crunchy fries)
  insert into public.menu_items (category, name, description, price_cents, is_available, dietary_tags, sort_order, addon_group_ids, image_url) values
    ('Burgers', 'Schnitzel Burger', 'Crisp handmade schnitzel topped with lettuce, pickles, fresh tomatoes, and mayo on a toasted bun. Served with crunchy fries.', 1398, true, array[]::text[], 10, array[g_substitute, g_burger_addons], '/images/schnitzelz/schnitzel-burger.webp'),
    ('Burgers', 'Jack''s (Fully Loaded)', 'Signature schnitzel burger loaded with crispy bacon, sautéed mushrooms, onions, lettuce, pickles, tomatoes, and melted cheese. Served with crunchy fries.', 1699, true, array[]::text[], 20, array[g_substitute, g_burger_addons], '/images/schnitzelz/jacks-fully-loaded.webp'),
    ('Burgers', 'Mr. Cheese Burger', 'Juicy handmade grilled beef patty layered with sautéed mushrooms and melted cheese. Served with crunchy fries.', 1499, true, array[]::text[], 30, array[g_burger_addons], '/images/schnitzelz/mr-cheese-burger.webp'),
    ('Burgers', 'Love Canadian Schnitzel', 'Handmade schnitzel crowned with Black Forest ham, melted cheese, lettuce, pickles, tomatoes, and mayo. Served with crunchy fries.', 1599, true, array[]::text[], 40, array[g_substitute, g_burger_addons], '/images/schnitzelz/love-canadian.webp'),
    ('Burgers', 'Spice Lover Schnitzel', 'Fiery schnitzel topped with bacon, sautéed mushrooms & onions, pickles, jalapeños, and bold sriracha sauce. Served with crunchy fries.', 1649, true, array[]::text[], 50, array[g_substitute, g_burger_addons], '/images/schnitzelz/spice-lover.webp'),
    ('Burgers', 'BBQ Schnitzelz', 'Crispy schnitzel glazed with smoky BBQ sauce, sautéed onions, lettuce, pickles, tomatoes, and mayo. Served with crunchy fries.', 1549, true, array[]::text[], 60, array[g_substitute, g_burger_addons], '/images/schnitzelz/bbq-schnitzel.webp'),
    ('Burgers', 'Teriyaki Schnitzel Burger', 'Golden schnitzel glazed in sweet-savory teriyaki with crisp garden toppings. Served with crunchy fries.', 1549, true, array[]::text[], 70, array[g_substitute, g_burger_addons], '/images/schnitzelz/teriyaki-schnitzel.webp'),
    ('Burgers', 'Zinger Linger Burger', 'Spiced crunchy fillet with signature zinger sauce, crisp lettuce, and pickles. Served with crunchy fries.', 1549, true, array[]::text[], 80, array[g_burger_addons], '/images/schnitzelz/zinger-linger.webp'),
    ('Burgers', 'Schnitzelicious', 'Double-stacked house specialty schnitzel burger crafted for big appetites. Served with crunchy fries.', 1749, true, array[]::text[], 90, array[g_substitute, g_burger_addons], '/images/schnitzelz/schnitzelicious.webp'),
    ('Burgers', 'Mr. Veggie Burger', 'Hearty grilled vegetarian patty with fresh lettuce, tomato, pickles, and house mayo. Served with crunchy fries.', 1399, true, array['V'], 100, array[g_burger_addons], '/images/schnitzelz/mr-veggie-burger.webp'),
    ('Burgers', 'Jumbo Hot Dog', 'Quarter-pound grilled European sausage on a toasted bun with classic condiments and crunchy fries.', 1249, true, array[]::text[], 110, array[g_burger_addons], '/images/schnitzelz/jumbo-hot-dog.webp'),

  -- PLATTERS (Bavarian cutlets served with side & salad)
    ('Platters', 'Vienna Schnitzel', 'Traditional Austrian-Bavarian hand-pounded golden cutlet served with fresh lemon wedge, choice of potato side, and salad.', 1599, true, array[]::text[], 120, array[g_substitute, g_platter_side, g_platter_salad], '/images/schnitzelz/vienna-schnitzel.webp'),
    ('Platters', 'Hunter''s Schnitzel', 'Golden schnitzel smothered in our house sautéed mushroom and onion gravy. Served with choice of potato side and salad.', 1699, true, array[]::text[], 130, array[g_substitute, g_platter_side, g_platter_salad], '/images/schnitzelz/hunters-schnitzel.webp'),
    ('Platters', 'Logger''s Schnitzel', 'Hearty Bavarian cutlet piled high with caramelized sautéed onions and mushrooms, choice of side and salad.', 1699, true, array[]::text[], 140, array[g_substitute, g_platter_side, g_platter_salad], '/images/schnitzelz/loggers-schnitzel.webp'),
    ('Platters', 'Schnitzel Cordon Bleu', 'Crispy schnitzel stuffed with Black Forest ham and rolled melted Swiss cheese, choice of side and salad.', 1799, true, array[]::text[], 150, array[g_platter_side, g_platter_salad], '/images/schnitzelz/cordon-bleu.webp'),
    ('Platters', 'Schnitzel Champignon', 'Tender schnitzel topped with sautéed mushrooms and velvety béarnaise sauce, choice of side and salad.', 1799, true, array[]::text[], 160, array[g_substitute, g_platter_side, g_platter_salad], '/images/schnitzelz/schnitzel-champignon.webp'),
    ('Platters', 'Madagascar Peppercorn Schnitzel', 'Crispy cutlet finished in cracked Madagascar green peppercorn cream sauce, choice of side and salad.', 1699, true, array[]::text[], 170, array[g_substitute, g_platter_side, g_platter_salad], '/images/schnitzelz/madagascar-peppercorn.webp'),
    ('Platters', 'Schnitzel Neptune', 'Golden schnitzel topped with tender shrimp and warm béarnaise sauce, choice of side and salad.', 1799, true, array[]::text[], 180, array[g_substitute, g_platter_side, g_platter_salad], '/images/schnitzelz/schnitzel-neptune.webp'),
    ('Platters', 'Holstein Schnitzel', 'Classic Bavarian cutlet crowned with a fried farm egg, capers, and lemon, choice of side and salad.', 1749, true, array[]::text[], 190, array[g_substitute, g_platter_side, g_platter_salad], '/images/schnitzelz/holstein-schnitzel.webp'),
    ('Platters', 'Curry Schnitzel', 'Crispy schnitzel topped with warm spiced European curry sauce, choice of side and salad.', 1699, true, array[]::text[], 200, array[g_substitute, g_platter_side, g_platter_salad], '/images/schnitzelz/curry-schnitzel.webp'),
    ('Platters', 'Pizza Schnitzel', 'Baked schnitzel topped with rich marinara and bubbling mozzarella, choice of side and salad.', 1749, true, array[]::text[], 210, array[g_substitute, g_platter_side, g_platter_salad], '/images/schnitzelz/pizza-schnitzel.webp'),
    ('Platters', 'Gypsy Schnitzel', 'Zesty roasted bell pepper and onion paprika sauce over golden schnitzel, choice of side and salad.', 1699, true, array[]::text[], 220, array[g_substitute, g_platter_side, g_platter_salad], '/images/schnitzelz/gypsy-schnitzel.webp'),
    ('Platters', 'Marinara Schnitzel', 'Handmade schnitzel simmered with Italian-herb marinara and parmesan, choice of side and salad.', 1699, true, array[]::text[], 230, array[g_substitute, g_platter_side, g_platter_salad], '/images/schnitzelz/marinara-schnitzel.webp'),

  -- APPETIZERS & SPECIALTIES
    ('Appetizers', 'Dry Pork Ribs', 'Bite-sized seasoned pork ribs fried crisp and tossed with coarse salt and cracked black pepper.', 1399, true, array[]::text[], 240, array[g_extras], '/images/schnitzelz/dry-pork-ribs.webp'),
    ('Appetizers', 'Thai Schnitzel Bites', 'Crispy sliced schnitzel strips tossed in sweet chili Thai glaze with toasted sesame and scallions.', 1399, true, array[]::text[], 250, array[g_extras], '/images/schnitzelz/thai-schnitzel-bites.webp'),
    ('Appetizers', 'Poutine Fries', 'Coated crunchy fries topped with real cheese curds and rich brown Bavarian gravy.', 1199, true, array[]::text[], 260, array[g_extras], '/images/schnitzelz/poutine-fries.webp'),
    ('Appetizers', 'Baked Lasagna', 'Oven-baked beef bolognese lasagna layered with mozzarella and served with warm garlic bread.', 1699, true, array[]::text[], 270, array[g_lasagna_addons], '/images/schnitzelz/baked-lasagna.webp'),
    ('Appetizers', 'Chicken Wings', 'Crispy seasoned wings served hot with your choice of dipping sauce.', 1399, true, array[]::text[], 280, array[g_extras], '/images/schnitzelz/chicken-wings.webp'),
    ('Appetizers', 'Chicken Fingers', 'Hand-breaded tender chicken strips served golden with plum or honey mustard dip.', 1399, true, array[]::text[], 290, array[g_extras], '/images/schnitzelz/chicken-fingers.webp'),
    ('Appetizers', 'Calamari', 'Crisp lightly-dusted squid rings served with tzatziki and fresh lemon.', 1449, true, array[]::text[], 300, array[]::uuid[], '/images/schnitzelz/calamari.webp'),
    ('Appetizers', 'Loaded Nachos', 'Crisp tortilla chips baked with blended cheeses, jalapeños, tomatoes, green onion, salsa, and sour cream.', 1499, true, array['V','GF'], 310, array[g_extras], '/images/schnitzelz/nachos.webp'),
    ('Appetizers', 'Goulash Soup', 'Slow-simmered traditional European beef & paprika goulash soup served hot.', 699, true, array[]::text[], 320, array[]::uuid[], '/images/schnitzelz/goulash-soup.webp'),
    ('Appetizers', 'Onion Rings', 'Thick-cut golden battered onion rings fried crunchy.', 1099, true, array['V'], 330, array[]::uuid[], '/images/schnitzelz/onion-rings.webp'),
    ('Appetizers', 'Zucchini Sticks', 'Hand-breaded crispy zucchini spears served with house dip.', 1199, true, array['V'], 340, array[]::uuid[], '/images/schnitzelz/zucchini-sticks.webp'),
    ('Appetizers', 'Deep Fried Mushrooms', 'Golden breaded button mushrooms served piping hot with garlic dip.', 1199, true, array['V'], 350, array[]::uuid[], '/images/schnitzelz/fried-mushrooms.webp'),

  -- BREAKFAST (Served Wed-Sun from 8 AM)
    ('BreakFast', 'Schnitzel & Two Eggs Breakfast', 'Crispy morning schnitzel served with two farm eggs your way, crispy hashbrowns, and buttered toast.', 1599, true, array[]::text[], 360, array[g_breakfast_eggs, g_breakfast_toast], '/images/schnitzelz/vienna-schnitzel.webp'),
    ('BreakFast', 'Breakfast on a Bun', 'Fresh farm egg, melted cheddar, and choice of breakfast meat on a toasted brioche bun.', 1099, true, array[]::text[], 370, array[g_breakfast_eggs], '/images/schnitzelz/schnitzel-burger.webp');
end $$;
