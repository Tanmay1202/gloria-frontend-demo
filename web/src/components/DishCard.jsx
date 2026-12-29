import React from 'react';
import { Flame, Info } from 'lucide-react';
import { formatCAD } from '../lib/format';

/** One dish: photo on top with the price on it, then the name, description and order button. */
export default function DishCard({ item, inCart = 0, onOpen, onOrder }) {
  const isSpicy = /spice|spicy|fiery|zinger|chili|thai/i.test(
    `${item.name} ${item.description || ''}`
  );
  const tags = item.dietary_tags || [];
  const price = formatCAD(item.price_cents);

  return (
    <article
      data-dish-card
      className={`group flex min-w-0 flex-col overflow-hidden rounded-xl border bg-white transition sm:rounded-2xl ${
        inCart > 0
          ? 'border-brand-500 ring-1 ring-brand-500/40'
          : 'border-line hover:border-brand-500/60'
      }`}
    >
      {item.image_url && (
        <button
          type="button"
          onClick={() => onOpen(item)}
          aria-label={`View photo of ${item.name}`}
          className="relative aspect-[4/3] overflow-hidden bg-cream-50"
        >
          <img
            data-dish={item.id}
            src={item.image_url}
            alt={item.name}
            loading="lazy"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
          />
          <span className="absolute bottom-1.5 right-1.5 rounded-lg bg-cream-50 px-2 py-0.5 text-[11px] font-bold tabular-nums text-brand-600 ring-1 ring-brand-500/35 sm:hidden">
            {price}
          </span>
        </button>
      )}
      <div className="flex flex-1 flex-col justify-between p-2.5 sm:p-4">
        <div>
          <div className="flex items-start justify-between gap-1.5 sm:gap-2">
            <button type="button" onClick={() => onOpen(item)} className="min-w-0 flex-1 text-left">
              <h3 className="text-[13px] font-bold leading-snug text-bark-900 [overflow-wrap:anywhere] sm:text-base">
                {item.name}
              </h3>
            </button>
            {item.image_url && (
              <button
                type="button"
                onClick={() => onOpen(item)}
                aria-label={`Details for ${item.name}`}
                className="mt-0.5 shrink-0 rounded-full p-0.5 text-bark-500 hover:text-brand-700 sm:hidden"
              >
                <Info className="h-3.5 w-3.5" />
              </button>
            )}
            <span
              className={`shrink-0 text-[13px] font-bold tabular-nums text-brand-600 sm:inline sm:text-sm ${
                item.image_url ? 'hidden' : ''
              }`}
            >
              {price}
            </span>
          </div>
          {item.description && (
            <p className="mt-1.5 text-xs leading-relaxed text-bark-500 line-clamp-3">
              {item.description}
            </p>
          )}
          {(item.dine_in_only || isSpicy || tags.length > 0) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {item.dine_in_only && (
                <span className="rounded border border-honey-500 bg-honey-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-bark-900">
                  Dine-in only
                </span>
              )}
              {isSpicy && (
                <span className="inline-flex items-center gap-0.5 rounded border border-red-500/35 bg-red-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-red-700">
                  <Flame className="h-2.5 w-2.5 text-red-600" />
                  Spicy
                </span>
              )}
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-800"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => onOrder(item)}
          aria-label={`Order Now: ${item.name}${inCart > 0 ? `, ${inCart} in your order` : ''}`}
          className="mt-2.5 min-h-[40px] w-full rounded-lg border border-brand-500/40 bg-cream-50 py-1.5 text-[11px] font-bold text-brand-600 transition hover:bg-brand-500 hover:text-white active:scale-[0.98] sm:mt-4 sm:rounded-xl sm:py-2 sm:text-xs"
        >
          + Order Now
          {inCart > 0 && (
            <span className="ml-1.5 rounded-full bg-brand-500 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
              {inCart}×
            </span>
          )}
        </button>
      </div>
    </article>
  );
}
