-- Maple & Hearth Bistro (Canada) - Zero-Cost Custom Ordering Schema
-- Designed for Supabase Free Tier (ca-central-1)

-- 1. Restaurant Settings (Singleton row id = 1)
create table if not exists public.restaurant_settings (
  id integer primary key default 1 check (id = 1),
  name text not null,
  tagline text not null,
  address text not null,
  phone text not null,
  hours_label text not null default 'Daily 11:00 AM - 10:00 PM EST',
  currency text not null default 'CAD',
  tax_label text not null default 'HST (13%)',
  tax_rate_bps integer not null default 1300 check (tax_rate_bps >= 0 and tax_rate_bps <= 3000),
  timezone text not null default 'America/Toronto',
  is_accepting_orders boolean not null default true,
  estimated_prep_minutes integer not null default 20 check (estimated_prep_minutes between 5 and 120),
  updated_at timestamptz not null default now()
);

-- 2. Menu Items (CAD cents)
create table if not exists public.menu_items (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  name text not null,
  description text not null default '',
  price_cents integer not null check (price_cents >= 0),
  is_available boolean not null default true,
  dietary_tags text[] not null default '{}',
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- 3. Restaurant Owners (maps Supabase Auth user -> owner role)
create table if not exists public.restaurant_owners (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Counter Tablet',
  created_at timestamptz not null default now()
);

-- 4. Sequential human-friendly unique Order ID sequence
create sequence if not exists public.order_code_seq start 1001 increment 1;

-- 5. Orders
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_code text not null unique,
  tracking_token text not null,
  order_type text not null check (order_type in ('dine_in', 'takeaway')),
  table_number text,
  payment_method text not null check (payment_method in ('cash_on_counter', 'card_on_counter')),
  payment_status text not null default 'unpaid_counter' check (payment_status in ('unpaid_counter', 'paid')),
  status text not null default 'pending' check (status in ('pending', 'preparing', 'ready', 'completed', 'cancelled')),
  customer_name text not null,
  customer_phone text not null,
  special_instructions text,
  items_json jsonb not null default '[]'::jsonb,
  subtotal_cents integer not null check (subtotal_cents >= 0),
  tax_cents integer not null check (tax_cents >= 0),
  total_cents integer not null check (total_cents >= 0),
  tax_label text not null default 'HST (13%)',
  estimated_minutes integer,
  cancel_reason text,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  ready_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists idx_orders_status_created on public.orders (status, created_at desc);
create index if not exists idx_orders_created_desc on public.orders (created_at desc);

-- 6. Normalized Order Line Items
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  menu_item_id uuid references public.menu_items(id) on delete set null,
  item_name text not null,
  unit_price_cents integer not null check (unit_price_cents >= 0),
  quantity integer not null check (quantity > 0),
  line_total_cents integer not null check (line_total_cents >= 0),
  notes text
);

create index if not exists idx_order_items_order_id on public.order_items (order_id);

-- 7. Automatic server-side timestamps on order status transitions
create or replace function public.handle_order_status_timestamps()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  if new.status is distinct from old.status then
    if new.status = 'preparing' and new.accepted_at is null then
      new.accepted_at := now();
    elsif new.status = 'ready' and new.ready_at is null then
      new.ready_at := now();
    elsif new.status = 'completed' and new.completed_at is null then
      new.completed_at := now();
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_orders_status_timestamps on public.orders;
create trigger trg_orders_status_timestamps
before update on public.orders
for each row
execute function public.handle_order_status_timestamps();

-- 8. Owner check helper for RLS
create or replace function public.is_restaurant_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.restaurant_owners
    where user_id = auth.uid()
  );
$$;

-- 9. Enable Row Level Security
alter table public.restaurant_settings enable row level security;
alter table public.menu_items enable row level security;
alter table public.restaurant_owners enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

-- Public read access for restaurant info & menu
create policy "Public can read restaurant settings"
  on public.restaurant_settings for select
  to anon, authenticated
  using (true);

create policy "Owners can update restaurant settings"
  on public.restaurant_settings for update
  to authenticated
  using (public.is_restaurant_owner())
  with check (public.is_restaurant_owner());

