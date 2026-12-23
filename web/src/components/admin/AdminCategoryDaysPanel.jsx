import React, { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import {
  ALL_DAYS,
  DAYS_OF_WEEK,
  categoryDays,
  formatDays,
  todayKey,
} from '../../lib/categoryDays';

const PRESETS = [
  { label: 'Every day', days: ALL_DAYS },
  { label: 'Wed – Sun', days: ['wed', 'thu', 'fri', 'sat', 'sun'] },
];

export default function AdminCategoryDaysPanel({ categories, schedules, timezone, onReload }) {
  const [savingCategory, setSavingCategory] = useState(null);
  const [error, setError] = useState('');
  const today = todayKey(timezone);

  const saveDays = async (category, days) => {
    setSavingCategory(category);
    setError('');
    const { error: saveError } = await supabase.from('menu_category_schedules').upsert({
      category,
      available_days: ALL_DAYS.filter((d) => days.includes(d)),
      updated_at: new Date().toISOString(),
    });
    if (saveError) setError(`Could not save ${category}: ${saveError.message}`);
    else await onReload();
    setSavingCategory(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-2xl border border-stone-200 bg-white p-4 text-sm shadow-sm">
        <CalendarDays className="mt-0.5 h-5 w-5 shrink-0 text-gloria-600" />
        <div>
          <p className="font-bold text-ink">Choose the days each category is sold</p>
          <p className="mt-0.5 text-xs text-muted">
            On the other days the category disappears from the website menu and cannot be ordered.
            Changes save right away.
          </p>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </p>
      )}

      <div className="divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
        {categories.map((category) => {
          const days = categoryDays(schedules, category);
          const openToday = days.includes(today);
          const busy = savingCategory !== null;
          return (
            <div
              key={category}
              className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between"
            >
              <div className="min-w-0">
                <h4 className="font-semibold text-ink">{category}</h4>
                <p className="mt-0.5 text-xs text-muted">
                  {formatDays(days)} ·{' '}
                  <span className={openToday ? 'font-bold text-pine-600' : 'font-bold text-red-600'}>
                    {openToday ? 'On the menu today' : 'Hidden today'}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {DAYS_OF_WEEK.map((d) => {
                  const active = days.includes(d.id);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      disabled={busy}
                      aria-pressed={active}
                      aria-label={`${category} on ${d.label}`}
                      onClick={() =>
                        saveDays(
                          category,
                          active ? days.filter((x) => x !== d.id) : [...days, d.id]
                        )
                      }
                      className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition disabled:opacity-60 ${
                        active
                          ? 'border-ink bg-ink text-white'
                          : 'border-stone-200 text-stone-500 hover:border-stone-400'
                      }`}
                    >
                      {d.label}
                    </button>
                  );
                })}
                <span className="mx-1 hidden h-5 w-px bg-stone-200 sm:block" />
                {PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    disabled={busy}
                    onClick={() => saveDays(category, p.days)}
                    className="rounded-lg px-2 py-1.5 text-xs font-semibold text-gloria-700 hover:bg-gloria-50 disabled:opacity-60"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
