import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dateToUtc,
  describeOffer,
  formToPayload,
  freeOrderWarning,
  loyaltyProgress,
  kindFor,
  newCustomForm,
  newOfferForm,
  offerExample,
  offerToForm,
  utcToDate,
  validateOffer,
} from './offers.js';

const TZ = 'America/Vancouver';
const items = [{ id: 'cake', name: 'Cheesecake', category: 'Desserts', price_cents: 699 }];

test('dates cover the whole local day, in winter and summer', () => {
  assert.equal(dateToUtc('2026-12-24', TZ, false), '2026-12-24T08:00:00.000Z');
  assert.equal(dateToUtc('2026-12-24', TZ, true), '2026-12-25T07:59:59.000Z');
  assert.equal(dateToUtc('2026-07-01', TZ, false), '2026-07-01T07:00:00.000Z');
  assert.equal(utcToDate('2026-12-25T07:59:59.000Z', TZ), '2026-12-24');
  assert.equal(dateToUtc('', TZ, true), null);
});

test('each kind saves the rule the checkout expects', () => {
  const save = (kind, extra = {}) =>
    formToPayload({ ...newOfferForm(kind, items), ...extra }, items, TZ);
  const loyalty = save('loyalty');
  assert.equal(loyalty.rule_type, 'loyalty_milestone');
  assert.equal(loyalty.required_prior_orders, 10);
  assert.equal(loyalty.reward_menu_item_id, 'cake');
  assert.equal(loyalty.reward_item_name, 'Cheesecake');
  assert.equal(save('first_order').rule_type, 'first_order');
  assert.equal(save('discount').rule_type, 'pct_discount');
  const fixed = save('discount', { reward_type: 'fixed_discount', discount_dollars: '5.50' });
  assert.equal(fixed.rule_type, 'fixed_discount');
  assert.equal(fixed.discount_cents, 550);
  assert.equal(fixed.discount_pct, 0);
  assert.equal(save('free_item').rule_type, 'free_item_threshold');
});

test('wording is written from the numbers unless the owner typed their own', () => {
  const form = { ...newOfferForm('discount', items), discount_pct: '15', min_subtotal_dollars: '30' };
  const auto = formToPayload(form, items, TZ);
  assert.equal(auto.title, '15% off orders of $30+');
  assert.ok(auto.badge_text.length <= 40 && auto.description);
  assert.match(formToPayload(newOfferForm('first_order', items), items, TZ).description, /^10% off your first order/);
  assert.equal(formToPayload({ ...form, title: 'Oktoberfest' }, items, TZ).title, 'Oktoberfest');
});

test('editing an existing offer keeps every setting', () => {
  const saved = {
    ...formToPayload(newOfferForm('loyalty', items), items, TZ),
    id: 'x', title: 'My card', badge_text: 'B', description: 'D', priority: 7,
    count_completed_only: false, is_recurring: false, max_total_redemptions: 40,
    eligible_order_type: 'delivery', valid_days: ['fri'], show_on_storefront: false,
    starts_at: dateToUtc('2026-12-01', TZ, false), ends_at: dateToUtc('2026-12-31', TZ, true),
  };
  const { updated_at: _a, ...again } = formToPayload(offerToForm(saved, TZ), items, TZ);
  const { updated_at: _b, id: _id, ...before } = saved;
  assert.deepEqual(again, before);
});

test('a removed reward item must be chosen again', () => {
  const form = { ...newOfferForm('loyalty', items), reward_menu_item_id: '' };
  assert.match(validateOffer(form), /free item/i);
});

test('bad numbers, days, dates and codes are refused', () => {
  const f = newOfferForm('discount', items);
  assert.equal(validateOffer(f), '');
  assert.ok(validateOffer({ ...f, discount_pct: '' }));
  assert.ok(validateOffer({ ...f, discount_pct: '120' }));
  assert.ok(validateOffer({ ...f, reward_type: 'fixed_discount', discount_dollars: '0' }));
  assert.ok(validateOffer({ ...f, valid_days: [] }));
  assert.ok(validateOffer({ ...f, starts_at: '2026-12-10', ends_at: '2026-12-01' }));
  assert.ok(validateOffer({ ...f, activation_mode: 'code', promo_code: ' ' }));
  assert.ok(validateOffer({ ...newOfferForm('free_item', items), min_subtotal_dollars: '0' }));
});

