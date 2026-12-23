import React, { useState } from 'react';
import { Save, CheckCircle2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';

const DAYS = [
  { key: 'mon', label: 'Monday' },
  { key: 'tue', label: 'Tuesday' },
  { key: 'wed', label: 'Wednesday' },
  { key: 'thu', label: 'Thursday' },
  { key: 'fri', label: 'Friday' },
  { key: 'sat', label: 'Saturday' },
  { key: 'sun', label: 'Sunday' },
];

const CANADIAN_TIMEZONES = [
  'America/Vancouver',
  'America/Edmonton',
  'America/Winnipeg',
  'America/Toronto',
  'America/Halifax',
  'America/St_Johns',
];

export default function AdminSettingsTab({ settings, onSaved }) {
  const [form, setForm] = useState(() => ({
    name: settings?.name || 'Schnitzelz',
    tagline: settings?.tagline || '',
    address: settings?.address || '',
    phone: settings?.phone || '',
    hours_label: settings?.hours_label || '',
    tax_label: settings?.tax_label || 'GST (5%)',
    tax_rate_bps: settings?.tax_rate_bps ?? 500,
    timezone: settings?.timezone || 'America/Vancouver',
    estimated_prep_minutes: settings?.estimated_prep_minutes ?? 20,
    is_accepting_orders: settings?.is_accepting_orders !== false,
    delivery_enabled: settings?.delivery_enabled !== false,
    delivery_fee_dollars: ((settings?.delivery_fee_cents ?? 499) / 100).toFixed(2),
    delivery_min_dollars: ((settings?.delivery_min_order_cents ?? 2000) / 100).toFixed(2),
    free_delivery_dollars:
      settings?.free_delivery_above_cents != null
        ? (settings.free_delivery_above_cents / 100).toFixed(2)
        : '',
    opening_hours: settings?.opening_hours || {},
  }));
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [acceptingAtOpen] = useState(form.is_accepting_orders);

  const updateHour = (dayKey, field, val) => {
    setForm((prev) => ({
      ...prev,
      opening_hours: {
        ...prev.opening_hours,
        [dayKey]: {
          ...(prev.opening_hours[dayKey] || { open: '09:00', close: '21:00', closed: false }),
          [field]: val,
        },
      },
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSavedBanner(false);
    setSaveError('');
    const { data, error } = await supabase
      .from('restaurant_settings')
      .update({
        name: form.name.trim(),
        tagline: form.tagline.trim(),
        address: form.address.trim(),
        phone: form.phone.trim(),
        hours_label: form.hours_label.trim(),
        tax_label: form.tax_label.trim(),
        tax_rate_bps: Number(form.tax_rate_bps) || 0,
        timezone: form.timezone,
        estimated_prep_minutes: Number(form.estimated_prep_minutes) || 20,
        // Only sent when changed here, so saving hours never undoes a pause made on the app
        ...(form.is_accepting_orders !== acceptingAtOpen && {
          is_accepting_orders: form.is_accepting_orders,
        }),
        delivery_enabled: Boolean(form.delivery_enabled),
        delivery_fee_cents: Math.max(
          0,
          Math.round(Number.parseFloat(form.delivery_fee_dollars || '0') * 100)
        ),
        delivery_min_order_cents: Math.max(
          0,
          Math.round(Number.parseFloat(form.delivery_min_dollars || '0') * 100)
        ),
        free_delivery_above_cents: form.free_delivery_dollars
          ? Math.max(0, Math.round(Number.parseFloat(form.free_delivery_dollars) * 100))
          : null,
        opening_hours: form.opening_hours,
      })
      .eq('id', 1)
      .select()
      .single();

    setSaving(false);
    if (error || !data) {
      setSaveError('Not saved. Check the internet connection and try again.');
      return;
    }
    if (data) {
      onSaved(data);
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 3000);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-bold text-ink">Restaurant Profile (Synced with App &amp; Website)</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-muted">Restaurant Name</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-gloria-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted">Canadian Phone</label>
            <input
              type="text"
              required
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-gloria-500 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-muted">Address</label>
            <input
              type="text"
              required
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-gloria-500 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-muted">Website Tagline</label>
            <input
              type="text"
              value={form.tagline}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-gloria-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-bold text-ink">Canadian Tax, Timezone &amp; Operations</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-xs font-semibold text-muted">Tax Label</label>
            <input
              type="text"
              value={form.tax_label}
              onChange={(e) => setForm({ ...form, tax_label: e.target.value })}
              placeholder="GST (5%)"
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-gloria-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted">Tax Rate (%)</label>
            <input
              type="number"
              step="0.05"
              min="0"
              max="30"
              value={(form.tax_rate_bps / 100).toFixed(2)}
              onChange={(e) =>
                setForm({
                  ...form,
                  tax_rate_bps: Math.round(Number.parseFloat(e.target.value || '0') * 100),
                })
              }
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-gloria-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted">Canadian Timezone</label>
            <select
              value={form.timezone}
              onChange={(e) => setForm({ ...form, timezone: e.target.value })}
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-gloria-500 focus:outline-none"
            >
              {CANADIAN_TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted">Default Prep ETA (min)</label>
            <input
              type="number"
              min="5"
              max="120"
              value={form.estimated_prep_minutes}
              onChange={(e) => setForm({ ...form, estimated_prep_minutes: e.target.value })}
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-gloria-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl bg-stone-50 p-4">
          <div>
            <p className="text-sm font-bold text-ink">Accepting Online Orders</p>
            <p className="text-xs text-muted">
              Same live switch as the Android Order Receiver app.
            </p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-bold">
            <input
              type="checkbox"
              checked={form.is_accepting_orders}
              onChange={(e) => setForm({ ...form, is_accepting_orders: e.target.checked })}
              className="h-5 w-5 rounded border-stone-300 text-pine-500"
            />
            {form.is_accepting_orders ? 'OPEN' : 'PAUSED'}
          </label>
        </div>
      </div>

      {/* Delivery Configuration */}
      <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-ink">Delivery Settings</h2>
            <p className="text-xs text-muted">
              Control delivery availability, flat fee, minimum order, and free delivery threshold on checkout.
            </p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-ink">
            <input
              type="checkbox"
              checked={form.delivery_enabled}
              onChange={(e) => setForm({ ...form, delivery_enabled: e.target.checked })}
              className="h-5 w-5 rounded border-stone-300 text-pine-500"
            />
            {form.delivery_enabled ? 'DELIVERY ON' : 'DELIVERY OFF'}
          </label>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-muted">Delivery Fee (CAD $)</label>
            <input
              type="number"
              step="0.50"
              min="0"
              value={form.delivery_fee_dollars}
              onChange={(e) => setForm({ ...form, delivery_fee_dollars: e.target.value })}
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-gloria-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted">
              Minimum Order for Delivery (CAD $)
            </label>
            <input
              type="number"
              step="1.00"
              min="0"
              value={form.delivery_min_dollars}
              onChange={(e) => setForm({ ...form, delivery_min_dollars: e.target.value })}
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-gloria-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-muted">
              Free Delivery Over (CAD $, Optional)
            </label>
            <input
              type="number"
              step="1.00"
              min="0"
              placeholder="Always charge flat fee"
              value={form.free_delivery_dollars}
              onChange={(e) => setForm({ ...form, free_delivery_dollars: e.target.value })}
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-gloria-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-ink">Opening Hours</h2>
            <p className="text-xs text-muted">Customers can only order while you are open. Tick Closed for holidays.</p>
          </div>
          <input
            type="text"
            value={form.hours_label}
            onChange={(e) => setForm({ ...form, hours_label: e.target.value })}
            placeholder="Header hours summary"
            className="w-full sm:w-72 rounded-xl border border-stone-200 px-3 py-1.5 text-xs focus:border-gloria-500 focus:outline-none"
          />
        </div>

        <div className="mt-4 divide-y divide-stone-100">
          {DAYS.map(({ key, label }) => {
            const slot = form.opening_hours[key] || { open: '09:00', close: '21:00', closed: false };
            return (
              <div
                key={key}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm"
              >
                <span className="w-28 font-semibold text-ink">{label}</span>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-muted">
                  <input
                    type="checkbox"
                    checked={Boolean(slot.closed)}
                    onChange={(e) => updateHour(key, 'closed', e.target.checked)}
                    className="h-4 w-4 rounded border-stone-300"
                  />
                  Closed
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="time"
                    disabled={Boolean(slot.closed)}
                    value={slot.open || '09:00'}
                    onChange={(e) => updateHour(key, 'open', e.target.value)}
                    className="rounded-lg border border-stone-200 px-2.5 py-1 text-xs disabled:opacity-40"
                  />
                  <span className="text-xs text-muted">to</span>
                  <input
                    type="time"
                    disabled={Boolean(slot.closed)}
                    value={slot.close || '21:00'}
                    onChange={(e) => updateHour(key, 'close', e.target.value)}
                    className="rounded-lg border border-stone-200 px-2.5 py-1 text-xs disabled:opacity-40"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-end gap-3">
        {saveError && (
          <span role="alert" className="text-xs font-bold text-red-700">
            {saveError}
          </span>
        )}
        {savedBanner && (
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-pine-600">
            <CheckCircle2 className="h-4 w-4" />
            Settings saved &amp; synced live!
          </span>
        )}
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-gloria-500 px-6 py-3 text-sm font-bold text-white shadow-sm hover:bg-gloria-600 disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>
    </form>
  );
}
