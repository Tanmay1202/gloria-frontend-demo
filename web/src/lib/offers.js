import { ALL_DAYS, formatDays } from './categoryDays.js';

// "Custom" is not a rule of its own: the owner picks who gets it and what they get, and those two
// choices decide which of the rules below checkout uses.
export const CUSTOM_KIND = {
  id: 'custom',
  title: 'Custom offer',
  example: 'Your own name and rules, start from scratch',
};

export const AUDIENCES = [
  { id: 'everyone', label: 'Everyone' },
  { id: 'first_order', label: 'New customers' },
  { id: 'loyalty', label: 'After a number of orders' },
];

export const OFFER_KINDS = [
  { id: 'discount', title: 'Money off', example: '10% off orders over $30' },
  { id: 'free_item', title: 'Free item on big orders', example: 'Free dessert when they spend $50' },
  { id: 'first_order', title: 'First order welcome', example: '10% off for new customers' },
  { id: 'loyalty', title: 'Loyalty card', example: '10 orders, then a free treat' },
];

const KIND_DEFAULTS = {
  loyalty: { reward_type: 'free_item', min_subtotal_dollars: '0' },
  first_order: { reward_type: 'pct_discount', min_subtotal_dollars: '20' },
  discount: { reward_type: 'pct_discount', min_subtotal_dollars: '30' },
  free_item: { reward_type: 'free_item', min_subtotal_dollars: '50' },
};

const ORDER_TYPE_TEXT = {
  takeaway: 'pickup only',
  dine_in: 'dine-in only',
  delivery: 'delivery only',
};

const toCents = (value) => Math.round(Number.parseFloat(value || '0') * 100) || 0;
const money = (cents) => `$${(cents / 100).toFixed(2).replace(/\.00$/, '')}`;
const dollars = (cents) => ((cents || 0) / 100).toFixed(2).replace(/\.00$/, '');

function localParts(date, timezone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  return Object.fromEntries(parts.map((p) => [p.type, p.value]));
}

