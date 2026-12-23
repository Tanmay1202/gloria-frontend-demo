import React from 'react';
import { Plus, Search, Flame } from 'lucide-react';
import { formatCAD } from '../lib/format';
import BearMascot from './BearMascot';

export default function MenuSection({
  items,
  dietaryTags,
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
        <div className="no-scrollbar flex w-full gap-1.5 overflow-x-auto pb-0.5 sm:gap-2">
          {['All', ...categories].map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectCategory(cat)}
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
          <BearMascot variant="head" className="mx-auto h-24 w-auto" />
          <p className="mt-3 font-medium text-bark-900">No matching menu items</p>
          <p className="mt-1 text-sm text-bark-500">Try clearing your search or category filter.</p>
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
                  <div className="flex items-center justify-between gap-3 rounded-xl bg-brand-700 px-4 py-2.5 sm:px-5 sm:py-3">
                    <h2 className="font-display text-xl text-white sm:text-3xl">{cat}</h2>
                    <span className="shrink-0 text-[11px] font-semibold text-white/85 sm:text-xs">
                      {catItems.length} {catItems.length === 1 ? 'dish' : 'dishes'}
                    </span>
                  </div>

                  {/* Text first, photo as a side thumbnail, so every dish can be read, not just seen */}
                  <div className="grid grid-cols-1 gap-2.5 sm:gap-4 md:grid-cols-2">
                    {catItems.map((item) => {
                      const inCartQty = cartQuantityByItemId[item.id] || 0;
                      const activeGroups = (item.addon_group_ids || []).filter(
                        (gid) => addonGroupsById[gid]?.is_available !== false
                      );
                      const hasAddons = activeGroups.length > 0;
                      const isSpicy = /spice|spicy|fiery|zinger|chili|thai/i.test(
                        `${item.name} ${item.description || ''}`
                      );

                      return (
                        <article
                          key={item.id}
                          className={`group flex min-w-0 gap-3 rounded-2xl border bg-white p-3 transition sm:gap-4 sm:p-4 ${
                            inCartQty > 0
                              ? 'border-brand-500 ring-1 ring-brand-500/40 shadow-lg'
                              : 'border-line hover:border-brand-500/50'
                          }`}
                        >
                          <div className="flex min-w-0 flex-1 flex-col">
                            <button
                              type="button"
                              onClick={() => handleInspect(item)}
                              className="text-left"
                            >
                              <h3 className="text-[15px] font-bold leading-snug text-bark-900 sm:text-lg">
                                {item.name}
                              </h3>
                              {item.description && (
                                <p className="mt-1 text-[13px] leading-relaxed text-bark-500 line-clamp-4">
                                  {item.description}
                                </p>
                              )}
                            </button>

                            {(isSpicy || (item.dietary_tags || []).length > 0) && (
                              <div className="mt-2 flex flex-wrap items-center gap-1.5">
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

                            <p className="mt-auto pt-2 text-[15px] font-bold tabular-nums text-brand-600 sm:text-base">
                              {formatCAD(item.price_cents)}
                              {inCartQty > 0 && (
                                <span className="ml-2 rounded-full bg-brand-500 px-2 py-0.5 text-[10px] font-extrabold text-white">
                                  {inCartQty}× in bag
                                </span>
                              )}
                            </p>
                          </div>

                          <div className="flex w-[6.5rem] shrink-0 flex-col justify-end gap-2 sm:w-32">
                            {item.image_url && (
                              <button
                                type="button"
                                onClick={() => handleInspect(item)}
                                aria-label={`View photo of ${item.name}`}
                                className="aspect-square w-full overflow-hidden rounded-xl bg-cream-50"
                              >
                                <img
                                  src={item.image_url}
                                  alt={item.name}
                                  loading="lazy"
                                  className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
                                />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onItemClick(item)}
                              aria-label={`${hasAddons ? 'Choose options for' : 'Add'} ${item.name}`}
                              className="inline-flex w-full items-center justify-center min-h-[40px] gap-1 rounded-xl bg-brand-500 px-2 py-2 text-xs font-bold text-white transition hover:bg-brand-700 active:scale-[0.98]"
                            >
                              <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                              {hasAddons ? 'Options' : 'Add'}
                            </button>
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