create policy "Public can read menu items"
  on public.menu_items for select
  to anon, authenticated
  using (true);

create policy "Owners can manage menu items"
  on public.menu_items for all
  to authenticated
  using (public.is_restaurant_owner())
  with check (public.is_restaurant_owner());

create policy "Owners can read own owner record"
  on public.restaurant_owners for select
  to authenticated
  using (user_id = auth.uid());

-- Orders: Strictly restricted to authenticated restaurant owners!
-- Customers place orders via place_order() RPC and track their own order via get_order_status() RPC.
create policy "Owners can view all orders"
  on public.orders for select
  to authenticated
  using (public.is_restaurant_owner());

create policy "Owners can update orders"
  on public.orders for update
  to authenticated
  using (public.is_restaurant_owner())
  with check (public.is_restaurant_owner());

create policy "Owners can view order items"
  on public.order_items for select
  to authenticated
  using (public.is_restaurant_owner());

-- 10. Customer Place Order RPC (Server-validated CAD pricing, atomic order + items, unique Order ID)
create or replace function public.place_order(
  p_order_type text,
  p_payment_method text,
  p_customer_name text,
  p_customer_phone text,
  p_table_number text default null,
  p_special_instructions text default null,
  p_items jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_settings public.restaurant_settings%rowtype;
  v_order_id uuid;
  v_order_code text;
  v_tracking_token text;
  v_subtotal integer := 0;
  v_tax integer := 0;
  v_total integer := 0;
  v_items_snapshot jsonb := '[]'::jsonb;
  v_item jsonb;
  v_menu_row public.menu_items%rowtype;
  v_qty integer;
  v_notes text;
  v_line_total integer;
  v_clean_name text;
  v_clean_phone text;
  v_clean_table text;
  v_clean_instr text;
  v_created_at timestamptz;
begin
  select * into v_settings from public.restaurant_settings where id = 1;
  if not found then
    raise exception 'Restaurant configuration not found';
  end if;

  if not v_settings.is_accepting_orders then
    raise exception 'The restaurant is temporarily paused and not accepting new orders right now.';
  end if;

  if p_order_type not in ('dine_in', 'takeaway') then
    raise exception 'Invalid order type. Must be dine_in or takeaway.';
  end if;

  if p_payment_method not in ('cash_on_counter', 'card_on_counter') then
    raise exception 'Invalid payment method. Must be cash_on_counter or card_on_counter.';
  end if;

  v_clean_name := left(trim(coalesce(p_customer_name, '')), 80);
  v_clean_phone := left(trim(coalesce(p_customer_phone, '')), 30);
  v_clean_table := nullif(left(trim(coalesce(p_table_number, '')), 20), '');
  v_clean_instr := nullif(left(trim(coalesce(p_special_instructions, '')), 400), '');

  if length(v_clean_name) < 2 then
    raise exception 'Please enter your name.';
  end if;

  if length(regexp_replace(v_clean_phone, '[^0-9]', '', 'g')) < 7 then
    raise exception 'Please enter a valid Canadian phone number.';
  end if;

  if p_order_type = 'takeaway' then
    v_clean_table := null;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Your cart is empty.';
  end if;

  if jsonb_array_length(p_items) > 40 then
    raise exception 'Too many distinct items in a single order.';
  end if;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := coalesce((v_item->>'quantity')::integer, 0);
    if v_qty < 1 or v_qty > 50 then
      raise exception 'Item quantity must be between 1 and 50.';
    end if;

    select * into v_menu_row
    from public.menu_items
    where id = (v_item->>'menu_item_id')::uuid
      and is_available = true;

    if not found then
      raise exception 'One or more selected menu items are currently unavailable.';
    end if;

    v_notes := nullif(left(trim(coalesce(v_item->>'notes', '')), 160), '');
    v_line_total := v_menu_row.price_cents * v_qty;
    v_subtotal := v_subtotal + v_line_total;

    v_items_snapshot := v_items_snapshot || jsonb_build_array(
      jsonb_build_object(
        'menu_item_id', v_menu_row.id,
        'name', v_menu_row.name,
        'unit_price_cents', v_menu_row.price_cents,
        'quantity', v_qty,
        'line_total_cents', v_line_total,
        'notes', v_notes
      )
    );
  end loop;

  v_tax := round((v_subtotal::numeric * v_settings.tax_rate_bps) / 10000.0)::integer;
  v_total := v_subtotal + v_tax;

  v_order_code := 'MH-' || nextval('public.order_code_seq')::text;
  v_tracking_token := substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);

  insert into public.orders (
    order_code,
    tracking_token,
    order_type,
    table_number,
    payment_method,
    payment_status,
    status,
    customer_name,
    customer_phone,
    special_instructions,
    items_json,
    subtotal_cents,
    tax_cents,
    total_cents,
    tax_label,
    estimated_minutes
  ) values (
    v_order_code,
    v_tracking_token,
    p_order_type,
    v_clean_table,
    p_payment_method,
    'unpaid_counter',
    'pending',
    v_clean_name,
    v_clean_phone,
    v_clean_instr,
    v_items_snapshot,
    v_subtotal,
    v_tax,
    v_total,
    v_settings.tax_label,
    v_settings.estimated_prep_minutes
  )
  returning id, created_at into v_order_id, v_created_at;

  insert into public.order_items (
    order_id,
    menu_item_id,
    item_name,
    unit_price_cents,
    quantity,
    line_total_cents,
    notes
  )
  select
    v_order_id,
    (elem->>'menu_item_id')::uuid,
    elem->>'name',
    (elem->>'unit_price_cents')::integer,
    (elem->>'quantity')::integer,
    (elem->>'line_total_cents')::integer,
    elem->>'notes'
  from jsonb_array_elements(v_items_snapshot) as elem;

  return jsonb_build_object(
    'id', v_order_id,
    'order_code', v_order_code,
    'tracking_token', v_tracking_token,
    'order_type', p_order_type,
    'table_number', v_clean_table,
    'payment_method', p_payment_method,
    'payment_status', 'unpaid_counter',
    'status', 'pending',
    'customer_name', v_clean_name,
    'special_instructions', v_clean_instr,
    'items', v_items_snapshot,
    'subtotal_cents', v_subtotal,
    'tax_cents', v_tax,
    'total_cents', v_total,
    'tax_label', v_settings.tax_label,
    'estimated_minutes', v_settings.estimated_prep_minutes,
    'created_at', v_created_at
  );
