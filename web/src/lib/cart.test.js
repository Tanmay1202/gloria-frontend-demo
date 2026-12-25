import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cartLineKey,
  packCart,
  picksNeeded,
  requestFor,
  restoreCart,
  replaceLine,
} from './cart.js';

const burger = { id: 'b', name: 'Burger', price_cents: 1299, addon_group_ids: ['g1'] };
const data = {
  menuItems: [burger],
  groups: [
    { id: 'g1', name: 'Protein', selection_type: 'single', is_required: true, is_available: true },
  ],
  options: [
    { id: 'o1', group_id: 'g1', name: 'Pork', price_cents: 0, is_available: true },
    { id: 'o2', group_id: 'g1', name: 'Turkey', price_cents: 199, is_available: false },
  ],
};
const line = (over = {}) => ({
  key: 'x',
  item: burger,
  quantity: 2,
  notes: 'no mayo',
  addons: [{ id: 'o1', group_id: 'g1', group_name: 'Protein', name: 'Pork', price_cents: 0 }],
  ...over,
});

test("a saved cart comes back with today's prices", () => {
  const saved = packCart([line({ item: { ...burger, price_cents: 1 } })]);
  const { lines, dropped } = restoreCart(saved, data);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].item.price_cents, 1299);
  assert.equal(lines[0].quantity, 2);
  assert.equal(lines[0].notes, 'no mayo');
  assert.equal(lines[0].addons[0].group_name, 'Protein');
  assert.equal(lines[0].key, cartLineKey('b', ['o1'], 'no mayo'));
  assert.deepEqual(dropped, []);
});

test('sold-out dishes and choices are dropped and named', () => {
  const gone = packCart([line({ item: { ...burger, id: 'zz', name: 'Old Dish' } })]);
  assert.deepEqual(restoreCart(gone, data), { lines: [], dropped: ['Old Dish'] });
  const off = packCart([line({ addons: [{ id: 'o2', name: 'Turkey' }] })]);
  assert.deepEqual(restoreCart(off, data), { lines: [], dropped: ['Burger'] });
});

test('a dish missing a newly required choice is dropped', () => {
  assert.deepEqual(restoreCart(packCart([line({ addons: [] })]), data).dropped, ['Burger']);
});

test('pick-any-2 needs two, or fewer when the kitchen is out of the rest', () => {
  const sides = { is_required: true, min_select: 2 };
  assert.equal(picksNeeded(sides, 4), 2);
  assert.equal(picksNeeded(sides, 1), 1);
  assert.equal(picksNeeded(sides, 0), 0);
  assert.equal(picksNeeded({ is_required: true }, 4), 1);
  assert.equal(picksNeeded({ is_required: false, min_select: 2 }, 4), 0);
  const two = {
    ...data,
    groups: [{ ...data.groups[0], selection_type: 'multiple', min_select: 2 }],
    options: data.options.map((o) => ({ ...o, is_available: true })),
  };
  assert.deepEqual(restoreCart(packCart([line()]), two).dropped, ['Burger']);
});

test('broken storage is ignored', () => {
  for (const bad of [null, '', '{', '{"a":1}', '[1,null]']) {
    assert.deepEqual(restoreCart(bad, data), { lines: [], dropped: [] });
  }
});

test('pressing the button again keeps the same id, even when the discount or time changed', () => {
  let n = 0;
  const newId = () => `id-${(n += 1)}`;
  const order = {
    p_order_type: 'takeaway',
    p_customer_phone: '604-555-0123',
    p_items: [{ menu_item_id: 'a', quantity: 1 }],
    p_offer_id: null,
    p_fulfillment_label: 'Today - 11:15AM',
  };
  const first = requestFor(order, null, 1000, newId);
  const retry = requestFor(
    { ...order, p_customer_phone: '6045550123', p_offer_id: 'offer', p_fulfillment_label: 'ASAP' },
    JSON.parse(JSON.stringify(first)),
    60000,
    newId
  );
  assert.equal(retry.id, first.id);

  const moreFood = { ...order, p_items: [{ menu_item_id: 'a', quantity: 2 }] };
  assert.notEqual(requestFor(moreFood, first, 60000, newId).id, first.id);
  assert.notEqual(requestFor(order, first, 1000 + 31 * 60 * 1000, newId).id, first.id);
});

test('editing a line changes it in place, and joins an identical one', () => {
  const dish = { id: 'x' };
  const line = (key, quantity) => ({ key, item: dish, quantity, notes: '', addons: [] });
  const lines = [line('x::a::', 1), line('x::b::', 2)];
  const edit = (id) => ({ item: dish, quantity: 3, notes: '', addons: [{ id }] });
  assert.deepEqual(
    replaceLine(lines, 'x::a::', edit('c')).map((l) => [l.key, l.quantity]),
    [
      ['x::c::', 3],
      ['x::b::', 2],
    ]
  );
  assert.deepEqual(
    replaceLine(lines, 'x::a::', edit('b')).map((l) => [l.key, l.quantity]),
    [['x::b::', 5]]
  );
  assert.deepEqual(
    replaceLine(lines, 'x::a::', edit('a')).map((l) => l.quantity),
    [3, 2]
  );
});
