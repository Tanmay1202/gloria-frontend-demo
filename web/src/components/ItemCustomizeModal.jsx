import React, { useMemo, useState } from 'react';
import { X, Plus, Minus, Check } from 'lucide-react';
import { formatCAD } from '../lib/format';

export default function ItemCustomizeModal({
  item,
  addonGroups,
  addonOptionsByGroup,
  onClose,
  onConfirm,
}) {
  const [selectedByGroup, setSelectedByGroup] = useState(() => {
    const initial = {};
    for (const g of addonGroups) {
      if (g.selection_type === 'single' && g.is_required) {
        const first = (addonOptionsByGroup[g.id] || []).find((o) => o.is_available);
        if (first) initial[g.id] = [first.id];
      }
    }
    return initial;
  });
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState('');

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

  const missingRequired = addonGroups.some(
    (g) => g.is_required && (selectedByGroup[g.id] || []).length === 0
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/55 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-stone-100 px-6 py-4">
          <div>
            <h3 className="font-display text-xl font-bold text-ink">{item.name}</h3>
            <p className="mt-0.5 text-sm font-semibold text-gloria-600 tabular-nums">
              {formatCAD(item.price_cents)} base
            </p>
            {item.description && (
              <p className="mt-1 text-xs text-muted">{item.description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-muted hover:bg-stone-100 hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Add-on Groups */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-4">
          {addonGroups.map((group) => {
            const options = (addonOptionsByGroup[group.id] || []).filter((o) => o.is_available);
            if (options.length === 0) return null;
            const picked = selectedByGroup[group.id] || [];

            return (
              <div key={group.id} className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-ink">{group.name}</h4>
                  <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-semibold text-muted">
                    {group.selection_type === 'single'
                      ? group.is_required
                        ? 'Choose 1 (Required)'
                        : 'Optional · Choose 1'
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
                        onClick={() => toggleOption(group, opt.id)}
                        className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${
                          checked
                            ? 'border-gloria-500 bg-gloria-50/70 text-ink ring-1 ring-gloria-500/30'
                            : 'border-stone-200 bg-white text-ink hover:border-stone-300'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <span
                            className={`flex h-5 w-5 items-center justify-center border ${
                              group.selection_type === 'single' ? 'rounded-full' : 'rounded-md'
                            } ${
                              checked
                                ? 'border-gloria-500 bg-gloria-500 text-white'
                                : 'border-stone-300 bg-white'
                            }`}
                          >
                            {checked && <Check className="h-3 w-3 stroke-[3]" />}
                          </span>
                          <span className="font-medium">{opt.name}</span>
                        </span>
                        <span className="text-xs font-semibold tabular-nums text-muted">
                          {opt.price_cents > 0 ? `+${formatCAD(opt.price_cents)}` : 'Included'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
              Special Kitchen Note (Optional)
            </label>
            <input
              type="text"
              maxLength={140}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Sauce on the side, extra crispy"
              className="mt-1.5 w-full rounded-xl border border-stone-200 bg-cream/50 px-3 py-2 text-sm text-ink placeholder:text-stone-400 focus:border-gloria-500 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-4 border-t border-stone-100 bg-stone-50/70 px-6 py-4">
          <div className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-ink hover:bg-stone-100"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="min-w-[24px] text-center text-sm font-bold tabular-nums">
              {quantity}
            </span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(50, q + 1))}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-ink hover:bg-stone-100"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            disabled={missingRequired}
            onClick={() =>
              onConfirm({
                item,
                quantity,
                notes: notes.trim(),
                addons: selectedOptions,
              })
            }
            className="flex-1 rounded-xl bg-gloria-500 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-gloria-600 disabled:bg-stone-300"
          >
            Add to Order · {formatCAD(lineTotalCents)}
          </button>
        </div>
      </div>
    </div>
  );
}
