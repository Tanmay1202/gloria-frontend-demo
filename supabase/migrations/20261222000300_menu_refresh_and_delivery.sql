-- Full Printed Menu Update (Burgers, Platters, Salads, Baked Lasagna, Appetizers, Kids Meal, Desserts, Drinks)
-- + Full Delivery Order Type Support across Settings, Orders, Offers, Place Order, Tracking & EOD/Analytics RPCs.

-- 1. Extend restaurant_settings for Delivery controls
alter table public.restaurant_settings
  add column if not exists delivery_enabled boolean not null default true,
  add column if not exists delivery_fee_cents integer not null default 499 check (delivery_fee_cents >= 0),
  add column if not exists delivery_min_order_cents integer not null default 2000 check (delivery_min_order_cents >= 0),
  add column if not exists free_delivery_above_cents integer check (free_delivery_above_cents is null or free_delivery_above_cents >= 0);

update public.restaurant_settings
set
  name = 'Schnitzelz',
  tagline = 'Real Handmade Schnitzels & Burgers · Dine In · Take Out · Delivery',
  address = 'Unit 4, 33324 South Fraser Way, Abbotsford, BC V2S 2B4, Canada',
  phone = '+1 604-758-2255',
  updated_at = now()
where id = 1;

-- 2. Extend orders & offers constraints to allow 'delivery'
do $$
declare
  v_cname text;
begin
  for v_cname in
    select conname
    from pg_constraint
    where conrelid = 'public.orders'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%order_type%'
  loop
    execute format('alter table public.orders drop constraint %I', v_cname);
  end loop;
end $$;

alter table public.orders
  add constraint orders_order_type_check check (order_type in ('dine_in', 'takeaway', 'delivery'));

alter table public.orders
  add column if not exists delivery_address text,
  add column if not exists delivery_instructions text,
  add column if not exists delivery_fee_cents integer not null default 0 check (delivery_fee_cents >= 0);

do $$
declare
  v_cname text;
begin
  for v_cname in
    select conname
    from pg_constraint
    where conrelid = 'public.offers'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%eligible_order_type%'
  loop
    execute format('alter table public.offers drop constraint %I', v_cname);
  end loop;
end $$;

alter table public.offers
  add constraint offers_eligible_order_type_check check (eligible_order_type in ('all', 'takeaway', 'dine_in', 'delivery'));

