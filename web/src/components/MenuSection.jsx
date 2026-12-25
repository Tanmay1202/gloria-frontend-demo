import React, { useEffect, useRef, useState } from 'react';
import { Search, Flame } from 'lucide-react';
import { formatCAD } from '../lib/format';
import PlatePhoto from './PlatePhoto';

const sectionId = (category) => `menu-${category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
const BAR_BOTTOM = 124;

/** Goes to a part of the menu. Long trips are instant, so nobody waits for 80 dishes to roll by. */
export function goToCategory(category) {
  const el = document.getElementById(sectionId(category));
  if (!el) return;
  const top = el.getBoundingClientRect().top + window.scrollY - BAR_BOTTOM;
  const far = Math.abs(top - window.scrollY) > window.innerHeight * 3;
  window.scrollTo({ top, behavior: far ? 'instant' : 'smooth' });
}

export default function MenuSection({
  items,
  dietaryTags,
  categories,
  searchQuery,
  onSearchChange,
  dietaryFilter,
  onDietaryChange,
  cartQuantityByItemId,
  onItemClick,
  onInspectItem,
}) {
  const handleInspect = (item) => {
    if (onInspectItem) onInspectItem(item);
    else onItemClick(item);
  };

  const barRef = useRef(null);
  const [here, setHere] = useState(null);
  const shown = categories.filter((cat) => items.some((item) => item.category === cat));
  const shownKey = shown.join('|');

  // Highlights the part of the menu being read
  useEffect(() => {
    let frame = 0;
    const look = () => {
      frame = 0;
      const names = shownKey.split('|').filter(Boolean);
      let current = names[0];
      for (const name of names) {
        const el = document.getElementById(sectionId(name));
        if (el && el.getBoundingClientRect().top <= BAR_BOTTOM + 24) current = name;
      }
      setHere(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(look);
    };
    look();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [shownKey]);

  useEffect(() => {
    const bar = barRef.current;
    const pill = bar?.querySelector('[aria-current]');
    if (!pill) return;
    bar.scrollTo({
      left: pill.offsetLeft - (bar.clientWidth - pill.offsetWidth) / 2,
      behavior: 'smooth',
    });
  }, [here]);

  return (
    <section className="min-w-0 space-y-3">
      {/* Search & Dietary Bar (scrolls naturally so phone viewing area stays open) */}
      <div className="rounded-2xl border border-line bg-white p-2.5 shadow-lg sm:p-3.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-bark-500" />
            <input
              type="search"
              aria-label="Search the menu"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search schnitzel, burger, poutine..."
              className="w-full rounded-xl border border-line bg-cream-50 py-2 pl-9 pr-3 text-xs text-bark-900 placeholder:text-bark-500/80 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500/40 sm:py-2.5 sm:pl-10 sm:text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {dietaryTags.map((tag) => {
              const active = dietaryFilter === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onDietaryChange(active ? null : tag)}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition sm:px-3 sm:py-2 sm:text-xs ${
                    active
                      ? 'border-brand-500 bg-brand-500 text-white'
                      : 'border-line bg-cream-50 text-bark-500 hover:border-brand-500/50 hover:text-bark-900'
                  }`}
                >
                  {tag === 'V' ? 'Vegetarian (V)' : 'Gluten-Free (GF)'}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Slim Sticky Category Pill Bar pinned cleanly below Header with zero overlap */}
      <div className="sticky top-[56px] z-20 -mx-1 bg-cream-50 px-1 py-2 backdrop-blur-md sm:top-[64px] sm:py-2.5">
        <div
          ref={barRef}
          role="navigation"
          aria-label="Menu sections"
          className="no-scrollbar relative flex w-full gap-1.5 overflow-x-auto pb-0.5 sm:gap-2"
        >
          {shown.map((cat) => {
            const active = here === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-current={active ? 'true' : undefined}
                onClick={() => goToCategory(cat)}
                className={`min-h-[36px] shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold tracking-wide transition sm:px-4 sm:text-xs ${
                  active
                    ? 'bg-brand-500 text-white shadow-sm'
                    : 'border border-line bg-white text-bark-500 hover:border-brand-500/40 hover:text-bark-900'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-white p-10 text-center">
          <p className="font-medium text-bark-900">No matching menu items</p>
          <p className="mt-1 text-sm text-bark-500">
            Try another word, or clear the search and filters.
          </p>
        </div>
      ) : (
        <div className="space-y-7 sm:space-y-9">
          {shown.map((cat) => {
            const catItems = items.filter((item) => item.category === cat);
            if (catItems.length === 0) return null;

            return (
              <div key={cat} id={sectionId(cat)} className="space-y-2.5 sm:space-y-3">
                <div className="flex items-baseline justify-between gap-3 border-b-2 border-brand-700 pb-1.5">
                  <h2 className="font-display text-2xl leading-tight text-brand-700 sm:text-[1.75rem]">
                    {cat}
                  </h2>
                  <span className="shrink-0 text-xs font-medium text-bark-500">
                    {catItems.length} {catItems.length === 1 ? 'dish' : 'dishes'}
                  </span>
                </div>

                {/* Text first, photo as a side thumbnail, so every dish can be read, not just seen */}
                <div className="grid grid-cols-1 gap-2.5 sm:gap-3 md:grid-cols-2">
                  {catItems.map((item) => {
                    const inCartQty = cartQuantityByItemId[item.id] || 0;
                    const isSpicy = /spice|spicy|fiery|zinger|chili|thai/i.test(
                      `${item.name} ${item.description || ''}`
                    );

                    return (
                      <article
                        key={item.id}
                        data-dish-card
                        className={`flex min-w-0 flex-col gap-2.5 rounded-2xl border bg-white p-3 transition md:last:odd:col-span-2 ${
                          inCartQty > 0
                            ? 'border-brand-500 ring-1 ring-brand-500/40 shadow-lg'
                            : 'border-line hover:border-brand-500/50'
                        }`}
                      >
                        <div
                          className={`grid flex-1 grid-rows-[1fr_auto] gap-x-3 gap-y-2.5 ${item.image_url ? 'grid-cols-[minmax(0,1fr)_42%] sm:grid-cols-[minmax(0,1fr)_minmax(0,min(42%,11rem))]' : 'grid-cols-1'}`}
                        >
                          <div className="col-start-1 row-start-1 min-w-0">
                            <button
                              type="button"
                              onClick={() => handleInspect(item)}
                              className="w-full text-left"
                            >
                              <h3 className="text-[15px] font-bold leading-snug text-bark-900 sm:text-base">
                                {item.name}
                              </h3>
                              {item.description && (
                                <p className="mt-1 text-[13px] leading-snug text-bark-500 line-clamp-5">
                                  {item.description}
                                </p>
                              )}
                            </button>

                            {(item.dine_in_only ||
                              isSpicy ||
                              (item.dietary_tags || []).length > 0) && (
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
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
                                {(item.dietary_tags || []).map((tag) => (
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

                          <div
                            className={`${item.image_url ? 'col-span-2 col-start-1 row-start-2 xl:col-span-1 xl:col-start-1' : ''} flex items-center justify-between gap-2`}
                          >
                            <p className="text-base font-bold tabular-nums text-brand-600">
                              {formatCAD(item.price_cents)}
                              {inCartQty > 0 && (
                                <span className="ml-1.5 whitespace-nowrap rounded-full bg-brand-500 px-2 py-0.5 text-[10px] font-extrabold text-white">
                                  {inCartQty}×
                                </span>
                              )}
                            </p>
                            <button
                              type="button"
                              onClick={() => onItemClick(item)}
                              aria-label={`Order Now: ${item.name}`}
                              className="min-h-[40px] shrink-0 rounded-xl bg-brand-500 px-5 py-2 text-xs font-bold text-white transition hover:bg-brand-700 active:scale-[0.98]"
                            >
                              Order Now
                            </button>
                          </div>

                          {item.image_url && (
                            <button
                              type="button"
                              onClick={() => handleInspect(item)}
                              aria-label={`View photo of ${item.name}`}
                              className="col-start-2 row-start-1 xl:row-span-2 xl:row-start-1"
                            >
                              <PlatePhoto
                                src={item.image_url}
                                alt={item.name}
                                dishId={item.id}
                                className="aspect-[4/3] min-h-full w-full rounded-xl"
                              />
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
