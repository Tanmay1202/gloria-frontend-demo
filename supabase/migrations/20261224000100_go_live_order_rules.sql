-- Go-live: paid extras match the printed menu, and every order is checked on the server.

-- 1. Paid extras ----------------------------------------------------------------------------
do $$
declare
  v_protein uuid;
  v_burger uuid;
  v_extra uuid;
  v_swap uuid;
begin
  select id into v_protein from public.addon_groups where name = 'Select Your Protein';
  select id into v_burger from public.addon_groups where name = 'Add-Ons for Burgers';

  -- "Extra Schnitzel" is added on top of the chosen meat; it does not replace it.
  if v_protein is not null
     and not exists (select 1 from public.addon_groups where name = 'Extra Schnitzel') then
    insert into public.addon_groups (name, selection_type, is_required, max_select, is_available, sort_order)
    select 'Extra Schnitzel', 'single', false, 1, true, sort_order + 1
    from public.addon_groups where id = v_protein
    returning id into v_extra;

    update public.addon_options set group_id = v_extra
    where group_id = v_protein and name ilike 'Extra Schnitzel%';

    update public.addon_options set name = 'Substitute with Turkey'
    where group_id = v_protein and name = 'Turkey';

    update public.addon_groups set is_required = true where id = v_protein;

    update public.menu_items m
    set addon_group_ids = (
      select array_agg(x.gid order by u.ord, x.pos)
      from unnest(m.addon_group_ids) with ordinality u(gid, ord)
      cross join lateral (
        select u.gid as gid, 0 as pos
        union all
        select v_extra, 1 where u.gid = v_protein
      ) x
    )
    where v_protein = any(m.addon_group_ids);
  end if;

  -- One side of fries can only be swapped once.
  if v_burger is not null
     and not exists (select 1 from public.addon_groups where name = 'Swap Your Fries') then
    insert into public.addon_groups (name, selection_type, is_required, max_select, is_available, sort_order)
    select 'Swap Your Fries', 'single', false, 1, true, sort_order + 1
    from public.addon_groups where id = v_burger
    returning id into v_swap;

    update public.addon_options set group_id = v_swap
    where group_id = v_burger and name ilike 'Substitute Fries%';

    update public.addon_groups set max_select = 5 where id = v_burger;

    update public.menu_items
    set addon_group_ids = array_append(addon_group_ids, v_swap)
    where v_burger = any(addon_group_ids);
  end if;
end $$;

-- The printed menu makes no gluten-free claims, so none are shown until the kitchen confirms them.
update public.menu_items
set dietary_tags = array_remove(dietary_tags, 'GF')
where 'GF' = any(dietary_tags);

-- 2. Opening hours --------------------------------------------------------------------------
create or replace function public.is_store_open(p_hours jsonb, p_timezone text, p_at timestamptz default now())
returns boolean
language plpgsql
stable
set search_path = public
as $$
declare
  v_local timestamp := p_at at time zone coalesce(p_timezone, 'America/Vancouver');
  v_now time := v_local::time;
  v_today jsonb := p_hours -> lower(to_char(v_local, 'dy'));
  v_yesterday jsonb := p_hours -> lower(to_char(v_local - interval '1 day', 'dy'));
  v_open time;
  v_close time;
begin
  -- Shift that started yesterday and runs past midnight
  if v_yesterday is not null and not coalesce((v_yesterday->>'closed')::boolean, false) then
    v_open := (v_yesterday->>'open')::time;
    v_close := (v_yesterday->>'close')::time;
    if v_close < v_open and v_now < v_close then
      return true;
    end if;
  end if;

  if v_today is null then
    return true;
  end if;
  if coalesce((v_today->>'closed')::boolean, false) then
    return false;
  end if;

  v_open := (v_today->>'open')::time;
  v_close := (v_today->>'close')::time;
  if v_open is null or v_close is null or v_open = v_close then
    return true;
  end if;
  if v_close < v_open then
    return v_now >= v_open;
  end if;
  return v_now >= v_open and v_now < v_close;
end;
$$;

-- Returns the reason a requested pickup, seating or delivery time cannot be used, or null.
create or replace function public.fulfillment_problem(
  p_label text, p_hours jsonb, p_timezone text, p_at timestamptz default now()
)
returns text
language plpgsql
stable
set search_path = public
as $$
declare
  v_local timestamp := p_at at time zone coalesce(p_timezone, 'America/Vancouver');
  v_parts text[];
  v_wanted time;
begin
  if coalesce(trim(p_label), '') = '' or p_label ilike 'ASAP%' then
    return null;
  end if;

  v_parts := regexp_match(p_label, '^Today - (0[1-9]|1[0-2]):([0-5][0-9])(AM|PM)$');
  if v_parts is null then
    return 'Please choose a pickup time from the list.';
  end if;
  v_wanted := to_timestamp(v_parts[1] || ':' || v_parts[2] || v_parts[3], 'HH12:MIAM')::time;

  -- A few minutes of grace for someone finishing checkout
  if v_wanted < v_local::time - interval '5 minutes' and v_local::time > time '00:05' then
    return 'The time you picked has passed. Please choose a new time.';
  end if;

  -- The closing minute itself is allowed: the food is collected as the doors close
  if not public.is_store_open(
    p_hours, p_timezone,
    (v_local::date + v_wanted - interval '1 minute') at time zone coalesce(p_timezone, 'America/Vancouver')
  ) then
    return 'We are closed at that time. Please choose an earlier time.';
  end if;
  return null;
end;
$$;