-- 3. Update check_customer_offers for delivery eligibility label
create or replace function public.check_customer_offers(
  p_phone text default null,
  p_email text default null,
  p_subtotal_cents integer default 0,
  p_order_type text default 'takeaway',
  p_promo_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_settings public.restaurant_settings%rowtype;
  v_phone_key text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_clean_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_clean_code text := nullif(upper(trim(coalesce(p_promo_code, ''))), '');
  v_today_day text;
  v_prior_non_cancelled integer := 0;
  v_prior_completed integer := 0;
  v_offer record;
  v_qualifying integer := 0;
  v_redemptions integer := 0;
  v_unlocked_cycles integer := 0;
  v_eligible boolean;
  v_reason text;
  v_benefit_cents integer;
  v_reward_name text;
  v_reward_price integer;
  v_reward_avail boolean;
  v_offers_list jsonb := '[]'::jsonb;
  v_best_offer jsonb := null;
  v_best_benefit integer := -1;
  v_code_error text := null;
begin
  select * into v_settings from public.restaurant_settings where id = 1;
  v_today_day := trim(lower(to_char(now() at time zone coalesce(v_settings.timezone, 'America/Vancouver'), 'dy')));

  if length(v_phone_key) >= 7 or v_clean_email is not null then
    select
      count(*) filter (where status <> 'cancelled'),
      count(*) filter (where status = 'completed')
    into v_prior_non_cancelled, v_prior_completed
    from public.orders
    where (length(v_phone_key) >= 7 and regexp_replace(customer_phone, '[^0-9]', '', 'g') = v_phone_key)
       or (v_clean_email is not null and lower(customer_email) = v_clean_email);
  end if;

  for v_offer in
    select *
    from public.offers
    where is_active = true
    order by priority asc, created_at asc
  loop
    if v_offer.starts_at is not null and now() < v_offer.starts_at then
      continue;
    end if;
    if v_offer.ends_at is not null and now() > v_offer.ends_at then
      continue;
    end if;
    if v_offer.max_total_redemptions is not null and v_offer.total_redemptions >= v_offer.max_total_redemptions then
      continue;
    end if;
    if not (v_today_day = any(v_offer.valid_days)) then
      continue;
    end if;

    v_eligible := true;
    v_reason := null;
    v_benefit_cents := 0;
    v_reward_name := null;
    v_reward_price := 0;
    v_reward_avail := false;

    if v_offer.eligible_order_type <> 'all' and p_order_type <> v_offer.eligible_order_type then
      v_eligible := false;
      v_reason := case
        when v_offer.eligible_order_type = 'dine_in' then 'Dine-In orders only'
        when v_offer.eligible_order_type = 'delivery' then 'Delivery orders only'
        else 'Pickup orders only'
      end;
    end if;

    if v_eligible and p_subtotal_cents < v_offer.min_subtotal_cents then
      v_eligible := false;
      v_reason := format('Add $%s more to unlock (min $%s)',
        to_char((v_offer.min_subtotal_cents - p_subtotal_cents) / 100.0, 'FM999990.00'),
        to_char(v_offer.min_subtotal_cents / 100.0, 'FM999990.00'));
    end if;

    v_qualifying := case when v_offer.count_completed_only then v_prior_completed else v_prior_non_cancelled end;
    v_redemptions := 0;
    if length(v_phone_key) >= 7 then
      select count(*) into v_redemptions
      from public.offer_redemptions
      where offer_id = v_offer.id and phone_key = v_phone_key;
    end if;

    if v_offer.rule_type = 'first_order' then
      if length(v_phone_key) < 7 and v_clean_email is null then
        v_eligible := false;
        v_reason := 'Enter phone to verify 1st-order eligibility';
      elsif v_prior_non_cancelled > 0 or v_redemptions > 0 then
        v_eligible := false;
        v_reason := 'First-time guests only';
      end if;
    elsif v_offer.rule_type = 'loyalty_milestone' then
      if length(v_phone_key) < 7 then
        v_eligible := false;
        v_reason := format('Enter phone to check loyalty stamps (0/%s)', greatest(1, v_offer.required_prior_orders));
      else
        v_unlocked_cycles := floor(v_qualifying::numeric / greatest(1, v_offer.required_prior_orders))::integer;
        if not v_offer.is_recurring then
          v_unlocked_cycles := least(1, v_unlocked_cycles);
        end if;
        if v_unlocked_cycles <= v_redemptions then
          v_eligible := false;
          if not v_offer.is_recurring and v_redemptions >= 1 then
            v_reason := 'Already redeemed';
          else
            v_reason := format('Stamp %s of %s complete — %s more order(s) to unlock',
              mod(v_qualifying, greatest(1, v_offer.required_prior_orders)),
              v_offer.required_prior_orders,
              greatest(1, v_offer.required_prior_orders) - mod(v_qualifying, greatest(1, v_offer.required_prior_orders)));
          end if;
        end if;
      end if;
    end if;

    if v_offer.reward_type = 'free_item' and v_offer.reward_menu_item_id is not null then
      select name, price_cents, is_available
      into v_reward_name, v_reward_price, v_reward_avail
      from public.menu_items
      where id = v_offer.reward_menu_item_id;

      if found and v_reward_avail then
        v_benefit_cents := v_reward_price;
      else
        v_eligible := false;
        v_reason := 'Reward item currently unavailable';
      end if;
    elsif v_offer.reward_type = 'pct_discount' then
      v_benefit_cents := round((greatest(0, p_subtotal_cents)::numeric * v_offer.discount_pct) / 100.0)::integer;
      if v_offer.max_discount_cents is not null then
        v_benefit_cents := least(v_benefit_cents, v_offer.max_discount_cents);
      end if;
      v_benefit_cents := least(v_benefit_cents, greatest(0, p_subtotal_cents));
    elsif v_offer.reward_type = 'fixed_discount' then
      v_benefit_cents := least(v_offer.discount_cents, greatest(0, p_subtotal_cents));
    end if;

    if v_offer.activation_mode = 'code' then
      if v_clean_code is null or upper(coalesce(v_offer.promo_code, '')) <> v_clean_code then
        if v_offer.rule_type <> 'loyalty_milestone' then
          continue;
        end if;
      elsif not v_eligible then
        v_code_error := coalesce(v_reason, 'Promo code requirements not met');
      end if;
    end if;

    v_offers_list := v_offers_list || jsonb_build_array(
      jsonb_build_object(
        'id', v_offer.id,
        'title', v_offer.title,
        'badge_text', v_offer.badge_text,
        'description', v_offer.description,
        'rule_type', v_offer.rule_type,
        'activation_mode', v_offer.activation_mode,
        'promo_code', v_offer.promo_code,
        'reward_type', v_offer.reward_type,
        'discount_pct', v_offer.discount_pct,
        'discount_cents', case when v_offer.reward_type = 'free_item' then 0 else v_benefit_cents end,
        'benefit_value_cents', v_benefit_cents,
        'reward_menu_item_id', v_offer.reward_menu_item_id,
        'reward_item_name', coalesce(v_reward_name, v_offer.reward_item_name),
        'required_prior_orders', v_offer.required_prior_orders,
        'qualifying_orders', v_qualifying,
        'redemptions', v_redemptions,
        'eligible', v_eligible and (v_offer.activation_mode = 'auto' or (v_clean_code is not null and upper(coalesce(v_offer.promo_code, '')) = v_clean_code)),
        'reason', v_reason
      )
    );

    if v_eligible and (
      v_offer.activation_mode = 'auto'
      or (v_clean_code is not null and upper(coalesce(v_offer.promo_code, '')) = v_clean_code)
    ) then
      if v_clean_code is not null and upper(coalesce(v_offer.promo_code, '')) = v_clean_code then
        v_best_offer := jsonb_build_object(
          'id', v_offer.id,
          'title', v_offer.title,
          'badge_text', v_offer.badge_text,
          'rule_type', v_offer.rule_type,
          'promo_code', v_offer.promo_code,
          'reward_type', v_offer.reward_type,
          'discount_cents', case when v_offer.reward_type = 'free_item' then 0 else v_benefit_cents end,
          'benefit_value_cents', v_benefit_cents,
          'reward_menu_item_id', v_offer.reward_menu_item_id,
          'reward_item_name', coalesce(v_reward_name, v_offer.reward_item_name)
        );
        v_best_benefit := 999999999;
      elsif v_benefit_cents > v_best_benefit then
        v_best_benefit := v_benefit_cents;
        v_best_offer := jsonb_build_object(
          'id', v_offer.id,
          'title', v_offer.title,
          'badge_text', v_offer.badge_text,
          'rule_type', v_offer.rule_type,
          'promo_code', v_offer.promo_code,
          'reward_type', v_offer.reward_type,
          'discount_cents', case when v_offer.reward_type = 'free_item' then 0 else v_benefit_cents end,
          'benefit_value_cents', v_benefit_cents,
          'reward_menu_item_id', v_offer.reward_menu_item_id,
          'reward_item_name', coalesce(v_reward_name, v_offer.reward_item_name)
        );
      end if;
    end if;
  end loop;

  if v_clean_code is not null and v_code_error is null and (v_best_offer is null or coalesce(v_best_offer->>'promo_code', '') <> v_clean_code) then
    if not exists (select 1 from public.offers where is_active = true and activation_mode = 'code' and upper(promo_code) = v_clean_code) then
      v_code_error := format('Promo code "%s" not found or expired.', v_clean_code);
    end if;
  end if;

  return jsonb_build_object(
    'prior_non_cancelled_orders', v_prior_non_cancelled,
    'prior_completed_orders', v_prior_completed,
    'best_offer', v_best_offer,
    'code_error', v_code_error,
    'offers', v_offers_list
  );
end;
$$;

-- 4. Upgrade place_order RPC with Delivery address, notes, min order, free-delivery threshold & fee calculation
drop function if exists public.place_order(text, text, text, text, text, text, jsonb, text, text, integer, text, uuid);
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
  p_delivery_instructions text default null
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
  v_discount integer := 0;
  v_discounted_subtotal integer := 0;
  v_delivery_fee integer := 0;
  v_taxable integer := 0;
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
  v_clean_code text;
  v_clean_address text;
  v_clean_deliv_notes text;
  v_prior_count integer := 0;
  v_created_at timestamptz;
  v_norm_phone text;
  v_offer_eval jsonb;
  v_selected_offer jsonb := null;
  v_applied_offer_id uuid := null;
  v_applied_offer_title text := null;
  v_applied_code text := null;
  v_reward_item_id uuid := null;
  v_reward_item_name text := null;
begin
  select * into v_settings from public.restaurant_settings where id = 1;
  if not found then
    raise exception 'Restaurant configuration not found';
  end if;

  if not v_settings.is_accepting_orders then
    raise exception 'Online ordering is temporarily paused by the restaurant.';
  end if;

  if p_order_type not in ('dine_in', 'takeaway', 'delivery') then
    raise exception 'Invalid order type. Must be dine_in, takeaway, or delivery.';
  end if;

  if p_order_type = 'delivery' and not coalesce(v_settings.delivery_enabled, true) then
    raise exception 'Delivery ordering is temporarily paused by the restaurant. Please select Pickup or Dine-In.';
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
  v_clean_code := nullif(upper(trim(coalesce(p_promo_code, ''))), '');
  v_clean_address := nullif(left(trim(coalesce(p_delivery_address, '')), 240), '');
  v_clean_deliv_notes := nullif(left(trim(coalesce(p_delivery_instructions, '')), 240), '');

  if length(v_clean_name) < 2 then
    raise exception 'Please enter your name.';
  end if;

  v_norm_phone := regexp_replace(v_clean_phone, '[^0-9]', '', 'g');
  if length(v_norm_phone) < 7 then
    raise exception 'Please enter a valid Canadian phone number.';
  end if;

  if p_order_type = 'delivery' then
    v_clean_table := null;
    if v_clean_address is null or length(v_clean_address) < 6 then
      raise exception 'Please enter a complete street delivery address.';
    end if;
  else
    v_clean_address := null;
    v_clean_deliv_notes := null;
    if p_order_type = 'takeaway' then
      v_clean_table := null;
    end if;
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

  if p_order_type = 'delivery' and v_subtotal < coalesce(v_settings.delivery_min_order_cents, 0) then
    raise exception 'Minimum order subtotal for delivery is $% CAD.',
      to_char(v_settings.delivery_min_order_cents / 100.0, 'FM999990.00');
  end if;

  if p_order_type = 'delivery' then
    if v_settings.free_delivery_above_cents is not null and v_subtotal >= v_settings.free_delivery_above_cents then
      v_delivery_fee := 0;
    else
      v_delivery_fee := coalesce(v_settings.delivery_fee_cents, 0);
    end if;
  end if;

  v_offer_eval := public.check_customer_offers(v_clean_phone, v_clean_email, v_subtotal, p_order_type, v_clean_code);

  if v_clean_code is not null and (v_offer_eval->>'code_error') is not null then
    raise exception '%', (v_offer_eval->>'code_error');
  end if;

  if p_offer_id is not null then
    select elem into v_selected_offer
    from jsonb_array_elements(v_offer_eval->'offers') as elem
    where (elem->>'id')::uuid = p_offer_id
      and coalesce((elem->>'eligible')::boolean, false) = true
    limit 1;
  end if;

  if v_selected_offer is null then
    v_selected_offer := v_offer_eval->'best_offer';
  end if;

  if v_selected_offer is not null and v_selected_offer <> 'null'::jsonb then
    v_applied_offer_id := (v_selected_offer->>'id')::uuid;
    v_applied_offer_title := v_selected_offer->>'title';
    v_applied_code := nullif(v_selected_offer->>'promo_code', '');
    v_discount := greatest(0, least(v_subtotal, coalesce((v_selected_offer->>'discount_cents')::integer, 0)));

    if (v_selected_offer->>'reward_type') = 'free_item'
       and (v_selected_offer->>'reward_menu_item_id') is not null then
      v_reward_item_id := (v_selected_offer->>'reward_menu_item_id')::uuid;
      v_reward_item_name := coalesce(nullif(v_selected_offer->>'reward_item_name', ''), 'Free Offer Reward');

      v_items_snapshot := v_items_snapshot || jsonb_build_array(
        jsonb_build_object(
          'menu_item_id', v_reward_item_id,
          'name', v_reward_item_name || ' (FREE REWARD)',
          'unit_price_cents', 0,
          'quantity', 1,
          'line_total_cents', 0,
          'notes', 'Unlocked via: ' || v_applied_offer_title,
          'addons', '[]'::jsonb
        )
      );
    end if;
  end if;

  v_discounted_subtotal := greatest(0, v_subtotal - v_discount);
  v_taxable := v_discounted_subtotal + v_delivery_fee;
  v_tax := round((v_taxable::numeric * v_settings.tax_rate_bps) / 10000.0)::integer;
  v_total := v_taxable + v_tax;

  v_prior_count := coalesce((v_offer_eval->>'prior_non_cancelled_orders')::integer, 0);
  v_order_code := nextval('public.order_code_seq')::text;
  v_tracking_token := substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);

  insert into public.orders (
    order_code,
    tracking_token,
    order_type,
    table_number,
    delivery_address,
    delivery_instructions,
    delivery_fee_cents,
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
    discount_cents,
    applied_offer_id,
    applied_offer_title,
    promo_code,
    tax_cents,
    total_cents,
    tax_label,
    estimated_minutes
  ) values (
    v_order_code,
    v_tracking_token,
    p_order_type,
    v_clean_table,
    v_clean_address,
    v_clean_deliv_notes,
    v_delivery_fee,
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
    v_discount,
    v_applied_offer_id,
    v_applied_offer_title,
    v_applied_code,
    v_tax,
    v_total,
    v_settings.tax_label,
    case when p_order_type = 'delivery' then greatest(35, v_settings.estimated_prep_minutes + 15) else v_settings.estimated_prep_minutes end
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

  insert into public.customer_profiles (
    phone_key, display_name, phone, email, marketing_opt_in, source, updated_at
  ) values (
    v_norm_phone, v_clean_name, v_clean_phone, v_clean_email, true, 'online_order', now()
  )
  on conflict (phone_key) do update set
    display_name = excluded.display_name,
    phone = excluded.phone,
    email = coalesce(excluded.email, customer_profiles.email),
    updated_at = now();

  if v_applied_offer_id is not null then
    insert into public.offer_redemptions (
      offer_id, order_id, phone_key, customer_email, discount_cents, reward_summary
    ) values (
      v_applied_offer_id,
      v_order_id,
      v_norm_phone,
      v_clean_email,
      v_discount,
      coalesce(v_reward_item_name, v_applied_offer_title)
    );

    update public.offers
    set total_redemptions = total_redemptions + 1,
        updated_at = now()
    where id = v_applied_offer_id;
  end if;

  return jsonb_build_object(
    'id', v_order_id,
    'order_code', v_order_code,
    'tracking_token', v_tracking_token,
    'order_type', p_order_type,
    'table_number', v_clean_table,
    'delivery_address', v_clean_address,
    'delivery_instructions', v_clean_deliv_notes,
    'delivery_fee_cents', v_delivery_fee,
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
    'discount_cents', v_discount,
    'applied_offer_title', v_applied_offer_title,
    'promo_code', v_applied_code,
    'tax_cents', v_tax,
    'total_cents', v_total,
    'tax_label', v_settings.tax_label,
    'estimated_minutes', case when p_order_type = 'delivery' then greatest(35, v_settings.estimated_prep_minutes + 15) else v_settings.estimated_prep_minutes end,
    'created_at', v_created_at
  );
end;
$$;

grant execute on function public.place_order(text, text, text, text, text, text, jsonb, text, text, integer, text, uuid, text, text) to anon, authenticated;

-- 5. Update get_order_status for Delivery fields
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
    'delivery_address', v_order.delivery_address,
    'delivery_instructions', v_order.delivery_instructions,
    'delivery_fee_cents', coalesce(v_order.delivery_fee_cents, 0),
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
    'discount_cents', coalesce(v_order.discount_cents, 0),
    'applied_offer_title', v_order.applied_offer_title,
    'promo_code', v_order.promo_code,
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

-- 6. Update End of Day & Analytics & Customers RPCs with real Delivery counts & fees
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
  v_delivery_count integer := 0;
  v_delivery_fees_cents bigint := 0;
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
    count(*) filter (where order_type = 'dine_in')::integer,
    count(*) filter (where order_type = 'delivery')::integer,
    coalesce(sum(case when order_type = 'delivery' then delivery_fee_cents else 0 end), 0)
  into
    v_sales_cents, v_subtotal_cents, v_tax_cents, v_order_count,
    v_cash_cents, v_card_cents, v_pickup_count, v_dine_in_count,
    v_delivery_count, v_delivery_fees_cents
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
    'delivery_count', v_delivery_count,
    'delivery_fees_cents', v_delivery_fees_cents,
    'tips_cents', 0,
    'other_fees_cents', 0
  );
