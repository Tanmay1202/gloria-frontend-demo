-- Fix PL/pgSQL unassigned RECORD access in check_customer_offers by using explicit scalar fields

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
