import React from 'react';
import { Plus, Search, Utensils, SlidersHorizontal, Info, Flame } from 'lucide-react';
import { formatCAD } from '../lib/format';

export default function MenuSection({
  items,
  categories,
  activeCategory,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  dietaryFilter,
  onDietaryChange,
  cartQuantityByItemId,
  addonGroupsById,
  onItemClick,
  onInspectItem,
}) {
  const handleInspect = (item) => {
    if (onInspectItem) onInspectItem(item);
    else onItemClick(item);
  };

  return (
    <section className="min-w-0 space-y-4 sm:space-y-6">
      {/* Search & Dietary Bar (scrolls naturally so phone viewing area stays open) */}
      <div className="rounded-2xl border border-cocoa-700 bg-cocoa-900/95 p-2.5 shadow-lg sm:p-3.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-almond/70" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search schnitzel, burger, poutine..."
              className="w-full rounded-xl border border-cocoa-700 bg-cocoa-950/90 py-2 pl-9 pr-3 text-xs text-cream placeholder:text-almond/50 focus:border-amberbavaria-500 focus:outline-none focus:ring-1 focus:ring-amberbavaria-500/40 sm:py-2.5 sm:pl-10 sm:text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {['V', 'GF'].map((tag) => {
              const active = dietaryFilter === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => onDietaryChange(active ? null : tag)}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition sm:px-3 sm:py-2 sm:text-xs ${
                    active
                      ? 'border-amberbavaria-500 bg-amberbavaria-500 text-cocoa-950'
                      : 'border-cocoa-700 bg-cocoa-950/60 text-almond hover:border-amberbavaria-500/50 hover:text-cream'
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
      <div className="sticky top-[56px] z-20 -mx-1 bg-cocoa-950/95 px-1 py-2 backdrop-blur-md sm:top-[64px] sm:py-2.5">
        <div className="no-scrollbar flex w-full gap-1.5 overflow-x-auto pb-0.5 sm:gap-2">
          {['All', ...categories].map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onSelectCategory(cat)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold tracking-wide transition sm:px-4 sm:text-xs ${
                  active
                    ? 'bg-amberbavaria-500 text-cocoa-950 shadow-sm'
                    : 'border border-cocoa-700 bg-cocoa-900 text-almond hover:border-amberbavaria-500/40 hover:text-cream'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Menu Sections — Uber Eats style multi-dish 2-column compact tile grid on mobile */}
      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-cocoa-700 bg-cocoa-900 p-10 text-center">
          <Utensils className="mx-auto h-8 w-8 text-amberbavaria-500/70" />
          <p className="mt-3 font-medium text-cream">No matching menu items</p>
          <p className="mt-1 text-sm text-almond">Try clearing your search or category filter.</p>
        </div>
      ) : (
        <div className="space-y-6 sm:space-y-10">
          {categories
            .filter((cat) => activeCategory === 'All' || activeCategory === cat)
            .map((cat) => {
              const catItems = items.filter((item) => item.category === cat);
              if (catItems.length === 0) return null;

              return (
                <div key={cat} className="space-y-3 sm:space-y-4">
                  <div className="flex items-baseline justify-between border-b border-cocoa-700 pb-2">
                    <h2 className="font-display text-lg font-bold text-cream sm:text-2xl">{cat}</h2>
                    <span className="text-[11px] font-medium text-almond sm:text-xs">
                      {catItems.length} {catItems.length === 1 ? 'dish' : 'dishes'}
                    </span>
                  </div>

                  {/* 2 columns on mobile phones (shows 4-6 items per phone screen!) + 2 roomy columns on desktop */}
                  <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
                    {catItems.map((item) => {
                      const inCartQty = cartQuantityByItemId[item.id] || 0;
                      const activeGroups = (item.addon_group_ids || []).filter(
                        (gid) => addonGroupsById[gid]?.is_available !== false
                      );
                      const hasAddons = activeGroups.length > 0;
                      const isSpicy = /spice|fiery|zinger|chili|thai/i.test(
                        `${item.name} ${item.description || ''}`
                      );

                      return (
                        <article
                          key={item.id}
                          className={`group flex min-w-0 flex-col overflow-hidden rounded-xl border bg-cocoa-900 transition sm:rounded-2xl ${
                            inCartQty > 0
                              ? 'border-amberbavaria-500 ring-1 ring-amberbavaria-500/40 shadow-lg'
                              : 'border-cocoa-700 hover:border-amberbavaria-500/50'
                          }`}
                        >
                          {item.image_url && (
                            <button
                              type="button"
                              onClick={() => handleInspect(item)}
                              className="relative aspect-[4/3] w-full overflow-hidden bg-cocoa-950 text-left sm:aspect-[16/10]"
                            >
                              <img
                                src={item.image_url}
                                alt={item.name}
                                loading="lazy"
                                className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
                              />
                              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-cocoa-900 via-transparent to-transparent opacity-80" />

                              {inCartQty > 0 && (
                                <span className="absolute left-2 top-2 rounded-full bg-amberbavaria-500 px-2 py-0.5 text-[10px] font-extrabold text-cocoa-950 shadow">
                                  {inCartQty}× in bag
                                </span>
                              )}

                              <span className="absolute bottom-1.5 right-1.5 rounded-lg bg-cocoa-950/90 px-2 py-0.5 text-[11px] font-bold tabular-nums text-amberbavaria-400 ring-1 ring-amberbavaria-500/35 sm:bottom-2.5 sm:right-3 sm:px-2.5 sm:py-1 sm:text-sm">
                                {formatCAD(item.price_cents)}
                              </span>
                            </button>
                          )}

                          <div className="flex flex-1 flex-col justify-between p-2.5 sm:p-4">
                            <div>
                              <div className="flex items-start justify-between gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleInspect(item)}
                                  className="flex-1 text-left"
                                >
                                  <h3 className="font-display text-[13px] font-bold leading-snug text-cream line-clamp-2 sm:text-lg">
                                    {item.name}
                                  </h3>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleInspect(item)}
                                  aria-label={`View details for ${item.name}`}
                                  title="View photo, description & customize"
                                  className="mt-0.5 shrink-0 rounded-full p-0.5 text-almond/75 transition hover:bg-cocoa-800 hover:text-amberbavaria-400"
                                >
                                  <Info className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                                </button>
                              </div>

                              {!item.image_url && (
                                <p className="mt-1 text-xs font-bold tabular-nums text-amberbavaria-400 sm:text-sm">
                                  {formatCAD(item.price_cents)}
                                </p>
                              )}

                              {item.description && (
                                <p className="mt-1 hidden text-xs leading-relaxed text-almond/90 line-clamp-2 sm:block">
                                  {item.description}
                                </p>
                              )}

                              <div className="mt-1.5 flex flex-wrap items-center gap-1 sm:mt-2.5 sm:gap-1.5">
                                {isSpicy && (
                                  <span
                                    title="Spiced / Bold flavor"
                                    className="inline-flex items-center gap-0.5 rounded border border-red-500/35 bg-red-950/60 px-1.5 py-0.5 text-[9px] font-bold uppercase text-red-300 sm:text-[10px]"
                                  >
                                    <Flame className="h-2.5 w-2.5 text-red-400" />
                                    Spicy
                                  </span>
                                )}
                                {(item.dietary_tags || []).map((tag) => (
                                  <span
                                    key={tag}
                                    className="inline-flex items-center rounded border border-emerald-500/30 bg-emerald-950/60 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-emerald-300 sm:px-2 sm:text-[10px]"
                                  >
                                    {tag}
                                  </span>
                                ))}
                                {hasAddons && (
                                  <span className="hidden items-center gap-1 rounded border border-amberbavaria-500/25 bg-cocoa-800 px-2 py-0.5 text-[10px] font-semibold text-amberbavaria-400 sm:inline-flex">
                                    <SlidersHorizontal className="h-3 w-3" />
                                    Sides &amp; Add-ons
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="mt-2.5 flex items-center justify-between gap-1.5 border-t border-cocoa-700/70 pt-2 sm:mt-4 sm:pt-3">
                              <span className="hidden text-[11px] text-almond/60 sm:inline">
                                {hasAddons ? 'Customize meat & sides' : 'Prepared fresh'}
                              </span>

                              <button
                                type="button"
                                onClick={() => onItemClick(item)}
                                className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-amberbavaria-500 px-2.5 py-1.5 text-[11px] font-bold text-cocoa-950 transition hover:bg-amberbavaria-400 active:scale-[0.98] sm:w-auto sm:gap-1.5 sm:rounded-xl sm:px-3.5 sm:py-2 sm:text-xs"
                              >
                                <Plus className="h-3 w-3 stroke-[2.5] sm:h-3.5 sm:w-3.5" />
                                {hasAddons ? (
                                  <>
                                    <span className="sm:hidden">Options</span>
                                    <span className="hidden sm:inline">Customize &amp; Add</span>
                                  </>
                                ) : (
                                  <>
                                    <span className="sm:hidden">Add</span>
                                    <span className="hidden sm:inline">Add to Order</span>
                                  </>
                                )}
                              </button>
                            </div>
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
