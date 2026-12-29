import React, { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import DishCard from './DishCard';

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

                {/* Dishes with a photo come first, so the rows stay even */}
                <div className="grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-3">
                  {[...catItems]
                    .sort((x, y) => Boolean(y.image_url) - Boolean(x.image_url))
                    .map((item) => (
                      <DishCard
                        key={item.id}
                        item={item}
                        inCart={cartQuantityByItemId[item.id] || 0}
                        onOpen={handleInspect}
                        onOrder={onItemClick}
                      />
                    ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