end;
$$;

grant execute on function public.place_order(text, text, text, text, text, text, jsonb) to anon, authenticated;

-- 11. Customer Order Status Tracker RPC (Scoped by secret tracking_token)
create or replace function public.get_order_status(
  p_order_code text,
  p_tracking_token text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  select * into v_order
  from public.orders
  where order_code = trim(p_order_code)
    and tracking_token = trim(p_tracking_token);

  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'id', v_order.id,
    'order_code', v_order.order_code,
    'order_type', v_order.order_type,
    'table_number', v_order.table_number,
    'payment_method', v_order.payment_method,
    'payment_status', v_order.payment_status,
    'status', v_order.status,
    'customer_name', v_order.customer_name,
    'special_instructions', v_order.special_instructions,
    'items', v_order.items_json,
    'subtotal_cents', v_order.subtotal_cents,
    'tax_cents', v_order.tax_cents,
    'total_cents', v_order.total_cents,
    'tax_label', v_order.tax_label,
    'estimated_minutes', v_order.estimated_minutes,
    'cancel_reason', v_order.cancel_reason,
    'created_at', v_order.created_at,
    'accepted_at', v_order.accepted_at,
    'ready_at', v_order.ready_at,
    'completed_at', v_order.completed_at
  );
end;
$$;

grant execute on function public.get_order_status(text, text) to anon, authenticated;

-- 12. Enable Supabase Realtime on orders & restaurant_settings
alter table public.orders replica identity full;
alter table public.restaurant_settings replica identity full;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'restaurant_settings'
  ) then
    alter publication supabase_realtime add table public.restaurant_settings;
  end if;
