import React from 'react';
import { Plus, Search, Utensils, SlidersHorizontal } from 'lucide-react';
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
}) {
  return (
    <section className="space-y-5">
      {/* Search + Category Filter Bar */}
      <div className="sticky top-[68px] z-20 -mx-4 bg-cream/95 px-4 py-3 backdrop-blur-md sm:mx-0 sm:rounded-2xl sm:border sm:border-stone-200/80 sm:bg-white/95 sm:px-4 sm:shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search schnitzel, burger, poutine, lasagna..."
              className="w-full rounded-xl border border-stone-200 bg-cream/60 py-2 pl-9 pr-3 text-sm text-ink placeholder:text-stone-400 focus:border-gloria-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-gloria-500/15"
            />
          </div>

          <div className="flex items-center gap-1.5">
            {['V', 'GF'].map((tag) => {
              const active = dietaryFilter === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => onDietaryChange(active ? null : tag)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border-pine-600 bg-pine-600 text-white'
                      : 'border-stone-200 bg-white text-muted hover:border-stone-300 hover:text-ink'
                  }`}
                >
                  {tag === 'V' ? 'Vegetarian (V)' : 'Gluten-Free (GF)'}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
          {['All', ...categories].map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onSelectCategory(cat)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-gloria-500 text-white shadow-sm'
                    : 'bg-stone-100 text-muted hover:bg-stone-200/80 hover:text-ink'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Menu Grid */}
      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center">
          <Utensils className="mx-auto h-8 w-8 text-stone-400" />
          <p className="mt-3 font-medium text-ink">No matching menu items</p>
          <p className="mt-1 text-sm text-muted">Try clearing your search or category filter.</p>
        </div>
      ) : (
        <div className="space-y-7">
          {categories
            .filter((cat) => activeCategory === 'All' || activeCategory === cat)
            .map((cat) => {
              const catItems = items.filter((item) => item.category === cat);
              if (catItems.length === 0) return null;

              return (
                <div key={cat} className="space-y-3">
                  <div className="flex items-baseline justify-between border-b border-stone-200 pb-2">
                    <h2 className="font-display text-xl font-bold text-ink">{cat}</h2>
                    <span className="text-xs font-medium text-muted">
                      {catItems.length} {catItems.length === 1 ? 'item' : 'items'}
                    </span>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    {catItems.map((item) => {
                      const inCartQty = cartQuantityByItemId[item.id] || 0;
                      const activeGroups = (item.addon_group_ids || []).filter(
                        (gid) => addonGroupsById[gid]?.is_available !== false
                      );
                      const hasAddons = activeGroups.length > 0;

                      return (
                        <div
                          key={item.id}
                          className={`group flex flex-col justify-between rounded-2xl border bg-white p-4 transition ${
                            inCartQty > 0
                              ? 'border-gloria-500/70 ring-1 ring-gloria-500/20 shadow-sm'
                              : 'border-stone-200/90 hover:border-stone-300 hover:shadow-sm'
                          }`}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="font-semibold leading-snug text-ink">
                                {item.name}
                                {inCartQty > 0 && (
                                  <span className="ml-2 inline-flex items-center rounded-full bg-gloria-100 px-2 py-0.5 text-[11px] font-bold text-gloria-700">
                                    {inCartQty} in bag
                                  </span>
                                )}
                              </h3>
                              <span className="shrink-0 font-semibold tabular-nums text-ink">
                                {formatCAD(item.price_cents)}
                              </span>
                            </div>

                            {item.description && (
                              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                                {item.description}
                              </p>
                            )}

                            <div className="mt-2.5 flex flex-wrap gap-1.5">
                              {(item.dietary_tags || []).map((tag) => (
                                <span
                                  key={tag}
                                  className="inline-flex items-center rounded-md bg-pine-50 px-2 py-0.5 text-[11px] font-semibold text-pine-700"
                                >
                                  {tag}
                                </span>
                              ))}
                              {hasAddons && (
                                <span className="inline-flex items-center gap-1 rounded-md bg-gloria-50 px-2 py-0.5 text-[11px] font-semibold text-gloria-700">
                                  <SlidersHorizontal className="h-3 w-3" />
                                  Choices &amp; Add-ons
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="mt-4 flex items-center justify-between border-t border-stone-100 pt-3">
                            <span className="text-xs text-stone-400">
                              {hasAddons ? 'Customize add-ons' : 'Prepared fresh'}
                            </span>

                            <button
                              type="button"
                              onClick={() => onItemClick(item)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-gloria-500 active:scale-[0.98]"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              {hasAddons ? 'Customize & Add' : 'Add'}
                            </button>
                          </div>
                        </div>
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
