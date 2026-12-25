import React, { useMemo, useRef, useState } from 'react';
import { X, Plus, Minus, Check } from 'lucide-react';
import { formatCAD } from '../lib/format';
import { useDialog } from '../lib/useDialog';
import { picksNeeded } from '../lib/cart';
import PlatePhoto from './PlatePhoto';

export default function ItemCustomizeModal({
  item,
  addonGroups,
  addonOptionsByGroup,
  editing,
  onClose,
  onConfirm,
}) {
  const dialogRef = useDialog(onClose);
  const groupRefs = useRef({});
  const [showMissing, setShowMissing] = useState(false);
  // Nothing is chosen for the customer unless there is only one possible choice
  const [selectedByGroup, setSelectedByGroup] = useState(() => {
    const initial = {};
    for (const g of addonGroups) {
      const open = (addonOptionsByGroup[g.id] || []).filter((o) => o.is_available);
      const before = (editing?.addons || []).map((a) => a.id);
      const kept = open.filter((o) => before.includes(o.id)).map((o) => o.id);
      if (kept.length > 0) initial[g.id] = kept;
      else if (g.is_required && open.length === 1) initial[g.id] = [open[0].id];
    }
    return initial;
  });
  const [quantity, setQuantity] = useState(editing?.quantity || 1);
  const [notes, setNotes] = useState(editing?.notes || '');

  const selectedOptions = useMemo(() => {
    const list = [];
    for (const group of addonGroups) {
      const ids = selectedByGroup[group.id] || [];
      const opts = addonOptionsByGroup[group.id] || [];
      for (const id of ids) {
        const found = opts.find((o) => o.id === id && o.is_available);
        if (found) {
          list.push({ ...found, group_name: group.name });
        }
      }
    }
    return list;
  }, [addonGroups, addonOptionsByGroup, selectedByGroup]);

  const addonsTotalCents = selectedOptions.reduce((sum, o) => sum + o.price_cents, 0);
  const lineTotalCents = (item.price_cents + addonsTotalCents) * quantity;

  const toggleOption = (group, optionId) => {
    setSelectedByGroup((prev) => {
      const current = prev[group.id] || [];
      if (group.selection_type === 'single') {
        if (current.includes(optionId) && !group.is_required) {
          return { ...prev, [group.id]: [] };
        }
        return { ...prev, [group.id]: [optionId] };
      }

      if (current.includes(optionId)) {
        return { ...prev, [group.id]: current.filter((id) => id !== optionId) };
      }
      if (group.max_select && current.length >= group.max_select) {
        return prev;
      }
      return { ...prev, [group.id]: [...current, optionId] };
    });
  };

  const missingGroups = addonGroups.filter(
    (g) =>
      (selectedByGroup[g.id] || []).length <
      picksNeeded(g, (addonOptionsByGroup[g.id] || []).filter((o) => o.is_available).length)
  );

  const handleConfirm = () => {
    if (missingGroups.length > 0) {
      setShowMissing(true);
      const el = groupRefs.current[missingGroups[0].id];
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el?.querySelector('button')?.focus({ preventScroll: true });
      return;
    }
    onConfirm({ item, quantity, notes: notes.trim(), addons: selectedOptions });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-bark-900/50 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={item.name}
        tabIndex={-1}
        className="sheet-in flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-line bg-white text-bark-900 shadow-2xl focus:outline-none sm:rounded-3xl"
      >
        {/* Dish Banner if photo exists */}
        {item.image_url && (
          <div className="relative shrink-0">
            <PlatePhoto
              src={item.image_url}
              alt={item.name}
              eager
              className="dish-photo-open h-[30dvh] max-h-72 w-full"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-full bg-cream-50 text-bark-900 shadow"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        )}

        {/* Header */}
        <div className="flex items-start justify-between border-b border-line px-6 py-4">
          <div>
            <h3 className="font-display text-xl font-bold text-bark-900">{item.name}</h3>
            <p className="mt-0.5 text-sm font-bold text-brand-600 tabular-nums">
              {formatCAD(item.price_cents)}
            </p>
            {item.description && (
              <p className="mt-1 text-xs leading-relaxed text-bark-500">{item.description}</p>
            )}
          </div>
          {!item.image_url && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-bark-500 hover:bg-honey-50 hover:text-bark-900"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Add-on Groups */}
        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">
          {addonGroups.map((group) => {
            const options = (addonOptionsByGroup[group.id] || []).filter((o) => o.is_available);
            if (options.length === 0) return null;
            const picked = selectedByGroup[group.id] || [];
            const single = group.selection_type === 'single';
            const need = picksNeeded(group, options.length);
            const full = !single && group.max_select && picked.length >= group.max_select;
            const missing = showMissing && missingGroups.includes(group);

            return (
              <div
                key={group.id}
                ref={(el) => {
                  groupRefs.current[group.id] = el;
                }}
                role={single ? 'radiogroup' : 'group'}
                aria-label={group.name}
                className="space-y-2"
              >
                <div className="flex items-center justify-between gap-3">
                  <h4 className="text-sm font-bold text-bark-900">{group.name}</h4>
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      missing
                        ? 'border-brand-500 bg-brand-500 text-white'
                        : 'border-line bg-cream-50 text-bark-500'
                    }`}
                  >
                    {group.selection_type === 'single'
                      ? group.is_required
                        ? 'Choose 1 (Required)'
                        : options.length === 1
                          ? 'Optional'
                          : 'Optional · Choose 1'
                      : need > 1
                        ? `${picked.length} of ${need} chosen`
                        : group.max_select
                          ? `Select up to ${group.max_select}`
                          : 'Optional'}
                  </span>
                </div>

                <div className="space-y-1.5">
                  {options.map((opt) => {
                    const checked = picked.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role={single ? 'radio' : 'checkbox'}
                        aria-checked={checked}
                        disabled={Boolean(full && !checked)}
                        onClick={() => toggleOption(group, opt.id)}
                        className={`disabled:opacity-50 flex w-full items-center justify-between min-h-[44px] rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${
                          checked
                            ? 'border-brand-500 bg-brand-50 text-bark-900'
                            : missing
                              ? 'border-brand-500/60 bg-white text-bark-900'
                              : 'border-line bg-cream-50 text-bark-900 hover:border-honey-500'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <span
                            className={`flex h-5 w-5 items-center justify-center border ${
                              group.selection_type === 'single' ? 'rounded-full' : 'rounded-md'
                            } ${
                              checked
                                ? 'border-brand-500 bg-brand-500 text-white'
                                : 'border-honey-500 bg-white'
                            }`}
                          >
                            {checked && <Check className="h-3 w-3 stroke-[3]" />}
                          </span>
                          <span className="font-medium">{opt.name}</span>
                        </span>
                        <span className="text-xs font-semibold tabular-nums text-brand-600">
                          {opt.price_cents > 0 ? `+${formatCAD(opt.price_cents)}` : 'Included'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          <label className="block text-sm font-bold text-bark-900">
            Note for the kitchen (optional)
            <input
              type="text"
              maxLength={140}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Gravy on the side, extra crispy"
              className="mt-1.5 w-full rounded-xl border border-line bg-cream-50 px-3 py-2 text-sm font-normal text-bark-900 placeholder:text-bark-500/80 focus:border-brand-500 focus:outline-none"
            />
          </label>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-line bg-cream-50 px-4 py-3 sm:px-6 sm:py-4">
          <div className="inline-flex items-center gap-2 rounded-xl border border-line bg-white p-1">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              aria-label="One less"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-bark-900 hover:bg-honey-50"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="min-w-[24px] text-center text-sm font-bold tabular-nums text-bark-900">
              {quantity}
            </span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(50, q + 1))}
              aria-label="One more"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-bark-900 hover:bg-honey-50"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleConfirm}
            className="min-h-[48px] flex-1 rounded-xl bg-brand-500 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-brand-700"
          >
            {showMissing && missingGroups.length > 0
              ? `Choose: ${missingGroups[0].name}`
              : `${editing ? 'Save changes' : 'Add to order'} · ${formatCAD(lineTotalCents)}`}
          </button>
        </div>
      </div>
    </div>
  );
}
