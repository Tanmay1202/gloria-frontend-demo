-- Veal as a paid substitute, at the restaurant's prices: +$4.99 on platters, +$2.99 on burgers.
-- Safe to run again: an existing veal option is set to these prices instead of being added twice.
with wanted (group_name, price_cents) as (
  values ('Select Your Protein', 499), ('Select Your Burger Protein', 299)
), updated as (
  update public.addon_options o
  set price_cents = w.price_cents, is_available = true
  from wanted w
  join public.addon_groups g on g.name = w.group_name
  where o.group_id = g.id and o.name = 'Substitute with Veal'
  returning o.group_id
)
insert into public.addon_options (group_id, name, price_cents, is_available, sort_order)
select g.id, 'Substitute with Veal', w.price_cents, true, 35
from wanted w
join public.addon_groups g on g.name = w.group_name
where g.id not in (select group_id from updated);
