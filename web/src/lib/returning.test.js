import test from 'node:test';
import assert from 'node:assert/strict';
import { packVisit, pairingsFor, readVisit, stampProgress } from './returning.js';
import { restoreCart } from './cart.js';

const item = (id, category, image_url = null) => ({
  id,
  name: id,
  category,
  image_url,
  addon_group_ids: [],
});
const line = (i) => ({ item: i, quantity: 2, notes: '', addons: [] });
const platter = item('Hunter', 'Platters');
const omelette = item('Omelette', 'Omelettes');
const pop = item('Pop', 'Drinks', '/pop.webp');
const coffee = item('Coffee', 'Breakfast Drinks', '/coffee.webp');
const cake = item('Cheesecake', 'Desserts');
const menu = [platter, omelette, item('Water', 'Drinks'), pop, coffee, cake];

test('a visit is remembered and the last order comes back from the live menu', () => {
  const v = readVisit(packVisit({ name: ' Sam ', phone: '604 555 0123', lines: [line(platter)] }));
  assert.equal(v.name, 'Sam');
  assert.equal(v.address, '');
  const { lines, dropped } = restoreCart(JSON.stringify(v.lines), {
    menuItems: menu,
    groups: [],
    options: [],
  });
  assert.equal(lines[0].quantity, 2);
  assert.deepEqual(dropped, []);
  assert.deepEqual(
    restoreCart(JSON.stringify(v.lines), { menuItems: [], groups: [], options: [] }).dropped,
    ['Hunter']
  );
});

test('damaged or empty memory is ignored', () => {
  for (const raw of [
    null,
    '',
    '{',
    'null',
    '[]',
    '{"name":"Sam"}',
    '{"name":1,"phone":"6","lines":[]}',
  ])
    assert.equal(readVisit(raw), null);
});

test('stamps wrap after each reward and fill up when one is ready', () => {
  const o = {
    rule_type: 'loyalty_milestone',
    required_prior_orders: 10,
    reward_item_name: 'Cheesecake',
  };
  assert.equal(stampProgress({ ...o, qualifying_orders: 3 }).filled, 3);
  assert.equal(stampProgress({ ...o, qualifying_orders: 13 }).filled, 3);
  assert.deepEqual(stampProgress({ ...o, qualifying_orders: 10, eligible: true }), {
    total: 10,
    filled: 10,
    ready: true,
    reward: 'free Cheesecake',
  });
  assert.equal(stampProgress(undefined), null);
  assert.equal(stampProgress({ rule_type: 'first_order' }), null);
});

test('pairings suit the meal and never repeat what is in the order', () => {
  const names = (...i) => pairingsFor(i.map(line), menu).map((m) => m.name);
  assert.deepEqual(names(platter), ['Pop', 'Cheesecake']);
  assert.deepEqual(names(platter, pop), ['Cheesecake']);
  assert.deepEqual(names(platter, coffee, cake), []);
  assert.deepEqual(names(omelette), ['Coffee']);
  assert.deepEqual(names(pop), []);
  assert.deepEqual(names(), []);
});
