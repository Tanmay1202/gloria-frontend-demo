// Runs the real migrations in an in-memory Postgres and checks the ordering rules.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { boot, OWNER } from './db.mjs';

let db;
let phone = 6045550100;
const nextPhone = () => String(++phone);

const q = async (sql, params) => (await db.query(sql, params)).rows;
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const allDay = (day) => Object.fromEntries(DAYS.map((d) => [d, day]));
const setHours = (day) =>
  q('update restaurant_settings set opening_hours=$1::jsonb where id=1', [JSON.stringify(allDay(day))]);

const groupsOf = (name) =>
  q(
    `select g.*, (select json_agg(o order by o.sort_order) from addon_options o where o.group_id=g.id) options
     from menu_items m, unnest(m.addon_group_ids) with ordinality u(gid, ord) join addon_groups g on g.id=u.gid
     where m.name=$1 order by ord`,
    [name]
  );
const optionId = async (item, optionName) => {
  for (const g of await groupsOf(item)) {
    const hit = (g.options || []).find((o) => o.name === optionName);
    if (hit) return hit.id;
  }
  throw new Error(`no option ${optionName} on ${item}`);
};
const line = async (name, options = [], quantity = 1) => ({
  menu_item_id: (await q('select id from menu_items where name=$1', [name]))[0].id,
  quantity,
  addon_option_ids: await Promise.all(options.map((o) => optionId(name, o))),
});
const place = async (items, extra = {}) => {
  const args = {
    p_order_type: 'takeaway',
    p_payment_method: 'cash_on_counter',
    p_customer_name: 'Test Guest',
    p_customer_phone: nextPhone(),
    p_items: JSON.stringify(items),
    ...extra,
  };
  const keys = Object.keys(args);
  const params = keys.map((k, i) => `${k} => $${i + 1}${k === 'p_items' ? '::jsonb' : ''}`);
  return (await q(`select place_order(${params.join(',')}) r`, Object.values(args)))[0].r;
};
const count = async () => (await q('select count(*)::int n from orders'))[0].n;

before(async () => {
  db = await boot();
});
beforeEach(async () => {
  await db.exec('reset role');
  await setHours({ open: '00:00', close: '00:00', closed: false });
});

test('extra schnitzel is a paid extra, separate from the meat choice', async () => {
  const groups = await groupsOf("Hunter's Schnitzel");
  const protein = groups.find((g) => g.name === 'Select Your Protein');
  assert.equal(protein.is_required, true);
  assert.ok(!protein.options.some((o) => /extra/i.test(o.name)));
  const order = await place([
    await line("Hunter's Schnitzel", [
      'Substitute with Turkey',
      'Extra Schnitzel (one Piece)',
      'Coleslaw',
      'Fries',
    ]),
  ]);
  const [{ p }] = await q(`select price_cents p from menu_items where name='Hunter''s Schnitzel'`);
  assert.equal(order.subtotal_cents, p + 199 + 499);
});

test('every dish with a meat choice also offers the extra schnitzel', async () => {
  const [r] = await q(`select count(*)::int a,
    count(*) filter (where e.id = any(m.addon_group_ids))::int b
    from menu_items m, addon_groups p, addon_groups e
    where p.name in ('Select Your Protein', 'Select Your Burger Protein') and e.name='Extra Schnitzel' and p.id = any(m.addon_group_ids)`);
  assert.deepEqual(r, { a: 23, b: 23 });
});

test('fries can be swapped for poutine or onion rings, never both', async () => {
  const picks = ['Pork Schnitzel', 'Substitute Fries to Poutine Fries', 'Substitute Fries to Onion Rings'];
  const both = [await line('Schnitzel Burger', picks)];
  await assert.rejects(() => place(both), /only choose 1/i);
  const ok = await place([await line('Schnitzel Burger', picks.slice(0, 2))]);
  assert.equal(ok.items[0].addons.length, 2);
});

test('a required choice cannot be skipped', async () => {
  const n = await count();
  const items = [await line('Schnitzel Burger')];
  await assert.rejects(() => place(items), /Select Your Burger Protein/);
  assert.equal(await count(), n);
});

test('the same extra cannot be sent twice', async () => {
  const l = await line('Schnitzel Burger', ['Pork Schnitzel', 'Add Bacon']);
  l.addon_option_ids.push(l.addon_option_ids[1]);
  await assert.rejects(() => place([l]), /same option twice/i);
});

test('unconfirmed gluten-free labels are gone', async () => {
  const [r] = await q(`select count(*)::int n from menu_items where 'GF' = any(dietary_tags)`);
  assert.equal(r.n, 0);
});