// First or last second of a calendar day in the restaurant's timezone.
export function dateToUtc(day, timezone, endOfDay) {
  if (!day) return null;
  const wanted = Date.parse(`${day}T${endOfDay ? '23:59:59' : '00:00:00'}Z`);
  let utc = wanted;
  for (let i = 0; i < 2; i += 1) {
    const p = localParts(new Date(utc), timezone);
    const shown = Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`);
    utc += wanted - shown;
  }
  return new Date(utc).toISOString();
}

export function utcToDate(iso, timezone) {
  if (!iso) return '';
  const p = localParts(new Date(iso), timezone);
  return `${p.year}-${p.month}-${p.day}`;
}

export function newOfferForm(kind, menuItems) {
  const treat =
    menuItems.find((m) => /dessert|cake|strudel/i.test(`${m.category} ${m.name}`)) || menuItems[0];
  return {
    id: null,
    kind,
    title: '',
    badge_text: '',
    description: '',
    activation_mode: 'auto',
    promo_code: '',
    required_prior_orders: '10',
    count_completed_only: true,
    is_recurring: true,
    discount_pct: '10',
    discount_dollars: '5',
    max_discount_dollars: '',
    reward_menu_item_id: treat?.id || '',
    eligible_order_type: 'all',
    valid_days: ALL_DAYS,
    starts_at: '',
    ends_at: '',
    max_total_redemptions: '',
    show_on_storefront: true,
    is_active: true,
    priority: 50,
    ...KIND_DEFAULTS[kind],
  };
}

export function newCustomForm(menuItems) {
  return { ...newOfferForm('discount', menuItems), custom: true, min_subtotal_dollars: '0' };
}

export const audienceOf = (form) =>
  form.kind === 'loyalty' || form.kind === 'first_order' ? form.kind : 'everyone';

export function kindFor(audience, rewardType) {
  if (audience !== 'everyone') return audience;
  return rewardType === 'free_item' ? 'free_item' : 'discount';
}

function kindOf(offer) {
  if (offer.rule_type === 'loyalty_milestone') return 'loyalty';
  if (offer.rule_type === 'first_order') return 'first_order';
  return offer.reward_type === 'free_item' ? 'free_item' : 'discount';
}

export function offerToForm(offer, timezone) {
  // Wording we wrote is left empty, so it follows the numbers when they are edited
  const auto = autoWording(offer);
  const own = (key) => (offer[key] === auto[key] ? '' : offer[key] || '');
  return {
    ...newOfferForm(kindOf(offer), []),
    id: offer.id,
    title: own('title'),
    badge_text: own('badge_text'),
    description: own('description'),
    activation_mode: offer.activation_mode || 'auto',
    promo_code: offer.promo_code || '',
    required_prior_orders: String(offer.required_prior_orders || 10),
    count_completed_only: offer.count_completed_only !== false,
    is_recurring: offer.is_recurring !== false,
    reward_type: offer.reward_type,
    discount_pct: String(offer.discount_pct || 10),
    discount_dollars: dollars(offer.discount_cents || 500),
    max_discount_dollars: offer.max_discount_cents != null ? dollars(offer.max_discount_cents) : '',
    reward_menu_item_id: offer.reward_menu_item_id || '',
    min_subtotal_dollars: dollars(offer.min_subtotal_cents),
    eligible_order_type: offer.eligible_order_type || 'all',
    valid_days: offer.valid_days || ALL_DAYS,
    starts_at: utcToDate(offer.starts_at, timezone),
    ends_at: utcToDate(offer.ends_at, timezone),
    max_total_redemptions:
      offer.max_total_redemptions != null ? String(offer.max_total_redemptions) : '',
    show_on_storefront: offer.show_on_storefront !== false,
    is_active: offer.is_active !== false,
    priority: offer.priority ?? 50,
  };
}

export function validateOffer(form) {
  const whole = (v) => /^\d+$/.test(String(v).trim());
  const pct = Number(form.discount_pct);
  if (form.custom && !form.title.trim()) return 'Give your offer a name.';
  if (form.kind === 'loyalty' && !(whole(form.required_prior_orders) && Number(form.required_prior_orders) >= 1))
    return 'Enter how many orders earn the reward.';
  if (form.reward_type === 'free_item' && !form.reward_menu_item_id) return 'Choose the free item.';
  if (form.reward_type === 'pct_discount' && !(whole(form.discount_pct) && pct >= 1 && pct <= 100))
    return 'Enter a percentage from 1 to 100.';
  if (form.reward_type === 'fixed_discount' && !(toCents(form.discount_dollars) > 0))
    return 'Enter how many dollars off.';
  if (toCents(form.min_subtotal_dollars) < 0) return 'The minimum order cannot be negative.';
  if (form.kind === 'free_item' && form.activation_mode === 'auto' && toCents(form.min_subtotal_dollars) <= 0)
    return 'Enter how much they need to spend, or give the free item with a promo code.';
  if (form.activation_mode === 'code' && !form.promo_code.trim()) return 'Type the promo code.';
  if (form.valid_days.length === 0) return 'Pick at least one day.';
  if (form.starts_at && form.ends_at && form.ends_at < form.starts_at)
    return 'The end date is before the start date.';
  if (form.max_total_redemptions && !(whole(form.max_total_redemptions) && Number(form.max_total_redemptions) >= 1))
    return 'The usage limit must be 1 or more.';
  return '';
}

export function rewardText(offer) {
  if (offer.reward_type === 'free_item') return `Free ${offer.reward_item_name || 'item'}`;
  if (offer.reward_type === 'fixed_discount') return `${money(offer.discount_cents)} off`;
  return `${offer.discount_pct}% off`;
}

export function describeOffer(offer) {
  const kind = kindOf(offer);
  const min = offer.min_subtotal_cents > 0 ? money(offer.min_subtotal_cents) : '';
  const cap =
    offer.reward_type === 'pct_discount' && offer.max_discount_cents != null
      ? ` (up to ${money(offer.max_discount_cents)})`
      : '';
  const reward = `${rewardText(offer)}${cap}`;
  const joiner = offer.reward_type === 'free_item' ? ' on' : '';
  let text;
  if (kind === 'loyalty') {
    const n = offer.required_prior_orders;
    const noun = `${offer.count_completed_only ? 'completed ' : ''}order${n === 1 ? '' : 's'}`;
    text = `${reward} after ${offer.is_recurring ? 'every ' : ''}${n} ${noun}`;
    if (min) text += `, on an order of ${min} or more`;
  } else if (kind === 'first_order') {
    text = `${reward}${joiner} a customer's first order${min ? ` of ${min} or more` : ''}`;
  } else {
    text = min ? `${reward}${joiner} orders of ${min} or more` : `${reward}${joiner} every order`;
  }
  if (offer.valid_days && offer.valid_days.length < 7) text += `, ${formatDays(offer.valid_days)}`;
  if (ORDER_TYPE_TEXT[offer.eligible_order_type])
    text += `, ${ORDER_TYPE_TEXT[offer.eligible_order_type]}`;
  return text;
}

// Wording customers see when the owner has not typed their own.
function autoWording(offer) {
  const kind = kindOf(offer);
  const reward = rewardText(offer);
  const min = offer.min_subtotal_cents > 0 ? money(offer.min_subtotal_cents) : '';
  const joiner = offer.reward_type === 'free_item' ? ' on' : '';
  let title = `${reward}${joiner} ${min ? `orders of ${min}+` : 'every order'}`;
  if (kind === 'loyalty') title = `Loyalty card: ${reward} after ${offer.required_prior_orders} orders`;
  if (kind === 'first_order') title = `${reward}${joiner} your first order`;
  const how =
    offer.activation_mode === 'code'
      ? `Use code ${offer.promo_code} at checkout.`
      : 'Added automatically at checkout.';
  return { title, badge_text: reward.toUpperCase().slice(0, 40), description: `${describeOffer(offer).replace("a customer's", 'your')}. ${how}` };
}

