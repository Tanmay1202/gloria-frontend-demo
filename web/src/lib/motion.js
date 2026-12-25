import { flushSync } from 'react-dom';

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const onScreen = (el) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.bottom > 60 && r.top < window.innerHeight;
};
const NAME = 'dish-photo';

/** The photo of a dish that is on screen now, preferring the one that was just pressed. */
export function dishPhoto(id) {
  const all = [...document.querySelectorAll(`[data-dish="${id}"]`)].filter(onScreen);
  return (
    all.find((el) => el.closest('[data-dish-card]')?.contains(document.activeElement)) || all[0]
  );
}

/**
 * Runs a screen change so the dish photo grows into its page, or shrinks back to its card.
 * Browsers without view transitions, and people who prefer less motion, simply see the change.
 */
export function morphDish(id, update, { closing = false } = {}) {
  const card = dishPhoto(id);
  if (!document.startViewTransition || calm() || !card) {
    update();
    return;
  }
  if (!closing) card.style.viewTransitionName = NAME;
  const transition = document.startViewTransition(() => {
    card.style.viewTransitionName = '';
    flushSync(update);
    if (closing) card.style.viewTransitionName = NAME;
  });
  const clear = () => {
    card.style.viewTransitionName = '';
  };
  transition.finished.then(clear, clear);
  transition.ready.catch(() => {});
}

/** Sends a small copy of the photo to the order, so it is clear where the dish went. */
export function sendToOrder(imageUrl, from) {
  if (calm() || !from) return;
  requestAnimationFrame(() => {
    const target = [...document.querySelectorAll('[data-order-target]')].find(onScreen);
    if (!target) return;
    const to = target.getBoundingClientRect();
    const land = () =>
      target.animate?.(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }],
        {
          duration: 260,
          easing: 'ease-out',
        }
      );
    if (!imageUrl) {
      land();
      return;
    }
    const size = Math.min(150, Math.max(72, from.width * 0.5));
    const x = from.left + from.width / 2 - size / 2;
    const y = Math.min(
      window.innerHeight - size,
      Math.max(0, from.top + from.height / 2 - size / 2)
    );
    const dx = to.left + to.width / 2 - size / 2 - x;
    const dy = to.top + to.height / 2 - size / 2 - y;

    const dish = document.createElement('img');
    dish.src = imageUrl;
    dish.alt = '';
    dish.setAttribute('aria-hidden', 'true');
    dish.className = 'flying-dish';
    Object.assign(dish.style, {
      left: `${x}px`,
      top: `${y}px`,
      width: `${size}px`,
      height: `${size}px`,
    });
    document.body.append(dish);
    const lift = Math.min(90, Math.abs(dy) * 0.25 + 40);
    const flight = dish.animate(
      [
        { transform: 'translate(0, 0) scale(1)', opacity: 1 },
        {
          transform: `translate(${dx * 0.45}px, ${dy * 0.35 - lift}px) scale(0.85)`,
          opacity: 1,
          offset: 0.45,
        },
        { transform: `translate(${dx}px, ${dy}px) scale(0.18)`, opacity: 0.6 },
      ],
      { duration: 620, easing: 'cubic-bezier(0.45, 0, 0.3, 1)' }
    );
    flight.onfinish = () => {
      dish.remove();
      land();
    };
    flight.oncancel = () => dish.remove();
  });
}
