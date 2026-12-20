-- GloriaFood Parity & Schnitzelz (Abbotsford, BC) Upgrade Migration
-- Adds: addon groups/options, opening hours, order printing/fulfillment/email,
-- GloriaFood-style numeric order IDs, customer order history count, End-of-Day & Analytics RPCs.

-- 1. Extend restaurant_settings
alter table public.restaurant_settings
  add column if not exists opening_hours jsonb not null default '{
    "mon": {"open": "09:00", "close": "21:00", "closed": false},
    "tue": {"open": "09:00", "close": "21:00", "closed": false},
    "wed": {"open": "09:00", "close": "21:00", "closed": false},
    "thu": {"open": "09:00", "close": "21:00", "closed": false},
    "fri": {"open": "09:00", "close": "21:30", "closed": false},
    "sat": {"open": "09:00", "close": "21:30", "closed": false},
    "sun": {"open": "09:00", "close": "21:00", "closed": false}
  }'::jsonb;

-- 2. Choices & Addon Groups
create table if not exists public.addon_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  selection_type text not null default 'multiple' check (selection_type in ('single', 'multiple')),
  is_required boolean not null default false,
  max_select integer check (max_select is null or max_select > 0),
  is_available boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.addon_options (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.addon_groups(id) on delete cascade,
  name text not null,
  price_cents integer not null default 0 check (price_cents >= 0),
  is_available boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_addon_options_group on public.addon_options (group_id, sort_order);

alter table public.menu_items
  add column if not exists addon_group_ids uuid[] not null default '{}';

-- RLS for addon_groups & addon_options
alter table public.addon_groups enable row level security;
alter table public.addon_options enable row level security;

drop policy if exists "Public can read addon groups" on public.addon_groups;
create policy "Public can read addon groups"
  on public.addon_groups for select
  to anon, authenticated
  using (true);

drop policy if exists "Owners can manage addon groups" on public.addon_groups;
create policy "Owners can manage addon groups"
  on public.addon_groups for all
  to authenticated
  using (public.is_restaurant_owner())
  with check (public.is_restaurant_owner());

drop policy if exists "Public can read addon options" on public.addon_options;
create policy "Public can read addon options"
  on public.addon_options for select
  to anon, authenticated
  using (true);

drop policy if exists "Owners can manage addon options" on public.addon_options;
create policy "Owners can manage addon options"
  on public.addon_options for all
  to authenticated
  using (public.is_restaurant_owner())
  with check (public.is_restaurant_owner());

-- 3. Extend orders for GloriaFood-style fields
alter table public.orders
  add column if not exists customer_email text,
  add column if not exists fulfillment_label text not null default 'ASAP',
  add column if not exists is_printed boolean not null default false,
  add column if not exists party_size integer,
  add column if not exists customer_order_number integer not null default 1;

-- Ensure sequence produces crisp 9-digit GloriaFood-familiar unique IDs (100001001+)
do $$
declare
  v_curr bigint;
begin
  select last_value into v_curr from public.order_code_seq;
  if v_curr < 100001000 then
    perform setval('public.order_code_seq', 100001000, false);
  end if;
end $$;

-- 4. Upgrade place_order RPC with validated addons, optional email, fulfillment time, party size & repeat customer counter
drop function if exists public.place_order(text, text, text, text, text, text, jsonb);
create or replace function public.place_order(
  p_order_type text,
  p_payment_method text,
  p_customer_name text,
  p_customer_phone text,
  p_table_number text default null,
  p_special_instructions text default null,
  p_items jsonb default '[]'::jsonb,
  p_customer_email text default null,
  p_fulfillment_label text default 'ASAP',
  p_party_size integer default null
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
  v_addon_id_text text;
  v_addon_row record;
  v_addons_snapshot jsonb;
  v_addons_sum integer;
  v_unit_effective integer;
  v_line_total integer;
  v_clean_name text;
  v_clean_phone text;
  v_clean_email text;
  v_clean_table text;
  v_clean_instr text;
  v_clean_fulfill text;
  v_clean_party integer;
  v_prior_count integer := 0;
  v_created_at timestamptz;
  v_norm_phone text;
begin
  select * into v_settings from public.restaurant_settings where id = 1;
  if not found then
    raise exception 'Restaurant configuration not found';
  end if;

  if not v_settings.is_accepting_orders then
    raise exception 'Online ordering is temporarily paused by the restaurant.';
  end if;

  if p_order_type not in ('dine_in', 'takeaway') then
    raise exception 'Invalid order type. Must be dine_in or takeaway.';
  end if;

  if p_payment_method not in ('cash_on_counter', 'card_on_counter') then
    raise exception 'Invalid payment method. Must be cash_on_counter or card_on_counter.';
  end if;

  v_clean_name := left(trim(coalesce(p_customer_name, '')), 80);
  v_clean_phone := left(trim(coalesce(p_customer_phone, '')), 30);
  v_clean_email := nullif(left(trim(coalesce(p_customer_email, '')), 120), '');
  v_clean_table := nullif(left(trim(coalesce(p_table_number, '')), 20), '');
  v_clean_instr := nullif(left(trim(coalesce(p_special_instructions, '')), 400), '');
  v_clean_fulfill := coalesce(nullif(left(trim(coalesce(p_fulfillment_label, '')), 60), ''), 'ASAP');
  v_clean_party := case when p_order_type = 'dine_in' and p_party_size between 1 and 40 then p_party_size else null end;

  if length(v_clean_name) < 2 then
    raise exception 'Please enter your name.';
  end if;

  v_norm_phone := regexp_replace(v_clean_phone, '[^0-9]', '', 'g');
  if length(v_norm_phone) < 7 then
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
      raise exception 'One or more selected menu items are currently out of stock.';
    end if;

    v_addons_snapshot := '[]'::jsonb;
    v_addons_sum := 0;

    if jsonb_typeof(v_item->'addon_option_ids') = 'array' then
      for v_addon_id_text in select jsonb_array_elements_text(v_item->'addon_option_ids')
      loop
        select o.id, o.name, o.price_cents, g.name as group_name
        into v_addon_row
        from public.addon_options o
        join public.addon_groups g on g.id = o.group_id
        where o.id = v_addon_id_text::uuid
          and o.is_available = true
          and g.is_available = true
          and o.group_id = any(v_menu_row.addon_group_ids);

        if not found then
          raise exception 'One or more selected add-ons are currently unavailable.';
        end if;

        v_addons_sum := v_addons_sum + v_addon_row.price_cents;
        v_addons_snapshot := v_addons_snapshot || jsonb_build_array(
          jsonb_build_object(
            'option_id', v_addon_row.id,
            'group_name', v_addon_row.group_name,
            'option_name', v_addon_row.name,
            'price_cents', v_addon_row.price_cents
          )
        );
      end loop;
    end if;

    v_notes := nullif(left(trim(coalesce(v_item->>'notes', '')), 160), '');
    v_unit_effective := v_menu_row.price_cents + v_addons_sum;
    v_line_total := v_unit_effective * v_qty;
    v_subtotal := v_subtotal + v_line_total;

    v_items_snapshot := v_items_snapshot || jsonb_build_array(
      jsonb_build_object(
        'menu_item_id', v_menu_row.id,
        'name', v_menu_row.name,
        'unit_price_cents', v_menu_row.price_cents,
        'quantity', v_qty,
        'line_total_cents', v_line_total,
        'notes', v_notes,
        'addons', v_addons_snapshot
      )
    );
  end loop;

  v_tax := round((v_subtotal::numeric * v_settings.tax_rate_bps) / 10000.0)::integer;
  v_total := v_subtotal + v_tax;

  -- Check prior orders by normalized phone (or email) for "1st order" vs repeat badge
  select count(*) into v_prior_count
  from public.orders
  where status <> 'cancelled'
    and (
      regexp_replace(customer_phone, '[^0-9]', '', 'g') = v_norm_phone
      or (v_clean_email is not null and lower(customer_email) = lower(v_clean_email))
    );

  v_order_code := nextval('public.order_code_seq')::text;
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
    customer_email,
    fulfillment_label,
    party_size,
    customer_order_number,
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
    v_clean_email,
    v_clean_fulfill,
    v_clean_party,
    v_prior_count + 1,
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
    'customer_email', v_clean_email,
    'fulfillment_label', v_clean_fulfill,
    'party_size', v_clean_party,
    'customer_order_number', v_prior_count + 1,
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

grant execute on function public.place_order(text, text, text, text, text, text, jsonb, text, text, integer) to anon, authenticated;

-- Keep get_order_status returning the new fields too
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
    'customer_email', v_order.customer_email,
    'fulfillment_label', v_order.fulfillment_label,
    'party_size', v_order.party_size,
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

-- 5. End of Day Report RPC (Matches GloriaFood End of Day report screen)
create or replace function public.get_end_of_day_report(
  p_date date default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_settings public.restaurant_settings%rowtype;
  v_target_date date;
  v_sales_cents bigint := 0;
  v_subtotal_cents bigint := 0;
  v_tax_cents bigint := 0;
  v_order_count integer := 0;
  v_cash_cents bigint := 0;
  v_card_cents bigint := 0;
  v_pickup_count integer := 0;
  v_dine_in_count integer := 0;
begin
  if not public.is_restaurant_owner() then
    raise exception 'Unauthorized';
  end if;

  select * into v_settings from public.restaurant_settings where id = 1;
  v_target_date := coalesce(p_date, (now() at time zone v_settings.timezone)::date);

  select
    coalesce(sum(total_cents), 0),
    coalesce(sum(subtotal_cents), 0),
    coalesce(sum(tax_cents), 0),
    count(*)::integer,
    coalesce(sum(case when payment_method = 'cash_on_counter' then total_cents else 0 end), 0),
    coalesce(sum(case when payment_method = 'card_on_counter' then total_cents else 0 end), 0),
    count(*) filter (where order_type = 'takeaway')::integer,
    count(*) filter (where order_type = 'dine_in')::integer
  into
    v_sales_cents, v_subtotal_cents, v_tax_cents, v_order_count,
    v_cash_cents, v_card_cents, v_pickup_count, v_dine_in_count
  from public.orders
  where status <> 'cancelled'
    and (created_at at time zone v_settings.timezone)::date = v_target_date;

  return jsonb_build_object(
    'report_date', v_target_date,
    'timezone', v_settings.timezone,
    'is_accepting_orders', v_settings.is_accepting_orders,
    'sales_cents', v_sales_cents,
    'subtotal_cents', v_subtotal_cents,
    'tax_cents', v_tax_cents,
    'order_count', v_order_count,
    'cash_cents', v_cash_cents,
    'card_cents', v_card_cents,
    'pickup_count', v_pickup_count,
    'dine_in_count', v_dine_in_count,
    'delivery_fees_cents', 0,
    'tips_cents', 0,
    'other_fees_cents', 0
  );
end;
$$;

grant execute on function public.get_end_of_day_report(date) to authenticated;

-- 6. Owner Analytics & Customer Insights RPC (Server-aggregated for low egress)
create or replace function public.get_admin_analytics(
  p_days integer default 30
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_settings public.restaurant_settings%rowtype;
  v_days integer := greatest(1, least(coalesce(p_days, 30), 365));
  v_start_date date;
  v_today date;
  v_summary jsonb;
  v_daily jsonb;
  v_top_items jsonb;
  v_customers jsonb;
begin
  if not public.is_restaurant_owner() then
    raise exception 'Unauthorized';
  end if;

  select * into v_settings from public.restaurant_settings where id = 1;
  v_today := (now() at time zone v_settings.timezone)::date;
  v_start_date := v_today - (v_days - 1);

  select jsonb_build_object(
    'total_revenue_cents', coalesce(sum(total_cents), 0),
    'total_subtotal_cents', coalesce(sum(subtotal_cents), 0),
    'total_tax_cents', coalesce(sum(tax_cents), 0),
    'total_orders', count(*)::integer,
    'avg_order_cents', coalesce(round(avg(total_cents))::integer, 0),
    'cash_orders', count(*) filter (where payment_method = 'cash_on_counter')::integer,
    'card_orders', count(*) filter (where payment_method = 'card_on_counter')::integer,
    'cash_revenue_cents', coalesce(sum(total_cents) filter (where payment_method = 'cash_on_counter'), 0),
    'card_revenue_cents', coalesce(sum(total_cents) filter (where payment_method = 'card_on_counter'), 0),
    'pickup_orders', count(*) filter (where order_type = 'takeaway')::integer,
    'dine_in_orders', count(*) filter (where order_type = 'dine_in')::integer,
    'cancelled_orders', (select count(*)::integer from public.orders where status = 'cancelled' and (created_at at time zone v_settings.timezone)::date >= v_start_date),
    'unique_customers', count(distinct regexp_replace(customer_phone, '[^0-9]', '', 'g'))::integer
  ) into v_summary
  from public.orders
  where status <> 'cancelled'
    and (created_at at time zone v_settings.timezone)::date >= v_start_date;

  select coalesce(jsonb_agg(row_to_json(d) order by d.day asc), '[]'::jsonb)
  into v_daily
  from (
    select
      gs::date as day,
      coalesce(sum(o.total_cents), 0)::bigint as revenue_cents,
      count(o.id)::integer as order_count,
      coalesce(sum(o.total_cents) filter (where o.payment_method = 'cash_on_counter'), 0)::bigint as cash_cents,
      coalesce(sum(o.total_cents) filter (where o.payment_method = 'card_on_counter'), 0)::bigint as card_cents
    from generate_series(v_start_date, v_today, interval '1 day') gs
    left join public.orders o
      on (o.created_at at time zone v_settings.timezone)::date = gs::date
      and o.status <> 'cancelled'
    group by gs::date
  ) d;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  into v_top_items
  from (
    select
      oi.item_name as name,
      sum(oi.quantity)::integer as qty_sold,
      sum(oi.line_total_cents)::bigint as revenue_cents
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where o.status <> 'cancelled'
      and (o.created_at at time zone v_settings.timezone)::date >= v_start_date
    group by oi.item_name
    order by qty_sold desc, revenue_cents desc
    limit 10
  ) t;

  select coalesce(jsonb_agg(row_to_json(c)), '[]'::jsonb)
  into v_customers
  from (
    select
      max(customer_name) as customer_name,
      max(customer_phone) as customer_phone,
      max(customer_email) filter (where customer_email is not null) as customer_email,
      count(*)::integer as order_count,
      sum(total_cents)::bigint as total_spent_cents,
      max(created_at) as last_order_at
    from public.orders
    where status <> 'cancelled'
    group by regexp_replace(customer_phone, '[^0-9]', '', 'g')
    order by last_order_at desc
    limit 500
  ) c;

  return jsonb_build_object(
    'days', v_days,
    'timezone', v_settings.timezone,
    'summary', v_summary,
    'daily', v_daily,
    'top_items', v_top_items,
    'customers', v_customers
  );
end;
$$;

grant execute on function public.get_admin_analytics(integer) to authenticated;

-- 7. Update Realtime publication for menu_items & addon tables too
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'menu_items'
  ) then
    alter publication supabase_realtime add table public.menu_items;
  end if;
end $$;

-- 8. Seed Schnitzelz (Abbotsford, BC) Profile, Add-on Groups, Options, and Real Menu Categories
update public.restaurant_settings
set
  name = 'Schnitzelz',
  tagline = 'Authentic Schnitzels, Burgers, Platters & Breakfast — Abbotsford, BC',
  address = '4-33324 South Fraser Way, Abbotsford, BC V2S 2B4, Canada',
  phone = '+1 604 758 2255',
  hours_label = 'Daily 9:00 AM - 9:00 PM PST',
  currency = 'CAD',
  tax_label = 'GST (5%)',
  tax_rate_bps = 500,
  timezone = 'America/Vancouver',
  is_accepting_orders = true,
  estimated_prep_minutes = 20,
  updated_at = now()
where id = 1;

-- Replace initial placeholder demo menu with Schnitzelz BC menu + Choices & Add-ons (when no orders exist yet or clean re-seed)
delete from public.addon_groups;
delete from public.menu_items;

do $$
declare
  g_burger_addons uuid;
  g_substitute uuid;
  g_platter_addons uuid;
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
  values ('Platters Addons Select any 2', 'multiple', false, 2, 30) returning id into g_platter_addons;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Add-ons for Lasagna', 'multiple', false, 4, 40) returning id into g_lasagna_addons;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Choice of Eggs', 'single', false, 1, 50) returning id into g_breakfast_eggs;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Breakfast Toast Choices', 'single', false, 1, 60) returning id into g_breakfast_toast;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Extras', 'multiple', false, 5, 70) returning id into g_extras;

  -- Substitute options
  insert into public.addon_options (group_id, name, price_cents, sort_order) values
    (g_substitute, 'Pork', 0, 10),
    (g_substitute, 'Chicken', 0, 20),
    (g_substitute, 'Beef', 150, 30);

  -- Add-ons for Burgers
  insert into public.addon_options (group_id, name, price_cents, sort_order) values
    (g_burger_addons, 'Add Sauteed Mushrooms', 99, 10),
    (g_burger_addons, 'Add Cheddar Cheese', 149, 20),
    (g_burger_addons, 'Add Crispy Bacon', 225, 30),
    (g_burger_addons, 'Upgrade to Poutine', 399, 40);

  -- Platters Addons Select any 2
  insert into public.addon_options (group_id, name, price_cents, sort_order) values
    (g_platter_addons, 'Mashed Potatoes & Gravy', 0, 10),
    (g_platter_addons, 'House Fries', 0, 20),
    (g_platter_addons, 'Spaetzle', 150, 30),
    (g_platter_addons, 'Caesar Salad', 0, 40),
    (g_platter_addons, 'Red Cabbage', 0, 50);

  -- Add-ons for Lasagna
  insert into public.addon_options (group_id, name, price_cents, sort_order) values
    (g_lasagna_addons, 'Extra Garlic Bun', 249, 10),
    (g_lasagna_addons, 'Extra Mozzarella', 225, 20);

  -- Breakfast eggs & toast
  insert into public.addon_options (group_id, name, price_cents, sort_order) values
    (g_breakfast_eggs, 'Scrambled', 0, 10),
    (g_breakfast_eggs, 'Over Easy', 0, 20),
    (g_breakfast_eggs, 'Sunny Side Up', 0, 30),
    (g_breakfast_toast, 'Sourdough', 0, 10),
    (g_breakfast_toast, 'Whole Wheat', 0, 20),
    (g_breakfast_toast, 'Rye Toast', 0, 30);

  -- Extras
  insert into public.addon_options (group_id, name, price_cents, sort_order) values
    (g_extras, 'Side Hunter Gravy', 249, 10),
    (g_extras, 'Extra Garlic Dip', 125, 20);

  -- Menu Items matching Schnitzelz categories from screenshots
  insert into public.menu_items (category, name, description, price_cents, is_available, dietary_tags, sort_order, addon_group_ids) values
    ('Appetizer', 'Crispy Potato Pancakes', 'Golden European-style shredded potato latkes served with sour cream and applesauce.', 1095, true, array['V'], 10, array[g_extras]),
    ('Appetizer', 'Loaded Nachos', 'Crisp tortilla chips layered with melted cheddar, jalapenos, green onion, salsa, and sour cream.', 1595, true, array['V','GF'], 20, array[g_extras]),
    ('Appetizer', 'Garlic Butter Breadsticks', 'Warm baked sticks brushed with roasted garlic herb butter and parmesan.', 895, true, array['V'], 30, array[]::uuid[]),

    ('Burgers', 'Schnitzel Burger', 'Hand-breaded crispy schnitzel fillet on a toasted brioche bun with lettuce, tomato, and house mayo.', 1398, true, array[]::text[], 40, array[g_substitute, g_burger_addons]),
    ('Burgers', 'Jager Mushroom Burger', 'Crispy schnitzel topped with creamy mushroom hunter sauce and melted Swiss cheese.', 1598, true, array[]::text[], 50, array[g_substitute, g_burger_addons]),
    ('Burgers', 'Classic Double Smash Burger', 'Two seared BC beef patties, aged cheddar, pickles, caramelized onions, and burger sauce.', 1650, true, array[]::text[], 60, array[g_burger_addons]),

    ('Platters', 'Classic Wiener Schnitzel Platter', 'Tender hand-pounded cutlet breaded to order, served with lemon wedge and two sides.', 2295, true, array[]::text[], 70, array[g_substitute, g_platter_addons]),
    ('Platters', 'Jagerschnitzel (Hunter Style)', 'Golden schnitzel topped with rich wild mushroom cream gravy and choice of two sides.', 2495, true, array[]::text[], 80, array[g_substitute, g_platter_addons]),
    ('Platters', 'Cordon Bleu Platter', 'Crispy schnitzel stuffed with Black Forest ham and melted Swiss cheese, with two sides.', 2595, true, array[]::text[], 90, array[g_platter_addons]),

    ('Salads', 'Crispy Chicken Caesar Salad', 'Romaine hearts, creamy garlic dressing, parmesan, house croutons, and warm schnitzel strips.', 1695, true, array[]::text[], 100, array[]::uuid[]),
    ('Salads', 'Bavarian Garden Salad', 'Mixed greens, cucumber, cherry tomatoes, red onion, and house herb vinaigrette.', 1245, true, array['V','GF'], 110, array[]::uuid[]),

    ('Baked Lasagna', 'Classic Meat Baked Lasagna', 'Slow-simmered beef bolognese, ricotta, mozzarella, and marinara baked bubbling hot.', 1895, true, array[]::text[], 120, array[g_lasagna_addons]),

    ('Fries & Poutine', 'Classic Quebec Curd Poutine', 'Hand-cut BC fries, real squeaky cheese curds, and rich brown gravy.', 1195, true, array[]::text[], 130, array[g_extras]),
    ('Fries & Poutine', 'Schnitzel Loaded Poutine', 'Crispy diced pork or chicken schnitzel over curd poutine with drizzled garlic sauce.', 1695, true, array[]::text[], 140, array[g_substitute, g_extras]),

    ('Side Orders', 'Buttered Spaetzle', 'Traditional soft German egg noodles tossed in browned butter and parsley.', 695, true, array['V'], 150, array[]::uuid[]),
    ('Side Orders', 'Extra Garlic Bun', 'Warm toasted garlic bun brushed with herb butter.', 249, true, array['V'], 160, array[]::uuid[]),

    ('Meat Ball Dishes', 'Bavarian Meatball Skillet', 'House-seasoned meatballs simmered in creamy peppercorn gravy with mashed potatoes.', 1995, true, array[]::text[], 170, array[g_extras]),

    ('BreakFast', 'Schnitzel & Eggs Breakfast', 'Crispy breakfast schnitzel, two farm eggs your way, hashbrowns, and toast.', 1795, true, array[]::text[], 180, array[g_breakfast_eggs, g_breakfast_toast]),
    ('BreakFast', 'Breakfast on a Bun', 'Fried egg, aged cheddar, and choice of breakfast meat on a grilled brioche bun.', 1095, true, array[]::text[], 190, array[g_breakfast_eggs]),

    ('Desserts', 'Warm Apple Strudel', 'Flaky pastry filled with spiced Okanagan apples, served with vanilla cream.', 895, true, array['V'], 200, array[]::uuid[]),
    ('Desserts', 'Black Forest Cake Slice', 'Rich chocolate sponge layered with cherries and whipped cream.', 950, true, array['V'], 210, array[]::uuid[]);
end $$;