end;
$$;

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
    'delivery_fees_cents', coalesce(sum(case when order_type = 'delivery' then delivery_fee_cents else 0 end), 0),
    'total_orders', count(*)::integer,
    'avg_order_cents', coalesce(round(avg(total_cents))::integer, 0),
    'cash_orders', count(*) filter (where payment_method = 'cash_on_counter')::integer,
    'card_orders', count(*) filter (where payment_method = 'card_on_counter')::integer,
    'cash_revenue_cents', coalesce(sum(total_cents) filter (where payment_method = 'cash_on_counter'), 0),
    'card_revenue_cents', coalesce(sum(total_cents) filter (where payment_method = 'card_on_counter'), 0),
    'pickup_orders', count(*) filter (where order_type = 'takeaway')::integer,
    'dine_in_orders', count(*) filter (where order_type = 'dine_in')::integer,
    'delivery_orders', count(*) filter (where order_type = 'delivery')::integer,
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

-- 7. Replace menu_items & addon_groups with 100% Exact Official 5-Page Schnitzelz Printed Menu
-- Null out existing offer reward_menu_item_id temporarily, replace menu, then relink to Cheesecake!
update public.offers set reward_menu_item_id = null;
delete from public.menu_items;
delete from public.addon_groups;

do $$
declare
  g_protein uuid;
  g_burger_addons uuid;
  g_platter_addons uuid;
  g_cordon_addons uuid;
  g_platter_salad uuid;
  g_platter_potato uuid;
  g_lasagna_addons uuid;
  g_family_lasagna_type uuid;
  g_cheesecake_flavour uuid;
  g_pop_choice uuid;
  g_juice_choice uuid;
  g_dip_choice uuid;
  g_extra_dip uuid;
  g_nachos_addons uuid;
  g_soup_addons uuid;
  g_wing_size uuid;
  g_wing_flavour uuid;
  g_nugget_size uuid;
  v_cheesecake_id uuid;
