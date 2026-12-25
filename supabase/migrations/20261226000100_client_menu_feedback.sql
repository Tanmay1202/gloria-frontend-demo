-- Client feedback: menu order, one starters section, pick-any-2 platter sides,
-- dine-in only dishes, beef for burgers and a veal schnitzel.

alter table public.menu_items add column if not exists dine_in_only boolean not null default false;
-- How many options a required group needs. Null means one.
alter table public.addon_groups add column if not exists min_select integer
  check (min_select is null or min_select > 0);

-- 1. Dine-in only dishes --------------------------------------------------------------------
update public.menu_items set dine_in_only = true where name = 'Senior Breakfast';

create or replace function public.enforce_dine_in_only()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.menu_items where id = new.menu_item_id and dine_in_only)
     and (select order_type::text from public.orders where id = new.order_id) <> 'dine_in' then
    raise exception '% is for dine-in only. Please switch to Dine-In or remove it from your order.', new.item_name;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_order_items_dine_in_only on public.order_items;
create trigger trg_order_items_dine_in_only
before insert on public.order_items
for each row
execute function public.enforce_dine_in_only();

-- 2. Platters: one list of four sides, pick any two -----------------------------------------
do $$
declare
  v_salad uuid;
  v_potato uuid;
begin
  select id into v_salad from public.addon_groups where name = 'Pick Salad Side (Platter Side 1 of 2)';
  select id into v_potato from public.addon_groups where name = 'Pick Potato Side (Platter Side 2 of 2)';
  if v_salad is not null and v_potato is not null then
    -- The options keep their ids, so carts already saved on customers' phones still work
    update public.addon_options set group_id = v_salad, sort_order = sort_order - 100
    where group_id = v_potato;
    update public.addon_groups
    set name = 'Choose Any 2 Sides', selection_type = 'multiple', is_required = true,
        min_select = 2, max_select = 2
    where id = v_salad;
    update public.menu_items
    set addon_group_ids = array_remove(addon_group_ids, v_potato)
    where v_potato = any(addon_group_ids);
    delete from public.addon_groups g
    where g.id = v_potato and not exists (select 1 from public.addon_options where group_id = g.id);
  end if;
end $$;

-- 3. Burgers get their own meat list, with beef ---------------------------------------------
-- Beef and veal stay hidden until the restaurant confirms their prices.
do $$
declare
  v_protein uuid;
  v_burger_meat uuid;
  v_sides uuid;
  v_platter_addons uuid;
begin
  select id into v_protein from public.addon_groups where name = 'Select Your Protein';
  if v_protein is not null
     and not exists (select 1 from public.addon_groups where name = 'Select Your Burger Protein') then
    insert into public.addon_groups (name, selection_type, is_required, max_select, is_available, sort_order)
    select 'Select Your Burger Protein', selection_type, is_required, max_select, is_available, sort_order
    from public.addon_groups where id = v_protein
    returning id into v_burger_meat;

    insert into public.addon_options (group_id, name, price_cents, is_available, sort_order)
    select v_burger_meat, name, price_cents, is_available, sort_order
    from public.addon_options where group_id = v_protein;
    insert into public.addon_options (group_id, name, price_cents, is_available, sort_order)
    select v_burger_meat, 'Substitute with Beef', 199, false, max(sort_order) + 10
    from public.addon_options where group_id = v_protein;

    update public.menu_items
    set addon_group_ids = array_replace(addon_group_ids, v_protein, v_burger_meat)
    where category = 'Burgers';
  end if;

  if not exists (select 1 from public.menu_items where name = 'Veal Schnitzel') then
    select id into v_sides from public.addon_groups where name = 'Choose Any 2 Sides';
    select id into v_platter_addons from public.addon_groups where name = 'Add-Ons for Platters';
    insert into public.menu_items
      (category, name, description, price_cents, is_available, sort_order, addon_group_ids)
    select 'Platters', 'Veal Schnitzel', 'Breaded veal schnitzel, served with your choice of any 2 sides.',
           1799, false, coalesce((select sort_order + 1 from public.menu_items where name = 'Vienna Schnitzel' limit 1), 191),
           array_remove(array[v_sides, v_platter_addons], null);
  end if;
end $$;

-- 4. Menu order: starters first, then mains, sides, breakfast, desserts and drinks ----------
with ranked as (
  select id,
         array_position(array[
           'Appetizers', 'Kids Meal', 'Salads', 'Burgers', 'Platters', 'Baked Lasagna',
           'Meatball Dishes', 'Fries & Poutine', 'Side Orders', 'Breakfast Platters', 'Omelettes',
           'Bennies', 'Quick Favourites', 'Breakfast Sides', 'Breakfast Drinks', 'Desserts', 'Drinks'
         ], category) as section,
         row_number() over (partition by category order by sort_order, name) as place
  from public.menu_items
)
update public.menu_items m
set sort_order = coalesce(r.section, 90) * 1000 + r.place * 10
from ranked r
where r.id = m.id;

update public.menu_items set category = 'Appetizers & Kids Meals' where category in ('Appetizers', 'Kids Meal');

-- 5. The server counts choices the same way the site does -----------------------------------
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
  v_need integer;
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
      select g.name, g.selection_type, g.is_required, g.min_select, g.max_select,
             count(o.id) as offered,
             count(o.id) filter (where o.id = any(v_picked)) as picked
      from public.addon_groups g
      join public.addon_options o on o.group_id = g.id and o.is_available
      where g.id = any(v_menu.addon_group_ids) and g.is_available
      group by g.id
    loop
      -- If the kitchen is out of some options, ask only for as many as are left
      v_need := case when v_group.is_required
        then least(coalesce(v_group.min_select, 1), v_group.offered) else 0 end;
      if v_group.picked < v_need then
        if v_need = 1 then
          raise exception '%: please choose an option for "%".', v_menu.name, v_group.name;
        end if;
        raise exception '%: please choose % for "%".', v_menu.name, v_need, v_group.name;
      end if;
      v_limit := case when v_group.selection_type = 'single' then 1 else v_group.max_select end;
      if v_limit is not null and v_group.picked > v_limit then
        raise exception '%: you can only choose % for "%".', v_menu.name, v_limit, v_group.name;
      end if;
    end loop;
  end loop;
end;
$$;

revoke all on function public.check_order_choices(jsonb) from public, anon, authenticated;
revoke all on function public.enforce_dine_in_only() from public, anon, authenticated;

notify pgrst, 'reload schema';