-- 3. Add-on rules ---------------------------------------------------------------------------
create or replace function public.check_order_choices(p_items jsonb)
returns void
language plpgsql
stable
set search_path = public
as $$
declare
  v_item jsonb;
  v_menu public.menu_items%rowtype;
  v_picked uuid[];
  v_group record;
  v_limit integer;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    return; -- place_order_core reports an empty or malformed cart
  end if;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    select * into v_menu from public.menu_items where id = (v_item->>'menu_item_id')::uuid;
    continue when not found;

    v_picked := '{}';
    if jsonb_typeof(v_item->'addon_option_ids') = 'array' then
      select coalesce(array_agg(value::uuid), '{}') into v_picked
      from jsonb_array_elements_text(v_item->'addon_option_ids');
    end if;

    if cardinality(v_picked) <> (select count(distinct x) from unnest(v_picked) x) then
      raise exception '%: the same option twice cannot be added. Please choose again.', v_menu.name;
    end if;

    for v_group in
      select g.name, g.selection_type, g.is_required, g.max_select,
             count(o.id) as offered,
             count(o.id) filter (where o.id = any(v_picked)) as picked
      from public.addon_groups g
      join public.addon_options o on o.group_id = g.id and o.is_available
      where g.id = any(v_menu.addon_group_ids) and g.is_available
      group by g.id
    loop
      if v_group.is_required and v_group.picked = 0 then
        raise exception '%: please choose an option for "%".', v_menu.name, v_group.name;
      end if;
      v_limit := case when v_group.selection_type = 'single' then 1 else v_group.max_select end;
      if v_limit is not null and v_group.picked > v_limit then
        raise exception '%: you can only choose % for "%".', v_menu.name, v_limit, v_group.name;
      end if;
    end loop;
  end loop;
end;
$$;

-- 4. Order entry point ----------------------------------------------------------------------
alter table public.orders add column if not exists client_request_id uuid;
create unique index if not exists idx_orders_client_request
  on public.orders (client_request_id) where client_request_id is not null;
create index if not exists idx_orders_updated on public.orders (updated_at);

-- The existing pricing and saving logic stays as it is, but can no longer be called directly.
do $$
begin
  if not exists (
    select 1 from pg_proc where proname = 'place_order_core' and pronamespace = 'public'::regnamespace
  ) then
    alter function public.place_order(
      text, text, text, text, text, text, jsonb, text, text, integer, text, uuid, text, text
    ) rename to place_order_core;
  end if;
end $$;

revoke all on function public.place_order_core(
  text, text, text, text, text, text, jsonb, text, text, integer, text, uuid, text, text
) from public, anon, authenticated;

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
  p_party_size integer default null,
  p_promo_code text default null,
  p_offer_id uuid default null,
  p_delivery_address text default null,
  p_delivery_instructions text default null,
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_settings public.restaurant_settings%rowtype;
  v_existing public.orders%rowtype;
  v_phone text := regexp_replace(coalesce(p_customer_phone, ''), '[^0-9]', '', 'g');
  v_problem text;
  v_result jsonb;
begin
  -- A retry after a dropped connection returns the order that was already saved.
  if p_client_request_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_client_request_id::text, 0));
    select * into v_existing from public.orders where client_request_id = p_client_request_id;
    if found then
      return public.get_order_status(v_existing.order_code, v_existing.tracking_token)
        || jsonb_build_object('tracking_token', v_existing.tracking_token);
    end if;
  end if;

  select * into v_settings from public.restaurant_settings where id = 1;

  if v_settings.is_accepting_orders
     and not public.is_store_open(v_settings.opening_hours, v_settings.timezone) then
    raise exception 'We are closed right now. Please order during opening hours or call %.', v_settings.phone;
  end if;

  v_problem := public.fulfillment_problem(p_fulfillment_label, v_settings.opening_hours, v_settings.timezone);
  if v_problem is not null then
    raise exception '%', v_problem;
  end if;

  if length(v_phone) not between 10 and 15 then
    raise exception 'Please enter a full 10-digit phone number so we can reach you about your order.';
  end if;

  -- Ordering needs no account, so limit how fast one number, or everyone together, can fill the kitchen.
  perform pg_advisory_xact_lock(hashtextextended('phone:' || v_phone, 0));
  if (
    select count(*) from public.orders
    where created_at > now() - interval '15 minutes'
      and regexp_replace(customer_phone, '[^0-9]', '', 'g') = v_phone
  ) >= 4 then
    raise exception 'You have placed several orders in the last few minutes. Please call % to add more.', v_settings.phone;
  end if;
  if (select count(*) from public.orders where created_at > now() - interval '10 minutes') >= 40 then
    raise exception 'We are very busy right now. Please try again in a few minutes or call %.', v_settings.phone;
  end if;

  perform public.check_order_choices(p_items);

  v_result := public.place_order_core(
    p_order_type, p_payment_method, p_customer_name, p_customer_phone, p_table_number,
    p_special_instructions, p_items, p_customer_email, p_fulfillment_label, p_party_size,
    p_promo_code, p_offer_id, p_delivery_address, p_delivery_instructions
  );

  if p_client_request_id is not null then
    update public.orders set client_request_id = p_client_request_id where id = (v_result->>'id')::uuid;
  end if;

  return v_result;
end;
$$;

revoke all on function public.check_order_choices(jsonb) from public, anon, authenticated;
grant execute on function public.place_order(
  text, text, text, text, text, text, jsonb, text, text, integer, text, uuid, text, text, uuid
) to anon, authenticated;

-- Tell the API layer about the new function signature straight away.
notify pgrst, 'reload schema';