begin
  -- Add-on Groups matching the exact printed flyer footnotes
  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Select Your Protein', 'single', false, 1, 10) returning id into g_protein;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Add-Ons for Burgers', 'multiple', false, 7, 20) returning id into g_burger_addons;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Add-Ons for Platters', 'multiple', false, 4, 30) returning id into g_platter_addons;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Cordon Bleu Extras & Add-Ons', 'multiple', false, 6, 35) returning id into g_cordon_addons;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Pick Salad Side (Platter Side 1 of 2)', 'single', true, 1, 40) returning id into g_platter_salad;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Pick Potato Side (Platter Side 2 of 2)', 'single', true, 1, 45) returning id into g_platter_potato;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Add-Ons (Lasagna & Salads)', 'multiple', false, 8, 50) returning id into g_lasagna_addons;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Family Lasagna Style (10x13)', 'single', true, 1, 55) returning id into g_family_lasagna_type;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Choose Your Cheesecake Flavour', 'single', true, 1, 60) returning id into g_cheesecake_flavour;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Choose Can of Pop', 'single', true, 1, 65) returning id into g_pop_choice;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Choose Oasis Juice', 'single', true, 1, 70) returning id into g_juice_choice;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Choose 1 Dipping Sauce', 'single', true, 1, 75) returning id into g_dip_choice;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Extra Dipping Sauce', 'multiple', false, 3, 78) returning id into g_extra_dip;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Nachos Add-Ons', 'multiple', false, 4, 80) returning id into g_nachos_addons;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Soup Add-Ons', 'multiple', false, 1, 82) returning id into g_soup_addons;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Chicken Wings Size', 'single', true, 1, 85) returning id into g_wing_size;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Chicken Wings Flavour', 'single', true, 1, 88) returning id into g_wing_flavour;

  insert into public.addon_groups (name, selection_type, is_required, max_select, sort_order)
  values ('Chicken Nuggets Size', 'single', true, 1, 90) returning id into g_nugget_size;

  -- Add-on Options
  insert into public.addon_options (group_id, name, price_cents, sort_order) values
    -- Protein
    (g_protein, 'Pork Schnitzel', 0, 10),
    (g_protein, 'Substitute with Chicken', 199, 20),
    (g_protein, 'Turkey', 199, 30),
    (g_protein, 'Extra Schnitzel (one Piece)', 499, 40),

    -- Burger Add-ons (exact prices from flyer page 1)
    (g_burger_addons, 'Add Sauteed Mushrooms', 99, 10),
    (g_burger_addons, 'Add Sauteed Onions', 99, 20),
    (g_burger_addons, 'Add Bacon', 199, 30),
    (g_burger_addons, 'Add Swiss Cheese', 99, 40),
    (g_burger_addons, 'Add Sliced Ham', 125, 50),
    (g_burger_addons, 'Substitute Fries to Poutine Fries', 399, 60),
    (g_burger_addons, 'Substitute Fries to Onion Rings', 399, 70),

    -- Platter Add-ons (exact prices from flyer page 2)
    (g_platter_addons, 'Add Sliced Bacon on Plate', 299, 10),
    (g_platter_addons, 'Add Extra Bearnaise Sauce', 299, 20),
    (g_platter_addons, 'Add Pickled Asparagus', 299, 30),
    (g_platter_addons, 'Add Sauteed Bell Pepper', 499, 40),

    -- Cordon Bleu Specific + Platter Add-ons
    (g_cordon_addons, 'Add Mushrooms & Bearnaise Sauce', 399, 10),
    (g_cordon_addons, 'Add Shrimp & Bearnaise Sauce', 399, 20),
    (g_cordon_addons, 'Add Sliced Bacon on Plate', 299, 30),
    (g_cordon_addons, 'Add Extra Bearnaise Sauce', 299, 40),
    (g_cordon_addons, 'Add Pickled Asparagus', 299, 50),
    (g_cordon_addons, 'Add Sauteed Bell Pepper', 499, 60),

    -- Platter 2 Sides
    (g_platter_salad, 'Beans Salad', 0, 10),
    (g_platter_salad, 'Coleslaw', 0, 20),
    (g_platter_potato, 'Fries', 0, 10),
    (g_platter_potato, 'Mash Potatoes', 0, 20),

    -- Baked Lasagna / Salads Add-ons (exact prices from flyer page 4)
    (g_lasagna_addons, '+ Shrimps', 399, 10),
    (g_lasagna_addons, '+ Meatballs', 399, 20),
    (g_lasagna_addons, '+ Bacon', 399, 30),
    (g_lasagna_addons, '+ Chicken', 399, 40),
    (g_lasagna_addons, '+ Veggies (Mushrooms, Onions, Jalapenos)', 125, 50),
    (g_lasagna_addons, 'Extra Sauce', 250, 60),
    (g_lasagna_addons, 'Extra Cheese', 299, 70),
    (g_lasagna_addons, 'Extra Bun Toast', 125, 80),

    -- Family Lasagna style
    (g_family_lasagna_type, 'All Meat', 0, 10),
    (g_family_lasagna_type, 'Creamy Curry & Chicken', 0, 20),
    (g_family_lasagna_type, 'Cottage Cheese', 0, 30),

    -- Cheesecake Flavours
    (g_cheesecake_flavour, 'Chocolate', 0, 10),
    (g_cheesecake_flavour, 'Strawberry', 0, 20),
    (g_cheesecake_flavour, 'Caramel', 0, 30),

    -- Can of Pop
    (g_pop_choice, 'Coca-Cola', 0, 10),
    (g_pop_choice, 'Diet Coke', 0, 20),
    (g_pop_choice, 'Sprite', 0, 30),
    (g_pop_choice, 'Coke Zero', 0, 40),
    (g_pop_choice, 'Brisk Iced Tea', 0, 50),

    -- Juice
    (g_juice_choice, 'Orange Juice', 0, 10),
    (g_juice_choice, 'Apple Juice', 0, 20),

    -- Dipping Sauces & Extra Dips
    (g_dip_choice, 'Plum', 0, 10),
    (g_dip_choice, 'Ranch', 0, 20),
    (g_dip_choice, 'Honey Mustard', 0, 30),

    (g_extra_dip, 'Extra Plum Dip', 95, 10),
    (g_extra_dip, 'Extra Ranch Dip', 95, 20),
    (g_extra_dip, 'Extra Honey Mustard Dip', 95, 30),

    -- Nachos & Soup Add-ons
    (g_nachos_addons, 'Add Sour Cream', 149, 10),
    (g_nachos_addons, 'Add Salsa', 149, 20),
    (g_nachos_addons, 'Add Beef', 149, 30),
    (g_nachos_addons, 'Add Chicken', 149, 40),
    (g_soup_addons, 'Add Garlic Bun Toast', 125, 10),

    -- Chicken Wings Sizes & Flavours (10pcs $12.99, 20pcs $19.99, 30pcs $28.99)
    (g_wing_size, '10 pcs', 0, 10),
    (g_wing_size, '20 pcs', 700, 20),
    (g_wing_size, '30 pcs', 1600, 30),

    (g_wing_flavour, 'Hot', 0, 10),
    (g_wing_flavour, 'Honey Garlic', 0, 20),
    (g_wing_flavour, 'Salt & Pepper', 0, 30),
    (g_wing_flavour, 'BBQ', 0, 40),
    (g_wing_flavour, 'Butter Curry', 0, 50),
    (g_wing_flavour, 'Sweet Chili', 0, 60),
    (g_wing_flavour, 'Teriyaki', 0, 70),
    (g_wing_flavour, 'Teri-Hot', 0, 80),

    -- Chicken Nuggets Sizes (6pcs $10.99, 10pcs $12.99, 20pcs $19.99)
    (g_nugget_size, '6 pcs (with Crunchy Fries)', 0, 10),
    (g_nugget_size, '10 pcs (with Crunchy Fries)', 200, 20),
    (g_nugget_size, '20 pcs (with Crunchy Fries)', 900, 30);

  -- PAGE 1: REAL HANDMADE BURGERS (All 12 items)
  insert into public.menu_items (category, name, description, price_cents, is_available, dietary_tags, sort_order, addon_group_ids, image_url) values
    ('Burgers', 'Schnitzel Burger', 'Schnitzel topped with Lettuce, Pickle, Tomatoes & Mayo. Served With Crunchy fries.', 1299, true, array[]::text[], 10, array[g_protein, g_burger_addons], '/images/schnitzelz/schnitzel-burger.webp'),
    ('Burgers', 'Zinger Linger', 'Schnitzel Topped with Lettuce, Pickle, Tomato and Tangy Mayo. Served with Crunchy fries.', 1299, true, array[]::text[], 20, array[g_protein, g_burger_addons], '/images/schnitzelz/zinger-linger.webp'),
    ('Burgers', 'Mr. Cheese Burger', 'Grilled Beef Patty Topped with Sauteed Mushrooms & Onion, Melted Cheese, lettuce, pickle, tomatoes and mayo. Served with Crunchy Fries.', 1399, true, array[]::text[], 30, array[g_burger_addons], '/images/schnitzelz/mr-cheese-burger.webp'),
    ('Burgers', 'Love Canadian Schnitzel', 'Schnitzel Topped with Ham, Melted Cheese, Lettuce, Pickle, Tomato and Mayo. Served with Crunchy fries.', 1499, true, array[]::text[], 40, array[g_protein, g_burger_addons], '/images/schnitzelz/love-canadian.webp'),
    ('Burgers', 'Schnitzelicious', 'Schnitzel Topped with Sauteed Mushrooms & Onion, Melted Cheese, lettuce, pickle, tomatoes and mayo. Served with Crunchy fries.', 1399, true, array[]::text[], 50, array[g_protein, g_burger_addons], '/images/schnitzelz/schnitzelicious.webp'),
    ('Burgers', 'Jack''s (Fully Loaded)', 'Schnitzel Topped with Bacon, Sauteed Mushrooms & Onion, Melted Cheese, lettuce, pickle, tomatoes and mayo. Served with Crunchy fries.', 1499, true, array[]::text[], 60, array[g_protein, g_burger_addons], '/images/schnitzelz/jacks-fully-loaded.webp'),
    ('Burgers', 'BBQ Schnitzel', 'Schnitzel Topped with bbq sauce, lettuce, pickle, tomatoes, sauteed Onion and mayo. Served with Crunchy fries.', 1399, true, array[]::text[], 70, array[g_protein, g_burger_addons], '/images/schnitzelz/bbq-schnitzel.webp'),
    ('Burgers', 'Mr. Veggie Burger', 'Grilled Veggie Patty Topped with Sauteed Mushrooms & Onion, Melted Cheese, lettuce, pickle, tomatoes and mayo. Served with Crunchy fries.', 1399, true, array['V'], 80, array[g_burger_addons], '/images/schnitzelz/mr-veggie-burger.webp'),
    ('Burgers', 'Fish Burger', 'Fish Patty Topped with Sauteed Mushrooms & Onion, Melted Cheese, lettuce, pickle, tomatoes and mayo. Served with Crunchy fries.', 1399, true, array[]::text[], 90, array[g_burger_addons], '/images/schnitzelz/fish-burger.webp'),
    ('Burgers', 'Double Decker Schnitzel Burger', '2 Schnitzel Patties Topped with Double Bacon, Double Cheese, Sauteed Mushrooms & Onion, lettuce, pickle, tomatoes and mayo. Served with Crunchy fries.', 1799, true, array[]::text[], 100, array[g_protein, g_burger_addons], '/images/schnitzelz/double-decker-burger.webp'),
    ('Burgers', 'Teriyaki Schnitzel', 'Schnitzel Topped with Pineapple, Melted Cheese, Teriyaki Sauce, Lettuce, Pickle, Tomatoes & Mayo. Served with Crunchy fries.', 1399, true, array[]::text[], 110, array[g_protein, g_burger_addons], '/images/schnitzelz/teriyaki-schnitzel.webp'),
    ('Burgers', 'Spice Lover', 'Schnitzel Topped with Bacon, Sauteed Mushroom & Onion, Melted Cheese, Jalapenos, Sriracha Sauce, lettuce, pickle, tomatoes and mayo. Served with Crunchy fries.', 1499, true, array[]::text[], 120, array[g_protein, g_burger_addons], '/images/schnitzelz/spice-lover.webp'),

  -- PAGE 2: PLATTERS (All 15 items; pick any 2 sides)
    ('Platters', 'Hunter''s Schnitzel', '2 Schnitzels topped with our special Mushroom & Onion Gravy.', 1699, true, array[]::text[], 130, array[g_platter_salad, g_platter_potato, g_protein, g_platter_addons], '/images/schnitzelz/hunters-schnitzel.webp'),
    ('Platters', 'Logger''s Schnitzel', '2 Schnitzels topped with sauteed onions & Mushrooms.', 1699, true, array[]::text[], 140, array[g_platter_salad, g_platter_potato, g_protein, g_platter_addons], '/images/schnitzelz/loggers-schnitzel.webp'),
    ('Platters', 'Madagascar Peppercorn', '2 Schnitzels topped with Madagascar peppercorn sauce.', 1699, true, array[]::text[], 150, array[g_platter_salad, g_platter_potato, g_protein, g_platter_addons], '/images/schnitzelz/madagascar-peppercorn.webp'),
    ('Platters', 'Schnitzel Cordon Bleu*', 'Schnitzel Filled with our special Ham Rolled Cheese (*Pork only).', 1799, true, array[]::text[], 160, array[g_platter_salad, g_platter_potato, g_cordon_addons], '/images/schnitzelz/cordon-bleu.webp'),
    ('Platters', 'Schnitzel Neptune', '2 Schnitzels Topped with Shrimps and Bearnaise sauce.', 1799, true, array[]::text[], 170, array[g_platter_salad, g_platter_potato, g_protein, g_platter_addons], '/images/schnitzelz/schnitzel-neptune.webp'),
    ('Platters', 'Schnitzel Champignon', '2 Schnitzels topped with Sauteed Mushrooms and Bearnaise sauce.', 1699, true, array[]::text[], 180, array[g_platter_salad, g_platter_potato, g_protein, g_platter_addons], '/images/schnitzelz/schnitzel-champignon.webp'),
    ('Platters', 'Vienna Schnitzel', 'Austrian style 2 schnitzels cutlet served with lemon wedges.', 1599, true, array[]::text[], 190, array[g_platter_salad, g_platter_potato, g_protein, g_platter_addons], '/images/schnitzelz/vienna-schnitzel.webp'),
    ('Platters', 'Curry Schnitzel', '2 Schnitzels topped with Medium Spicy Asian Curry sauce.', 1699, true, array[]::text[], 200, array[g_platter_salad, g_platter_potato, g_protein, g_platter_addons], '/images/schnitzelz/curry-schnitzel.webp'),
    ('Platters', 'Pizza Schnitzel', '2 Schnitzels topped with Special Pizza Sauce, Ham & Melted Cheese.', 1799, true, array[]::text[], 210, array[g_platter_salad, g_platter_potato, g_protein, g_platter_addons], '/images/schnitzelz/pizza-schnitzel.webp'),
    ('Platters', 'Gypsy Schnitzel', '2 Schnitzels Topped with our sauteed Bell Peppers, Mushrooms and onions.', 1799, true, array[]::text[], 220, array[g_platter_salad, g_platter_potato, g_protein, g_platter_addons], '/images/schnitzelz/gypsy-schnitzel.webp'),
    ('Platters', 'Holstein Schnitzel', '2 Schnitzels served with sunny side Egg and Bacon.', 1799, true, array[]::text[], 230, array[g_platter_salad, g_platter_potato, g_protein, g_platter_addons], '/images/schnitzelz/holstein-schnitzel.webp'),
    ('Platters', 'Marinara Schnitzel', '2 Schnitzels topped with Our Special Marinara Sauce.', 1699, true, array[]::text[], 240, array[g_platter_salad, g_platter_potato, g_protein, g_platter_addons], '/images/schnitzelz/marinara-schnitzel.webp'),
    ('Platters', 'Meat Sauce Schnitzel', '2 Schnitzels topped with Home Made Meat sauce & Garnished with Mozzarella Cheese.', 1799, true, array[]::text[], 250, array[g_platter_salad, g_platter_potato, g_protein, g_platter_addons], '/images/schnitzelz/meat-sauce-schnitzel.webp'),
    ('Platters', 'Parmesan Schnitzel', '2 Schnitzels topped with Home Made Tomato & Vegetable Sauce & Garnished with Parmesan Cheese.', 1699, true, array[]::text[], 260, array[g_platter_salad, g_platter_potato, g_protein, g_platter_addons], '/images/schnitzelz/parmesan-schnitzel.webp'),
    ('Platters', 'Farmer''s Schnitzel', '2 Schnitzels topped with sauteed onions, Mushrooms, Bacon & Cheese.', 1799, true, array[]::text[], 270, array[g_platter_salad, g_platter_potato, g_protein, g_platter_addons], '/images/schnitzelz/farmers-schnitzel.webp'),

  -- PAGE 4 TOP: SALADS (3 items)
    ('Salads', 'Greek Salad', 'Made with Romaine Lettuce, Cucumber, Tomatoes, Olives, Green Pepper, Onion and Feta Cheese & our Homemade Greek Dressing.', 1299, true, array['V','GF'], 280, array[g_lasagna_addons], '/images/schnitzelz/greek-salad.webp'),
    ('Salads', 'Schnitzelz Mandarin Salad', 'Made with Romaine Lettuce, Crispy Noodles, Mandarin Oranges, Almonds with our special sesame Thai Dressing and Sliced Schnitzel.', 1299, true, array[]::text[], 290, array[g_lasagna_addons], '/images/schnitzelz/mandarin-salad.webp'),
    ('Salads', 'Schnitzelz Caesar Salad', 'Made with Romaine Lettuce, Topped with Sliced Schnitzel, Seasoned Croutons and Parmesan Cheese.', 1299, true, array[]::text[], 300, array[g_lasagna_addons], '/images/schnitzelz/caesar-salad.webp'),

  -- PAGE 4 MIDDLE: BAKED LASAGNA (6 items)
    ('Baked Lasagna', 'Baked Lasagna (All Meat)', 'Smothered in homemade meat sauce, topped with freshly grated Mozzarella cheese.', 1699, true, array[]::text[], 310, array[g_lasagna_addons], '/images/schnitzelz/baked-lasagna.webp'),
    ('Baked Lasagna', 'Creamy Curry & Chicken Lasagna', 'Lasagna smothered in Creamy Curry Sauce with Chicken, topped with freshly grated Mozzarella cheese.', 1699, true, array[]::text[], 320, array[g_lasagna_addons], '/images/schnitzelz/baked-lasagna.webp'),
    ('Baked Lasagna', 'Cottage Cheese Lasagna', 'Lasagna smothered in Creamy Asian Curry Sauce with cottage cheese topped with freshly grated Mozzarella Cheese.', 1699, true, array['V'], 330, array[g_lasagna_addons], '/images/schnitzelz/baked-lasagna.webp'),
    ('Baked Lasagna', 'Vegetarian Lasagna', 'Lasagna smothered in homemade Pasta Sauce, Mushrooms, Onion & Mozzarella Cheese.', 1599, true, array['V'], 340, array[g_lasagna_addons], '/images/schnitzelz/baked-lasagna.webp'),
    ('Baked Lasagna', 'Family Lasagna (10x13 — Meat / Curry / Cottage)', 'Full 10x13 family tray! Choose All Meat, Creamy Curry & Chicken, or Cottage Cheese.', 4999, true, array[]::text[], 350, array[g_family_lasagna_type, g_lasagna_addons], '/images/schnitzelz/baked-lasagna.webp'),
    ('Baked Lasagna', 'Family Vegetarian Lasagna (10x13)', 'Full 10x13 family tray smothered in homemade Pasta Sauce, Mushrooms, Onion & Mozzarella Cheese.', 4899, true, array['V'], 360, array[g_lasagna_addons], '/images/schnitzelz/baked-lasagna.webp'),

  -- PAGE 5: APPETIZERS (11 items) & KIDS MEAL (Chicken Nuggets)
    ('Appetizers', 'Chicken Fingers', '3 Pieces Chicken Fingers Served with Crunchy fries (Choose Dipping Sauce: Plum, Ranch Or Honey Mustard).', 1399, true, array[]::text[], 370, array[g_dip_choice, g_extra_dip], '/images/schnitzelz/chicken-fingers.webp'),
    ('Appetizers', 'Jumbo Hot Dog', 'All Beef hot dog topped with Ketchup, Mustard, Relish & onions Served with Crunchy fries.', 1099, true, array[]::text[], 380, array[]::uuid[], '/images/schnitzelz/jumbo-hot-dog.webp'),
    ('Appetizers', 'Dry Pork Ribs', 'Pork ribs cooked to perfection and served with ranch dip.', 1299, true, array[]::text[], 390, array[]::uuid[], '/images/schnitzelz/dry-pork-ribs.webp'),
    ('Appetizers', 'Thai Schnitzel Bites', 'Our Special Bites, tossed with Sweet chilli sauce with sesame seeds.', 1299, true, array[]::text[], 400, array[]::uuid[], '/images/schnitzelz/thai-schnitzel-bites.webp'),
    ('Appetizers', 'Nachos', 'Our Special Nachos Mix topped with Tomatoes, Olives, and Jalapenos.', 1299, true, array['V','GF'], 410, array[g_nachos_addons], '/images/schnitzelz/nachos.webp'),
    ('Appetizers', 'Onion Rings', 'Deep Fried onion rings served with ranch dip.', 999, true, array['V'], 420, array[]::uuid[], '/images/schnitzelz/onion-rings.webp'),
    ('Appetizers', 'Goulash Soup', 'Spicy Stewed Meats with Potatoes and Vegetables.', 699, true, array[]::text[], 430, array[g_soup_addons], '/images/schnitzelz/goulash-soup.webp'),
    ('Appetizers', 'Chicken Wings', '10pcs $12.99 · 20pcs $19.99 · 30pcs $28.99. Choice of Hot, Honey Garlic, Salt & Pepper, BBQ, Butter Curry, Sweet Chili, Teriyaki, or Teri-hot.', 1299, true, array[]::text[], 440, array[g_wing_size, g_wing_flavour], '/images/schnitzelz/chicken-wings.webp'),
    ('Appetizers', 'Zucchini Sticks', 'Crunchy zucchini sticks served with ranch dip.', 1299, true, array['V'], 450, array[]::uuid[], '/images/schnitzelz/zucchini-sticks.webp'),
    ('Appetizers', 'Deep Fried Mushrooms', 'Battered Mushroom Served with homemade zinger sauce.', 1299, true, array['V'], 460, array[]::uuid[], '/images/schnitzelz/fried-mushrooms.webp'),
    ('Appetizers', 'Breaded Mozza Sticks', 'Deep Fried Mozzarella sticks served with ranch dip.', 1199, true, array['V'], 470, array[]::uuid[], '/images/schnitzelz/mozza-sticks.webp'),

    ('Kids Meal', 'Chicken Nuggets', '6pcs $10.99 · 10pcs $12.99 · 20pcs $19.99. With Crunchy Fries & Choose your 1 Dipping Sauce (Plum / Ranch / Honey Mustard).', 1099, true, array[]::text[], 480, array[g_nugget_size, g_dip_choice, g_extra_dip], '/images/schnitzelz/chicken-nuggets.webp'),

  -- PAGE 4 BOTTOM: DESSERT & DRINKS
    ('Desserts', 'Cheesecake', 'Rich velvety Cheesecake — Choose Your Flavour: Chocolate, Strawberry, or Caramel.', 699, true, array['V'], 490, array[g_cheesecake_flavour], '/images/schnitzelz/cheesecake.webp'),
    ('Drinks', 'Can of Pop', '355ml Chilled Can — Coca-Cola, Diet Coke, Sprite, Coke Zero, or Brisk.', 275, true, array['V','GF'], 500, array[g_pop_choice], '/images/schnitzelz/can-of-pop.webp'),
    ('Drinks', 'Juice', 'Oasis bottled fruit juice — Orange or Apple.', 295, true, array['V','GF'], 510, array[g_juice_choice], '/images/schnitzelz/juice.webp');

  -- Relink seeded Loyalty 10+1 offer directly to Cheesecake!
  select id into v_cheesecake_id from public.menu_items where name = 'Cheesecake' limit 1;
  if v_cheesecake_id is not null then
    update public.offers
    set
      title = 'Loyalty Card: 10+1 Free Dessert',
      badge_text = '10+1 FREE CHEESECAKE',
      description = 'Complete 10 orders with Schnitzelz and automatically receive a FREE Cheesecake on your 11th order!',
      reward_menu_item_id = v_cheesecake_id,
      reward_item_name = 'Cheesecake',
      updated_at = now()
    where rule_type = 'loyalty_milestone';
  end if;
end $$;