test('orders are refused when the restaurant is closed', async () => {
  await setHours({ open: '08:00', close: '21:00', closed: true });
  const n = await count();
  const items = [await line('Onion Rings')];
  await assert.rejects(() => place(items), /closed/i);
  assert.equal(await count(), n);
});

test('open hours use restaurant time, including past midnight', async () => {
  const open = async (hours, at) =>
    (await q(`select is_store_open($1::jsonb,'America/Vancouver',$2::timestamptz) o`, [JSON.stringify(hours), at]))[0].o;
  const day = allDay({ open: '08:00', close: '21:00', closed: false });
  assert.equal(await open(day, '2026-12-23T07:59:00-08:00'), false);
  assert.equal(await open(day, '2026-12-23T08:00:00-08:00'), true);
  assert.equal(await open(day, '2026-12-23T20:59:00-08:00'), true);
  assert.equal(await open(day, '2026-12-23T21:00:00-08:00'), false);
  const late = { ...day, fri: { open: '17:00', close: '02:00', closed: false } };
  assert.equal(await open(late, '2026-12-26T01:00:00-08:00'), true); // Saturday 1 AM is still Friday's shift
  assert.equal(await open(late, '2026-12-26T02:00:00-08:00'), false);
  assert.equal(await open({}, '2026-12-23T03:00:00-08:00'), true); // hours never set up
});

test('pickup times must be later today and before closing', async () => {
  const ok = async (label, at) =>
    (await q(`select fulfillment_problem($1,$2::jsonb,'America/Vancouver',$3::timestamptz) p`, [
      label,
      JSON.stringify(allDay({ open: '08:00', close: '21:00', closed: false })),
      at,
    ]))[0].p;
  const at = '2026-12-23T17:00:00-08:00';
  assert.equal(await ok('ASAP (~20 min)', at), null);
  assert.equal(await ok('Today - 06:15PM', at), null);
  assert.equal(await ok('Today - 09:00PM', at), null);
  assert.match(await ok('Today - 04:15PM', at), /passed/i);
  assert.match(await ok('Today - 09:15PM', at), /closed/i);
  assert.match(await ok('Tomorrow maybe', at), /pickup time/i);
});

test('sending the same order twice creates one order', async () => {
  const n = await count();
  const items = [await line('Onion Rings')];
  const same = { p_client_request_id: randomUUID(), p_customer_phone: nextPhone() };
  const a = await place(items, same);
  const b = await place(items, same);
  assert.equal(a.order_code, b.order_code);
  assert.equal(a.tracking_token, b.tracking_token);
  assert.equal(b.items.length, 1);
  assert.equal(await count(), n + 1);
});

test('one phone number cannot flood the kitchen', async () => {
  const items = [await line('Onion Rings')];
  const mine = nextPhone();
  for (let i = 0; i < 4; i++) await place(items, { p_customer_phone: mine });
  const dressed = `(${mine.slice(0, 3)}) ${mine.slice(3, 6)}-${mine.slice(6)}`;
  await assert.rejects(() => place(items, { p_customer_phone: dressed }), /several orders/i);
  assert.ok(await place(items));
  await q(`update orders set created_at = now() - interval '20 minutes'`);
  assert.ok(await place(items, { p_customer_phone: mine }));
});

test('incomplete phone numbers are refused', async () => {
  const items = [await line('Onion Rings')];
  await assert.rejects(() => place(items, { p_customer_phone: '7582255' }), /10-digit/);
});

test('the public can only order through the checked route', async () => {
  const items = JSON.stringify([await line('Onion Rings')]);
  const call = (fn) =>
    q(`select ${fn}('takeaway','cash_on_counter','Test','${nextPhone()}',null,null,$1::jsonb) r`, [items]);
  await db.exec(`select set_config('request.uid','',false); set role anon`);
  await assert.rejects(() => call('place_order_core'), /permission denied/);
  assert.ok((await call('place_order'))[0].r.order_code);
  assert.deepEqual(await q('select * from orders'), []);
});

test('owner can accept, ready and complete an order', async () => {
  const o = await place([await line('Onion Rings')]);
  await db.exec(`select set_config('request.uid','${OWNER}',false); set role authenticated`);
  for (const status of ['preparing', 'ready', 'completed']) {
    const [row] = await q('update orders set status=$1 where id=$2 returning status', [status, o.id]);
    assert.equal(row.status, status);
  }
  await db.exec('reset role');
  const track = async (token) => (await q('select get_order_status($1,$2) r', [o.order_code, token]))[0].r;
  assert.equal((await track(o.tracking_token)).status, 'completed');
  assert.equal(await track('wrong'), null);
});

