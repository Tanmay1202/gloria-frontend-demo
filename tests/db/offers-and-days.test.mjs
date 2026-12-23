// Offers made in the admin form, and category days, checked through the real checkout rules.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { boot, OWNER } from './db.mjs';
import { formToPayload, kindFor, newCustomForm, newOfferForm } from '../../web/src/lib/offers.js';

const TZ = 'America/Vancouver';
const ALL = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
let db;
let menu;
let phone = 6045552000;
const q = async (s, p) => (await db.query(s, p)).rows;
const item = (name) => menu.find((m) => m.name === name);

const order = async (name, quantity = 1, code = null) => {
  // Earlier test orders are moved back in time so the "too many orders" limit stays out of the way
  await q(`update orders set created_at = created_at - interval '1 hour'`);
  const dish = item(name);
  const needed = await q(
    `select distinct on (g.id) o.id from addon_groups g join addon_options o on o.group_id = g.id
     where g.id = any($1) and g.is_required and o.price_cents = 0 order by g.id, o.sort_order`,
    [dish.addon_group_ids]
  );
  const lines = [{ menu_item_id: dish.id, quantity, addon_option_ids: needed.map((o) => o.id) }];
  const [{ r }] = await q(
    `select place_order(p_order_type => 'takeaway', p_payment_method => 'cash_on_counter',
       p_customer_name => 'Test Guest', p_customer_phone => $1, p_items => $2::jsonb, p_promo_code => $3) r`,
    [String(phone), JSON.stringify(lines), code]
  );
  const [row] = await q('select discount_cents from orders where order_code = $1', [r.order_code]);
  return { off: row.discount_cents, free: /FREE REWARD/.test(JSON.stringify(r)) };
};
const onlyOffer = async (kind, changes = {}) => {
  await q('update offers set is_active = false');
  const p = formToPayload({ ...newOfferForm(kind, menu), ...changes }, menu, TZ);
  const k = Object.keys(p);
  const slots = k.map((_, i) => `$${i + 1}`).join(',');
  await q(`insert into offers(${k.join(',')}) values(${slots})`, k.map((a) => p[a]));
};
const onlyCustomOffer = (audience, reward_type, changes = {}) =>
  onlyOffer('discount', {
    ...newCustomForm(menu),
    title: 'Family Friday',
    reward_type,
    kind: kindFor(audience, reward_type),
    ...changes,
  });
const setDays = (category, days) =>
  q(
    `insert into menu_category_schedules(category, available_days) values($1, $2)
     on conflict(category) do update set available_days = excluded.available_days`,
    [category, days]
  );

before(async () => {
  db = await boot();
  const open = Object.fromEntries(ALL.map((d) => [d, { open: '00:00', close: '00:00', closed: false }]));
  await q('update restaurant_settings set opening_hours = $1::jsonb where id = 1', [JSON.stringify(open)]);
  menu = await q('select * from menu_items order by sort_order');
});
beforeEach(async () => {
  await db.exec('reset role');
  phone += 1;
});

const burger = () => item('Schnitzel Burger').price_cents;

test('percent off applies only above its minimum', async () => {
  await onlyOffer('discount', { discount_pct: '20' });
  assert.equal((await order('Schnitzel Burger', 1)).off, 0);
  assert.equal((await order('Schnitzel Burger', 3)).off, Math.round(burger() * 3 * 0.2));
});

test('a code offer needs its code', async () => {
  await onlyOffer('discount', {
    reward_type: 'fixed_discount',
    discount_dollars: '5.50',
    activation_mode: 'code',
    promo_code: 'five',
  });
  assert.equal((await order('Schnitzel Burger', 3)).off, 0);
  assert.equal((await order('Schnitzel Burger', 3, 'FIVE')).off, 550);
});

test('first order discount works once', async () => {
  await onlyOffer('first_order');
  assert.equal((await order('Schnitzel Burger', 2)).off, Math.round(burger() * 2 * 0.1));
  assert.equal((await order('Schnitzel Burger', 2)).off, 0);
});

test('free item needs its minimum', async () => {
  await onlyOffer('free_item');
  assert.equal((await order('Schnitzel Burger', 4)).free, true);
  assert.equal((await order('Schnitzel Burger', 1)).free, false);
});

test('loyalty reward is earned, used once, and honoured when its category is closed', async () => {
  await onlyOffer('loyalty', { required_prior_orders: '2' });
  await setDays('Desserts', []);
  await order('Schnitzel Burger');
  await order('Schnitzel Burger');
  await q(`update orders set status = 'completed'`);
  assert.equal((await order('Schnitzel Burger')).free, true);
  assert.equal((await order('Schnitzel Burger')).free, false);
});

test('custom offers do at checkout what the owner picked', async () => {
  await onlyCustomOffer('everyone', 'fixed_discount', { discount_dollars: '3' });
  assert.equal((await order('Schnitzel Burger')).off, 300);
  phone += 1;
  await onlyCustomOffer('first_order', 'free_item');
  assert.equal((await order('Schnitzel Burger')).free, true);
  assert.equal((await order('Schnitzel Burger')).free, false);
  phone += 1;
  await onlyCustomOffer('everyone', 'free_item', { activation_mode: 'code', promo_code: 'TREAT' });
  assert.equal((await order('Schnitzel Burger')).free, false);
  assert.equal((await order('Schnitzel Burger', 1, 'TREAT')).free, true);
  phone += 1;
  await onlyCustomOffer('loyalty', 'pct_discount', { required_prior_orders: '1', discount_pct: '50' });
  assert.equal((await order('Schnitzel Burger')).off, 0);
  await q(`update orders set status = 'completed'`);
  assert.equal((await order('Schnitzel Burger')).off, Math.round(burger() * 0.5));
});

test('an offer runs through its last day and then stops', async () => {
  const day = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(ms));
  await onlyOffer('discount', { starts_at: day(Date.now()), ends_at: day(Date.now()) });
  assert.ok((await order('Schnitzel Burger', 3)).off > 0);
  await onlyOffer('discount', { ends_at: day(Date.now() - 864e5) });
  assert.equal((await order('Schnitzel Burger', 3)).off, 0);
});

test('a category is sold only on its days', async () => {
  const breakfast = await q(`select * from menu_category_schedules where 'wed' = any(available_days)`);
  assert.equal(breakfast.length, 6);
  assert.ok(breakfast.every((r) => r.available_days.join() === 'wed,thu,fri,sat,sun'));

  const [{ today }] = await q(`select trim(lower(to_char(now() at time zone '${TZ}', 'dy'))) today`);
  await setDays('Omelettes', ALL.filter((d) => d !== today));
  await assert.rejects(order('Meat Lovers Omelette'), /not available today/);
  await setDays('Omelettes', [today]);
  await order('Meat Lovers Omelette');
  await setDays('Omelettes', []);
  await assert.rejects(order('Meat Lovers Omelette'));
  await assert.rejects(setDays('Omelettes', ['someday']));
});

test('customers can read category days but only the owner can change them', async () => {
  await db.exec('set role anon');
  assert.ok((await q('select * from menu_category_schedules')).length > 0);
  await assert.rejects(setDays('Burgers', []));
  await db.exec(`reset role; select set_config('request.uid', '${OWNER}', false); set role authenticated`);
  await setDays('Burgers', ALL);
});
