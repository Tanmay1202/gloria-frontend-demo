// What brings a guest back: their details and last order (kept on their own device), their
// loyalty stamps, and one or two things that go with what they picked.
import { packCart } from './cart.js';

const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

export function packVisit({ name, phone, email, address, lines }) {
  return JSON.stringify({
    name: text(name, 80).trim(),
    phone: text(phone, 30).trim(),
    email: text(email, 120).trim(),
    address: text(address, 240).trim(),
    lines: JSON.parse(packCart(lines)),
  });
}

export function readVisit(raw) {
  try {
    const v = JSON.parse(raw);
    if (!v || !text(v.name, 80) || !text(v.phone, 30) || !Array.isArray(v.lines)) return null;
    return {
      name: text(v.name, 80),
      phone: text(v.phone, 30),
      email: text(v.email, 120),
      address: text(v.address, 240),
      lines: v.lines,
    };
  } catch {
    return null;
  }
}

/** Stamps on the card, from the live loyalty offer. Null when the owner has no such offer. */
export function stampProgress(offer) {
  if (!offer || offer.rule_type !== 'loyalty_milestone') return null;
  const total = Math.max(1, Number(offer.required_prior_orders) || 1);
  const count = Math.max(0, Number(offer.qualifying_orders) || 0);
  const ready = Boolean(offer.eligible);
  return {
    total,
    filled: ready ? total : count % total,
    ready,
    reward: offer.reward_item_name ? `free ${offer.reward_item_name}` : offer.title,
  };
}

const DRINKS = ['Drinks', 'Breakfast Drinks'];
const DESSERTS = ['Desserts'];
const LIGHT = [...DRINKS, ...DESSERTS, 'Side Orders', 'Breakfast Sides'];

/** A drink and a dessert to go with a meal, skipping whatever is already in the order. */
export function pairingsFor(cartLines, menuItems) {
  const inCart = cartLines.map((l) => l.item.category);
  const meals = inCart.filter((c) => !LIGHT.includes(c));
  if (meals.length === 0) return [];
  const pick = (categories) => {
    if (inCart.some((c) => categories.includes(c))) return null;
    const found = menuItems.filter((m) => categories.includes(m.category));
    return found.find((m) => m.image_url) || found[0] || null;
  };
  const breakfastOnly = meals.every((c) =>
    ['Breakfast Platters', 'Omelettes', 'Bennies', 'Quick Favourites'].includes(c)
  );
  const drink = inCart.some((c) => DRINKS.includes(c))
    ? null
    : (breakfastOnly && pick(['Breakfast Drinks'])) || pick(['Drinks']);
  return [drink, breakfastOnly ? null : pick(DESSERTS)].filter(Boolean);
}