end $$;

-- 13. Seed Canadian Restaurant Settings & Sample Menu (Maple & Hearth Bistro, Toronto ON)
insert into public.restaurant_settings (
  id, name, tagline, address, phone, hours_label, currency, tax_label, tax_rate_bps, timezone, is_accepting_orders, estimated_prep_minutes
) values (
  1,
  'Maple & Hearth Bistro',
  'Fresh Canadian Kitchen — Dine-In & Counter Pickup',
  '214 King St W, Toronto, ON M5H 1K4',
  '+1 (416) 555-0194',
  'Daily 11:00 AM - 10:00 PM EST',
  'CAD',
  'HST (13%)',
  1300,
  'America/Toronto',
  true,
  20
)
on conflict (id) do nothing;

insert into public.menu_items (category, name, description, price_cents, is_available, dietary_tags, sort_order)
select * from (values
  ('Starters', 'Crispy Calamari & Lemon Aioli', 'Lightly dusted Atlantic squid rings with charred lemon and herb garlic dip.', 1495, true, array[]::text[], 10),
  ('Starters', 'Ontario Garlic Butter Flatbread', 'Wood-fired flatbread brushed with roasted garlic butter, sea salt, and aged cheddar.', 1150, true, array['V'], 20),
  ('Starters', 'Roasted Tomato & Basil Bisque', 'Creamy vine-ripened tomato soup served with warm sourdough crostini.', 995, true, array['V'], 30),

  ('Poutine & Handhelds', 'Classic Quebec Curd Poutine', 'Hand-cut Yukon Gold fries, fresh St-Albert squeaky cheese curds, rich beef gravy.', 1395, true, array[]::text[], 40),
  ('Poutine & Handhelds', 'Maple Bacon Smash Burger', 'Double Ontario beef patties, aged white cheddar, maple-glazed bacon, brioche bun, fries.', 1995, true, array[]::text[], 50),
  ('Poutine & Handhelds', 'Crispy Buttermilk Chicken Sandwich', 'Crunchy spiced chicken breast, dill pickle slaw, smoky honey mustard, toasted brioche.', 1850, true, array[]::text[], 60),
  ('Poutine & Handhelds', 'Portobello & Halloumi Melt', 'Grilled portobello, seared halloumi, caramelized onions, herb aioli on focaccia.', 1750, true, array['V'], 70),

  ('Mains', 'Cedar-Plank Atlantic Salmon', 'Maple-mustard glazed salmon fillet, wild rice pilaf, roasted seasonal vegetables.', 2795, true, array['GF'], 80),
  ('Mains', 'AAA Canadian Sirloin (8 oz)', 'Charbroiled Ontario sirloin, garlic mashed potatoes, peppercorn jus.', 3195, true, array['GF'], 90),
  ('Mains', 'Wild Mushroom Truffle Rigatoni', 'Cremini & oyster mushrooms, parmesan cream, cracked black pepper, fresh parsley.', 2250, true, array['V'], 100),

  ('Sides', 'Truffle Parmesan Fries', 'Crispy hand-cut fries tossed with grated parmesan and white truffle oil.', 895, true, array['V','GF'], 110),
  ('Sides', 'Caesar Salad', 'Crisp romaine, house garlic dressing, crispy prosciutto crumble, shaved asiago.', 1095, true, array[]::text[], 120),

  ('Drinks & Desserts', 'Ontario Maple Butter Tart', 'Flaky pastry filled with warm Quebec maple caramel and toasted pecans.', 795, true, array['V'], 130),
  ('Drinks & Desserts', 'Muskoka Craft Ginger Beer', 'Chilled small-batch Canadian ginger soda over crushed ice with lime.', 495, true, array['V','GF'], 140),
  ('Drinks & Desserts', 'Iced Maple Latte', 'Double espresso shaken with oat milk and pure Canadian Grade A maple syrup.', 625, true, array['V','GF'], 150)
) as v(category, name, description, price_cents, is_available, dietary_tags, sort_order)
where not exists (select 1 from public.menu_items);