test('every change to an order is visible to the app and admin sync', async () => {
  const order = await place([await line('Schnitzel Burger', ['Pork Schnitzel'])]);
  const read = async () =>
    (await q('select updated_at from orders where order_code=$1', [order.order_code]))[0].updated_at;
  const before = await read();
  await new Promise((r) => setTimeout(r, 20));
  await db.exec(`select set_config('request.uid','${OWNER}',false); set role authenticated`);
  await q(`update orders set status='preparing' where order_code=$1`, [order.order_code]);
  await db.exec('reset role');
  assert.ok((await read()) > before);
});

test('platters take any two different sides, no more and no fewer', async () => {
  const dish = (...sides) => line("Hunter's Schnitzel", ['Pork Schnitzel', ...sides]);
  const sides = (await groupsOf("Hunter's Schnitzel")).filter((g) => /side/i.test(g.name));
  assert.equal(sides.length, 1);
  assert.deepEqual(sides[0].options.map((o) => o.name).sort(), ['Beans Salad', 'Coleslaw', 'Fries', 'Mash Potatoes']);
  const one = [await dish('Fries')];
  await assert.rejects(() => place(one), /choose 2/);
  const three = [await dish('Fries', 'Coleslaw', 'Beans Salad')];
  await assert.rejects(() => place(three), /only choose 2/);
  assert.ok(await place([await dish('Fries', 'Mash Potatoes')]));
  assert.ok(await place([await dish('Beans Salad', 'Coleslaw')]));
  await q(`update addon_options set is_available=false where group_id=$1 and name <> 'Fries'`, [sides[0].id]);
  assert.ok(await place([await dish('Fries')]));
  await q('update addon_options set is_available=true where group_id=$1', [sides[0].id]);
});

test('Senior Breakfast can only be ordered for dine-in', async () => {
  const days = await q('select category, available_days from menu_category_schedules');
  await q('update menu_category_schedules set available_days=$1', [DAYS]);
  const n = await count();
  const items = [await line('Senior Breakfast')];
  await assert.rejects(() => place(items), /dine-in only/);
  await assert.rejects(
    () => place([{ ...items[0], quantity: 9 }], { p_order_type: 'delivery', p_delivery_address: '1 Test Street, Abbotsford' }),
    /dine-in only/
  );
  assert.equal(await count(), n);
  assert.ok(await place(items, { p_order_type: 'dine_in' }));
  for (const d of days) {
    await q('update menu_category_schedules set available_days=$1 where category=$2', [d.available_days, d.category]);
  }
});

test('beef is a paid burger choice once it is switched on, and never on platters', async () => {
  const beef = [await line('Schnitzel Burger', ['Substitute with Beef'])];
  await assert.rejects(() => place(beef));
  await q(`update addon_options set is_available=true where name='Substitute with Beef'`);
  const [{ p }] = await q(`select price_cents p from menu_items where name='Schnitzel Burger'`);
  assert.equal((await place(beef)).subtotal_cents, p + 199);
  await assert.rejects(() => optionId('Vienna Schnitzel', 'Substitute with Beef'));
});

test('the menu starts with starters and ends with drinks', async () => {
  const rows = await q('select category from menu_items group by category order by min(sort_order)');
  const list = rows.map((r) => r.category);
  assert.deepEqual(list.slice(0, 4), ['Appetizers & Kids Meals', 'Salads', 'Burgers', 'Platters']);
  assert.equal(list.at(-1), 'Drinks');
  assert.ok(!list.includes('Kids Meal'));
  const [veal] = await q(`select is_available, category from menu_items where name='Veal Schnitzel'`);
  assert.deepEqual(veal, { is_available: false, category: 'Platters' });
});

test('substituting veal costs 4.99 on every platter with a meat choice and 2.99 on every burger', async () => {
  // Running the change twice must not add a second veal option
  const file = new URL('../../supabase/migrations/20261227000100_veal_substitute.sql', import.meta.url);
  await db.exec(readFileSync(file, 'utf8'));
  for (const [group, extra] of [['Select Your Protein', 499], ['Select Your Burger Protein', 299]]) {
    const dishes = await q(
      `select m.name, m.price_cents p, m.category from menu_items m join addon_groups g on g.id = any(m.addon_group_ids)
       where g.name=$1 and m.is_available`,
      [group]
    );
    assert.ok(dishes.length > 5);
    for (const { name, p, category } of dishes) {
      assert.equal(category, extra === 499 ? 'Platters' : 'Burgers');
      const sides = category === 'Platters' ? ['Fries', 'Coleslaw'] : [];
      const order = await place([await line(name, ['Substitute with Veal', ...sides])]);
      assert.equal(order.subtotal_cents, p + extra, name);
    }
  }
  const [{ n }] = await q(`select count(*)::int n from addon_options where name='Substitute with Veal'`);
  assert.equal(n, 2);
});
