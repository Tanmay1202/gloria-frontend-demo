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
    <section className="space-y-6">
      {/* Search + Category Filter Bar */}
      <div className="sticky top-[68px] z-20 rounded-2xl border border-cocoa-700 bg-cocoa-900/95 p-3.5 shadow-xl backdrop-blur-md">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-almond/70" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search schnitzel, cordon bleu, burger, poutine..."
              className="w-full rounded-xl border border-cocoa-700 bg-cocoa-950/90 py-2.5 pl-10 pr-3 text-sm text-cream placeholder:text-almond/50 focus:border-amberbavaria-500 focus:outline-none focus:ring-1 focus:ring-amberbavaria-500/40"
            />
          </div>

          <div className="flex items-center gap-2">
            {['V', 'GF'].map((tag) => {
              const active = dietaryFilter === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => onDietaryChange(active ? null : tag)}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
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

        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {['All', ...categories].map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onSelectCategory(cat)}
                className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold tracking-wide transition ${
                  active
                    ? 'bg-amberbavaria-500 text-cocoa-950 shadow-sm'
                    : 'border border-cocoa-700 bg-cocoa-950/60 text-almond hover:border-amberbavaria-500/40 hover:text-cream'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Menu Sections */}
      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-cocoa-700 bg-cocoa-900 p-12 text-center">
          <Utensils className="mx-auto h-8 w-8 text-amberbavaria-500/70" />
          <p className="mt-3 font-medium text-cream">No matching menu items</p>
          <p className="mt-1 text-sm text-almond">Try clearing your search or category filter.</p>
        </div>
      ) : (
        <div className="space-y-10">
          {categories
            .filter((cat) => activeCategory === 'All' || activeCategory === cat)
            .map((cat) => {
              const catItems = items.filter((item) => item.category === cat);
              if (catItems.length === 0) return null;

              return (
                <div key={cat} className="space-y-4">
                  <div className="flex items-baseline justify-between border-b border-cocoa-700 pb-2.5">
                    <h2 className="font-display text-2xl font-bold text-cream">{cat}</h2>
                    <span className="text-xs font-medium text-almond">
                      {catItems.length} {catItems.length === 1 ? 'selection' : 'selections'}
                    </span>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    {catItems.map((item) => {
                      const inCartQty = cartQuantityByItemId[item.id] || 0;
                      const activeGroups = (item.addon_group_ids || []).filter(
                        (gid) => addonGroupsById[gid]?.is_available !== false
                      );
                      const hasAddons = activeGroups.length > 0;

                      return (
                        <article
                          key={item.id}
                          className={`group flex flex-col overflow-hidden rounded-2xl border bg-cocoa-900 transition ${
                            inCartQty > 0
                              ? 'border-amberbavaria-500 ring-1 ring-amberbavaria-500/30 shadow-lg'
                              : 'border-cocoa-700 hover:border-amberbavaria-500/50'
                          }`}
                        >
                          {item.image_url && (
                            <div className="relative aspect-[16/10] w-full overflow-hidden bg-cocoa-950">
                              <img
                                src={item.image_url}
                                alt={item.name}
                                loading="lazy"
                                className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                              />
                              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-cocoa-900 via-transparent to-transparent opacity-80" />
                              <span className="absolute bottom-2.5 right-3 rounded-lg bg-cocoa-950/90 px-2.5 py-1 text-sm font-bold tabular-nums text-amberbavaria-400 ring-1 ring-amberbavaria-500/30">
                                {formatCAD(item.price_cents)}
                              </span>
                            </div>
                          )}

                          <div className="flex flex-1 flex-col justify-between p-4">
                            <div>
                              <div className="flex items-start justify-between gap-2">
                                <h3 className="font-display text-lg font-bold leading-snug text-cream">
                                  {item.name}
                                  {inCartQty > 0 && (
                                    <span className="ml-2 inline-flex items-center rounded-full bg-amberbavaria-500/20 px-2 py-0.5 font-sans text-[11px] font-bold text-amberbavaria-400">
                                      {inCartQty} in bag
                                    </span>
                                  )}
                                </h3>
                                {!item.image_url && (
                                  <span className="shrink-0 font-bold tabular-nums text-amberbavaria-400">
                                    {formatCAD(item.price_cents)}
                                  </span>
                                )}
                              </div>

                              {item.description && (
                                <p className="mt-1.5 text-xs leading-relaxed text-almond/90">
                                  {item.description}
                                </p>
                              )}

                              <div className="mt-2.5 flex flex-wrap gap-1.5">
                                {(item.dietary_tags || []).map((tag) => (
                                  <span
                                    key={tag}
                                    className="inline-flex items-center rounded border border-emerald-500/30 bg-emerald-950/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-300"
                                  >
                                    {tag}
                                  </span>
                                ))}
                                {hasAddons && (
                                  <span className="inline-flex items-center gap-1 rounded border border-amberbavaria-500/25 bg-cocoa-800 px-2 py-0.5 text-[10px] font-semibold text-amberbavaria-400">
                                    <SlidersHorizontal className="h-3 w-3" />
                                    Sides &amp; Add-ons
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="mt-4 flex items-center justify-between border-t border-cocoa-700/70 pt-3">
                              <span className="text-[11px] text-almond/60">
                                {hasAddons ? 'Customize meat & sides' : 'Prepared fresh'}
                              </span>

                              <button
                                type="button"
                                onClick={() => onItemClick(item)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-amberbavaria-500 px-3.5 py-2 text-xs font-bold text-cocoa-950 transition hover:bg-amberbavaria-400 active:scale-[0.98]"
                              >
                                <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                                {hasAddons ? 'Customize & Add' : 'Add to Order'}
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