test('offers read as one plain sentence', () => {
  const p = (kind, x = {}) => describeOffer(formToPayload({ ...newOfferForm(kind, items), ...x }, items, TZ));
  assert.equal(p('loyalty'), 'Free Cheesecake after every 10 completed orders');
  assert.equal(p('first_order'), "10% off a customer's first order of $20 or more");
  assert.equal(p('free_item'), 'Free Cheesecake on orders of $50 or more');
  assert.equal(
    p('discount', { valid_days: ['fri', 'sat', 'sun'], max_discount_dollars: '20', eligible_order_type: 'takeaway' }),
    '10% off (up to $20) orders of $30 or more, Fri – Sun, pickup only'
  );
});

test('an unclaimed loyalty reward stays ready until it is used', () => {
  const offer = { id: 'o', required_prior_orders: 10, count_completed_only: true, is_recurring: true };
  const customers = [{ phone_key: '604', completed_orders: 12, order_count: 13 }];
  const open = loyaltyProgress(offer, customers, [])[0];
  assert.equal(open.ready, true);
  const used = loyaltyProgress(offer, customers, [{ offer_id: 'o', phone_key: '604' }])[0];
  assert.deepEqual([used.ready, used.progress, used.required], [false, 2, 10]);
  assert.equal(loyaltyProgress({ ...offer, is_recurring: false }, customers, [{ offer_id: 'o', phone_key: '604' }]).length, 0);
});

test('a custom offer turns who and what into the right checkout rule', () => {
  const save = (audience, reward_type, extra = {}) => {
    const form = { ...newCustomForm(items), title: 'Family Friday', reward_type, ...extra };
    return formToPayload({ ...form, kind: kindFor(audience, reward_type) }, items, TZ);
  };
  assert.equal(save('everyone', 'pct_discount').rule_type, 'pct_discount');
  assert.equal(save('everyone', 'fixed_discount').rule_type, 'fixed_discount');
  assert.equal(save('everyone', 'free_item').rule_type, 'free_item_threshold');
  assert.equal(save('first_order', 'free_item').rule_type, 'first_order');
  assert.equal(save('loyalty', 'fixed_discount').rule_type, 'loyalty_milestone');
  assert.equal(save('everyone', 'pct_discount').title, 'Family Friday');
});

test('a custom offer needs a name, and never gives free food away by accident', () => {
  const form = newCustomForm(items);
  assert.match(validateOffer(form), /name/);
  const free = { ...form, title: 'Treat', kind: 'free_item', reward_type: 'free_item' };
  assert.match(validateOffer(free), /spend/);
  assert.equal(validateOffer({ ...free, activation_mode: 'code', promo_code: 'TREAT' }), '');
  assert.equal(validateOffer({ ...free, min_subtotal_dollars: '25' }), '');
});

test('automatic wording follows the numbers when an offer is edited', () => {
  const saved = formToPayload(newOfferForm('discount', items), items, TZ);
  const edited = formToPayload({ ...offerToForm(saved, TZ), discount_pct: '20' }, items, TZ);
  assert.equal(edited.title, '20% off orders of $30+');
  assert.match(edited.description, /^20% off/);
  const named = offerToForm({ ...saved, title: 'Oktoberfest' }, TZ);
  assert.equal(formToPayload({ ...named, discount_pct: '20' }, items, TZ).title, 'Oktoberfest');
});

test('an offer that could make orders free is called out', () => {
  const warn = (extra) =>
    freeOrderWarning(formToPayload({ ...newCustomForm(items), title: 'Deal', ...extra }, items, TZ));
  const fixed = { reward_type: 'fixed_discount', discount_dollars: '20' };
  assert.equal(warn(fixed), 'Every order of $20 or less would be free.');
  assert.equal(warn({ ...fixed, min_subtotal_dollars: '15' }), 'Orders from $15 to $20 would be free.');
  assert.equal(warn({ ...fixed, min_subtotal_dollars: '20' }), 'An order of $20 would be free.');
  assert.equal(warn({ ...fixed, min_subtotal_dollars: '40' }), '');
  assert.equal(warn({ discount_pct: '100' }), 'Every order would be free.');
  assert.equal(warn({ discount_pct: '100', max_discount_dollars: '10' }), 'Every order of $10 or less would be free.');
  assert.equal(warn({ discount_pct: '10' }), '');
  assert.equal(warn({ discount_pct: '' }), '');
  assert.equal(warn({ reward_type: 'free_item', kind: 'free_item' }), '');
  assert.equal(warn({ ...fixed, kind: 'loyalty' }), '');
  const forty = formToPayload({ ...newCustomForm(items), ...fixed, min_subtotal_dollars: '40' }, items, TZ);
  assert.equal(offerExample(forty), 'Example: a $40 order becomes $20, before tax.');
});
