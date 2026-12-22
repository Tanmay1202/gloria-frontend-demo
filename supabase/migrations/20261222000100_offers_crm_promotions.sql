-- Schnitzelz: Customizable Offers & Loyalty Engine, Customer CRM Notes, Duration Customer Export RPC,
-- Zero-Cost Email Integrations & Promotion Campaign History Migration.

-- 1. Offers & Loyalty Engine Table
create table if not exists public.offers (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  badge_text text not null default '',
  description text not null default '',
  rule_type text not null check (
    rule_type in (
      'loyalty_milestone',
      'first_order',
      'pct_discount',
      'fixed_discount',
      'free_item_threshold'
    )
  ),
  activation_mode text not null default 'auto' check (activation_mode in ('auto', 'code')),
  promo_code text,
  required_prior_orders integer not null default 0 check (required_prior_orders >= 0),
  count_completed_only boolean not null default true,
  is_recurring boolean not null default true,
  reward_type text not null check (reward_type in ('free_item', 'pct_discount', 'fixed_discount')),
  discount_pct integer not null default 0 check (discount_pct between 0 and 100),
  discount_cents integer not null default 0 check (discount_cents >= 0),
  max_discount_cents integer check (max_discount_cents is null or max_discount_cents >= 0),
  reward_menu_item_id uuid references public.menu_items(id) on delete set null,
  reward_item_name text,
  min_subtotal_cents integer not null default 0 check (min_subtotal_cents >= 0),
  eligible_order_type text not null default 'all' check (eligible_order_type in ('all', 'takeaway', 'dine_in')),
  valid_days text[] not null default array['mon','tue','wed','thu','fri','sat','sun'],
  starts_at timestamptz,
  ends_at timestamptz,
  max_total_redemptions integer check (max_total_redemptions is null or max_total_redemptions > 0),
  total_redemptions integer not null default 0,
  show_on_storefront boolean not null default true,
  is_active boolean not null default true,
  priority integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_offers_promo_code_unique
  on public.offers (upper(promo_code))
  where promo_code is not null and trim(promo_code) <> '';

alter table public.offers enable row level security;

drop policy if exists "Public can read active storefront offers" on public.offers;
create policy "Public can read active storefront offers"
  on public.offers for select
  to anon
  using (is_active = true);

drop policy if exists "Owners can manage all offers" on public.offers;
create policy "Owners can manage all offers"
  on public.offers for all
  to authenticated
  using (public.is_restaurant_owner())
  with check (public.is_restaurant_owner());

-- 2. Offer Redemptions Ledger
create table if not exists public.offer_redemptions (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.offers(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  phone_key text not null,
  customer_email text,
  discount_cents integer not null default 0,
  reward_summary text,
  created_at timestamptz not null default now()
);

create index if not exists idx_offer_redemptions_offer_phone
  on public.offer_redemptions (offer_id, phone_key);

alter table public.offer_redemptions enable row level security;

drop policy if exists "Owners can view offer redemptions" on public.offer_redemptions;
create policy "Owners can view offer redemptions"
  on public.offer_redemptions for select
  to authenticated
  using (public.is_restaurant_owner());

-- 3. Customer CRM Enrichment & Loyalty Profiles Table
create table if not exists public.customer_profiles (
  phone_key text primary key,
  display_name text not null default '',
  phone text not null default '',
  email text,
  birthday text,
  favorite_dish text,
  tags text[] not null default '{}',
  notes text not null default '',
  marketing_opt_in boolean not null default true,
  source text not null default 'online_order' check (source in ('online_order', 'walk_in', 'loyalty_qr')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.customer_profiles enable row level security;

drop policy if exists "Owners can manage customer profiles" on public.customer_profiles;
create policy "Owners can manage customer profiles"
  on public.customer_profiles for all
  to authenticated
  using (public.is_restaurant_owner())
  with check (public.is_restaurant_owner());

-- 4. Email Promotion Provider Config (Strictly Owner-Only - never exposed to anon!)
create table if not exists public.owner_integrations (
  id integer primary key default 1 check (id = 1),
  provider text not null default 'none' check (provider in ('none', 'brevo', 'resend', 'apps_script')),
  api_key_or_webhook text not null default '',
  sender_name text not null default 'Schnitzelz Abbotsford',
  sender_email text not null default '',
  reply_to text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.owner_integrations enable row level security;

drop policy if exists "Owners can manage email integration" on public.owner_integrations;
create policy "Owners can manage email integration"
  on public.owner_integrations for all
  to authenticated
  using (public.is_restaurant_owner())
  with check (public.is_restaurant_owner());

-- 5. Email Promotion Campaign Logs
create table if not exists public.promotion_campaigns (
  id uuid primary key default gen_random_uuid(),
  subject text not null,
  headline text not null default '',
  body_text text not null default '',
  promo_code text,
  audience_segment text not null default 'all',
  recipient_count integer not null default 0,
  sent_count integer not null default 0,
  failed_count integer not null default 0,
  delivery_mode text not null default 'mailto_draft',
  status text not null default 'sent',
  error_summary text,
  created_at timestamptz not null default now()
);

alter table public.promotion_campaigns enable row level security;

drop policy if exists "Owners can manage promotion campaigns" on public.promotion_campaigns;
create policy "Owners can manage promotion campaigns"
  on public.promotion_campaigns for all
  to authenticated
  using (public.is_restaurant_owner())
  with check (public.is_restaurant_owner());

-- 6. Extend orders table for discounts & applied offers
alter table public.orders
  add column if not exists discount_cents integer not null default 0,
  add column if not exists applied_offer_id uuid references public.offers(id) on delete set null,
  add column if not exists applied_offer_title text,
  add column if not exists promo_code text;

-- 7. Helper: Public VIP / Loyalty Club Sign-Up RPC (for QR / in-store email collection)
create or replace function public.join_loyalty_club(
  p_name text,
  p_phone text,
  p_email text default null,
  p_birthday text default null,
  p_favorite_dish text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_name text;
  v_clean_phone text;
  v_clean_email text;
  v_phone_key text;
begin
  v_clean_name := left(trim(coalesce(p_name, '')), 80);
  v_clean_phone := left(trim(coalesce(p_phone, '')), 30);
  v_clean_email := nullif(left(trim(coalesce(p_email, '')), 120), '');
  v_phone_key := regexp_replace(v_clean_phone, '[^0-9]', '', 'g');

  if length(v_clean_name) < 2 then
    raise exception 'Please enter your name.';
  end if;
  if length(v_phone_key) < 7 then
    raise exception 'Please enter a valid Canadian phone number.';
  end if;
  if v_clean_email is null or position('@' in v_clean_email) < 2 then
    raise exception 'Please enter a valid email address for loyalty rewards & deals.';
  end if;

  insert into public.customer_profiles (
    phone_key, display_name, phone, email, birthday, favorite_dish, marketing_opt_in, source, updated_at
  ) values (
    v_phone_key,
    v_clean_name,
    v_clean_phone,
    v_clean_email,
    nullif(left(trim(coalesce(p_birthday, '')), 40), ''),
    nullif(left(trim(coalesce(p_favorite_dish, '')), 120), ''),
    true,
    'loyalty_qr',
    now()
  )
  on conflict (phone_key) do update set
    display_name = coalesce(nullif(excluded.display_name, ''), customer_profiles.display_name),
    phone = coalesce(nullif(excluded.phone, ''), customer_profiles.phone),
    email = coalesce(excluded.email, customer_profiles.email),
    birthday = coalesce(excluded.birthday, customer_profiles.birthday),
    favorite_dish = coalesce(excluded.favorite_dish, customer_profiles.favorite_dish),
    marketing_opt_in = true,
    updated_at = now();

  return jsonb_build_object(
    'ok', true,
    'phone_key', v_phone_key,
    'name', v_clean_name,
    'email', v_clean_email
  );
end;
$$;

grant execute on function public.join_loyalty_club(text, text, text, text, text) to anon, authenticated;

-- 8. Helper: Evaluate Eligible Offers & Loyalty Progress for a Customer + Cart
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
  v_reward_item record;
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

    if v_offer.eligible_order_type <> 'all' and p_order_type <> v_offer.eligible_order_type then
      v_eligible := false;
      v_reason := case when v_offer.eligible_order_type = 'dine_in' then 'Dine-In orders only' else 'Pickup orders only' end;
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

    -- Compute estimated CAD value for eligible offer (used for comparing best auto offer / UI preview)
    v_reward_item := null;
    if v_offer.reward_type = 'free_item' and v_offer.reward_menu_item_id is not null then
      select id, name, price_cents, is_available into v_reward_item
      from public.menu_items where id = v_offer.reward_menu_item_id;
      if found and v_reward_item.is_available then
        v_benefit_cents := v_reward_item.price_cents;
      elsif v_offer.reward_menu_item_id is not null then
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

    -- Promo code matching check
    if v_offer.activation_mode = 'code' then
      if v_clean_code is null or upper(coalesce(v_offer.promo_code, '')) <> v_clean_code then
        if v_offer.rule_type = 'loyalty_milestone' then
          -- Still include in loyalty progress list without auto-applying
          null;
        else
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
        'reward_item_name', coalesce(v_reward_item.name, v_offer.reward_item_name),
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
      -- Explicit matching promo code takes precedence if valid, otherwise pick highest benefit auto offer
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
          'reward_item_name', coalesce(v_reward_item.name, v_offer.reward_item_name)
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
          'reward_item_name', coalesce(v_reward_item.name, v_offer.reward_item_name)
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

grant execute on function public.check_customer_offers(text, text, integer, text, text) to anon, authenticated;

-- 9. Upgrade place_order RPC to apply validated offers / loyalty rewards & persist customer profile
drop function if exists public.place_order(text, text, text, text, text, text, jsonb, text, text, integer);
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
  p_offer_id uuid default null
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
  v_clean_code := nullif(upper(trim(coalesce(p_promo_code, ''))), '');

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

  -- Evaluate eligible offers / promo code server-side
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
  v_tax := round((v_discounted_subtotal::numeric * v_settings.tax_rate_bps) / 10000.0)::integer;
  v_total := v_discounted_subtotal + v_tax;

  -- Prior non-cancelled orders count
  v_prior_count := coalesce((v_offer_eval->>'prior_non_cancelled_orders')::integer, 0);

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

  -- Upsert customer profile cleanly for CRM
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

  -- Record offer redemption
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
    'estimated_minutes', v_settings.estimated_prep_minutes,
    'created_at', v_created_at
  );
end;
$$;

grant execute on function public.place_order(text, text, text, text, text, text, jsonb, text, text, integer, text, uuid) to anon, authenticated;

-- 10. Include discount / offer fields in get_order_status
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

grant execute on function public.get_order_status(text, text) to anon, authenticated;

-- 11. Duration-Aware Admin Customers CRM RPC (for CRM Tab + Excel Export)
create or replace function public.get_admin_customers(
  p_start_date date default null,
  p_end_date date default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_settings public.restaurant_settings%rowtype;
  v_customers jsonb;
  v_orders_in_period jsonb;
  v_summary jsonb;
begin
  if not public.is_restaurant_owner() then
    raise exception 'Unauthorized';
  end if;

  select * into v_settings from public.restaurant_settings where id = 1;

  with order_agg as (
    select
      regexp_replace(o.customer_phone, '[^0-9]', '', 'g') as phone_key,
      (array_agg(o.customer_name order by o.created_at desc))[1] as latest_name,
      (array_agg(o.customer_phone order by o.created_at desc))[1] as latest_phone,
      (array_agg(o.customer_email order by o.created_at desc) filter (where o.customer_email is not null))[1] as latest_email,
      count(*)::integer as lifetime_orders,
      count(*) filter (where o.status = 'completed')::integer as completed_orders,
      coalesce(sum(o.total_cents), 0)::bigint as lifetime_spent_cents,
      coalesce(sum(o.discount_cents), 0)::bigint as lifetime_discount_cents,
      min(o.created_at) as first_order_at,
      max(o.created_at) as last_order_at,
      (array_agg(o.order_type order by o.created_at desc))[1] as preferred_order_type,
      count(*) filter (
        where (p_start_date is null or (o.created_at at time zone v_settings.timezone)::date >= p_start_date)
          and (p_end_date is null or (o.created_at at time zone v_settings.timezone)::date <= p_end_date)
      )::integer as period_orders,
      coalesce(sum(o.total_cents) filter (
        where (p_start_date is null or (o.created_at at time zone v_settings.timezone)::date >= p_start_date)
          and (p_end_date is null or (o.created_at at time zone v_settings.timezone)::date <= p_end_date)
      ), 0)::bigint as period_spent_cents
    from public.orders o
    where o.status <> 'cancelled'
    group by regexp_replace(o.customer_phone, '[^0-9]', '', 'g')
  ),
  merged as (
    select
      coalesce(oa.phone_key, cp.phone_key) as phone_key,
      coalesce(nullif(cp.display_name, ''), oa.latest_name, 'Guest') as customer_name,
      coalesce(nullif(cp.phone, ''), oa.latest_phone, '') as customer_phone,
      coalesce(nullif(cp.email, ''), oa.latest_email) as customer_email,
      coalesce(oa.lifetime_orders, 0) as order_count,
      coalesce(oa.completed_orders, 0) as completed_orders,
      coalesce(oa.lifetime_spent_cents, 0) as total_spent_cents,
      coalesce(oa.lifetime_discount_cents, 0) as total_discount_cents,
      coalesce(oa.period_orders, 0) as period_orders,
      coalesce(oa.period_spent_cents, 0) as period_spent_cents,
      oa.first_order_at,
      coalesce(oa.last_order_at, cp.updated_at) as last_order_at,
      coalesce(oa.preferred_order_type, 'takeaway') as preferred_order_type,
      (coalesce(oa.lifetime_orders, 0) = 1) as is_first_time,
      cp.birthday,
      cp.favorite_dish,
      coalesce(cp.tags, '{}'::text[]) as tags,
      coalesce(cp.notes, '') as notes,
      coalesce(cp.marketing_opt_in, true) as marketing_opt_in,
      coalesce(cp.source, 'online_order') as source,
      extract(day from (now() - coalesce(oa.last_order_at, cp.created_at)))::integer as days_since_last
    from order_agg oa
    full outer join public.customer_profiles cp on cp.phone_key = oa.phone_key
    where (
      p_start_date is null and p_end_date is null
    ) or (
      coalesce(oa.period_orders, 0) > 0
      or (
        oa.phone_key is null
        and (p_start_date is null or (cp.created_at at time zone v_settings.timezone)::date >= p_start_date)
        and (p_end_date is null or (cp.created_at at time zone v_settings.timezone)::date <= p_end_date)
      )
    )
  )
  select
    coalesce(jsonb_agg(row_to_json(m) order by m.last_order_at desc nulls last), '[]'::jsonb),
    jsonb_build_object(
      'total_customers', count(*)::integer,
      'first_time_count', count(*) filter (where m.is_first_time)::integer,
      'repeat_count', count(*) filter (where m.order_count >= 2)::integer,
      'email_count', count(*) filter (where m.customer_email is not null and m.customer_email <> '')::integer,
      'opt_in_email_count', count(*) filter (where m.customer_email is not null and m.customer_email <> '' and m.marketing_opt_in)::integer,
      'total_revenue_cents', coalesce(sum(case when p_start_date is null and p_end_date is null then m.total_spent_cents else m.period_spent_cents end), 0)::bigint
    )
  into v_customers, v_summary
  from merged m;

  select coalesce(jsonb_agg(row_to_json(ords) order by ords.created_at desc), '[]'::jsonb)
  into v_orders_in_period
  from (
    select
      o.order_code,
      o.created_at,
      o.status,
      o.order_type,
      o.payment_method,
      o.payment_status,
      o.customer_name,
      o.customer_phone,
      o.customer_email,
      o.customer_order_number,
      o.subtotal_cents,
      coalesce(o.discount_cents, 0) as discount_cents,
      o.applied_offer_title,
      o.tax_cents,
      o.total_cents
    from public.orders o
    where o.status <> 'cancelled'
      and (p_start_date is null or (o.created_at at time zone v_settings.timezone)::date >= p_start_date)
      and (p_end_date is null or (o.created_at at time zone v_settings.timezone)::date <= p_end_date)
    order by o.created_at desc
    limit 5000
  ) ords;

  return jsonb_build_object(
    'timezone', v_settings.timezone,
    'start_date', p_start_date,
    'end_date', p_end_date,
    'summary', v_summary,
    'customers', v_customers,
    'orders', v_orders_in_period
  );
end;
$$;

grant execute on function public.get_admin_customers(date, date) to authenticated;

-- 12. Seed Realistic Default Offers (Editable & Deletable in Offers Tab)
do $$
declare
  v_dessert_id uuid;
  v_dessert_name text;
begin
  select id, name into v_dessert_id, v_dessert_name
  from public.menu_items
  where category in ('Desserts', 'Appetizers')
    and is_available = true
  order by case when category = 'Desserts' then 0 else 1 end, price_cents asc
  limit 1;

  if not exists (select 1 from public.offers where rule_type = 'loyalty_milestone') then
    insert into public.offers (
      title, badge_text, description, rule_type, activation_mode,
      required_prior_orders, count_completed_only, is_recurring,
      reward_type, reward_menu_item_id, reward_item_name,
      min_subtotal_cents, show_on_storefront, is_active, priority
    ) values (
      'Loyalty Card: 10+1 Free Treat',
      '10+1 LOYALTY REWARD',
      'Complete 10 orders with Schnitzelz and automatically receive a FREE reward item on your 11th order!',
      'loyalty_milestone',
      'auto',
      10,
      true,
      true,
      'free_item',
      v_dessert_id,
      coalesce(v_dessert_name, 'Chef Surprise Treat'),
      0,
      true,
      true,
      10
    );
  end if;

  if not exists (select 1 from public.offers where rule_type = 'first_order') then
    insert into public.offers (
      title, badge_text, description, rule_type, activation_mode,
      reward_type, discount_pct, min_subtotal_cents,
      show_on_storefront, is_active, priority
    ) values (
      '1st Order Welcome — 10% Off',
      '1ST ORDER · 10% OFF',
      'Welcome to Schnitzelz! First-time online guests automatically save 10% on orders $20+.',
      'first_order',
      'auto',
      'pct_discount',
      10,
      2000,
      true,
      true,
      20
    );
  end if;
end $$;