export function formToPayload(form, menuItems, timezone) {
  const isCode = form.activation_mode === 'code';
  const free = form.reward_type === 'free_item';
  const ruleType = {
    loyalty: 'loyalty_milestone',
    first_order: 'first_order',
    free_item: 'free_item_threshold',
    discount: form.reward_type,
  }[form.kind];
  const payload = {
    rule_type: ruleType,
    activation_mode: form.activation_mode,
    promo_code: isCode ? form.promo_code.toUpperCase().replace(/\s+/g, '') : null,
    required_prior_orders: form.kind === 'loyalty' ? Number.parseInt(form.required_prior_orders, 10) : 0,
    count_completed_only: form.count_completed_only,
    is_recurring: form.is_recurring,
    reward_type: form.reward_type,
    discount_pct: form.reward_type === 'pct_discount' ? Number.parseInt(form.discount_pct, 10) : 0,
    discount_cents: form.reward_type === 'fixed_discount' ? toCents(form.discount_dollars) : 0,
    max_discount_cents:
      form.reward_type === 'pct_discount' && toCents(form.max_discount_dollars) > 0
        ? toCents(form.max_discount_dollars)
        : null,
    reward_menu_item_id: free ? form.reward_menu_item_id : null,
    reward_item_name: free
      ? menuItems.find((m) => m.id === form.reward_menu_item_id)?.name || 'Free Reward'
      : null,
    min_subtotal_cents: toCents(form.min_subtotal_dollars),
    eligible_order_type: form.eligible_order_type,
    valid_days: ALL_DAYS.filter((d) => form.valid_days.includes(d)),
    starts_at: dateToUtc(form.starts_at, timezone, false),
    ends_at: dateToUtc(form.ends_at, timezone, true),
    max_total_redemptions: form.max_total_redemptions
      ? Number.parseInt(form.max_total_redemptions, 10)
      : null,
    show_on_storefront: form.show_on_storefront,
    is_active: form.is_active,
    priority: form.priority,
    updated_at: new Date().toISOString(),
  };
  const auto = autoWording(payload);
  return {
    ...payload,
    title: form.title.trim() || auto.title,
    badge_text: (form.badge_text.trim() || auto.badge_text).slice(0, 40),
    description: form.description.trim() || auto.description,
  };
}

function discountOn(offer, cents) {
  if (offer.reward_type === 'fixed_discount') return Math.min(cents, offer.discount_cents || 0);
  if (offer.reward_type !== 'pct_discount') return 0;
  const off = Math.round((cents * (offer.discount_pct || 0)) / 100);
  return Math.min(cents, off, offer.max_discount_cents ?? Infinity);
}

/** Says which orders an offer would make completely free, or '' if none. Loyalty rewards are earned. */
export function freeOrderWarning(offer) {
  if (kindOf(offer) === 'loyalty') return '';
  const min = offer.min_subtotal_cents || 0;
  if (discountOn(offer, Math.max(min, 1)) < Math.max(min, 1)) return '';
  const upTo = offer.reward_type === 'fixed_discount' ? offer.discount_cents : offer.max_discount_cents;
  if (upTo == null) return min > 0 ? `Every order of ${money(min)} or more would be free.` : 'Every order would be free.';
  if (min === upTo) return `An order of ${money(min)} would be free.`;
  return min > 0
    ? `Orders from ${money(min)} to ${money(upTo)} would be free.`
    : `Every order of ${money(upTo)} or less would be free.`;
}

/** What the smallest order that qualifies (or a $15 one, if there is no minimum) would come to. */
export function offerExample(offer) {
  const cents = offer.min_subtotal_cents > 0 ? offer.min_subtotal_cents : 1500;
  const off = discountOn(offer, cents);
  return off > 0 ? `Example: a ${money(cents)} order becomes ${money(cents - off)}, before tax.` : '';
}

// Running, scheduled, ended, used up or off: what the owner sees next to an offer.
export function offerStatus(offer, now = new Date()) {
  if (!offer.is_active) return 'Off';
  if (offer.ends_at && new Date(offer.ends_at) < now) return 'Ended';
  if (offer.max_total_redemptions && offer.total_redemptions >= offer.max_total_redemptions)
    return 'Used up';
  if (offer.starts_at && new Date(offer.starts_at) > now) return 'Scheduled';
  return 'Running';
}

// Mirrors check_customer_offers: a reward stays ready until it has been redeemed.
export function loyaltyProgress(offer, customers, redemptions) {
  const required = Math.max(1, offer.required_prior_orders || 10);
  return customers
    .map((c) => {
      const orders = Number((offer.count_completed_only ? c.completed_orders : c.order_count) || 0);
      const used = redemptions.filter(
        (r) => r.offer_id === offer.id && r.phone_key === c.phone_key
      ).length;
      const cycles = Math.floor(orders / required);
      const earned = offer.is_recurring ? cycles : Math.min(1, cycles);
      return {
        ...c,
        orders,
        required,
        progress: orders % required,
        ready: earned > used,
        finished: !offer.is_recurring && used > 0,
      };
    })
    .filter((c) => c.orders > 0 && !c.finished)
    .sort((a, b) => Number(b.ready) - Number(a.ready) || b.progress - a.progress);
}
