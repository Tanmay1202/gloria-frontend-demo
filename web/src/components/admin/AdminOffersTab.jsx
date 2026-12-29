import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  ChevronLeft,
  DollarSign,
  Gift,
  Plus,
  SlidersHorizontal,
  Sparkles,
  TriangleAlert,
  X,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatCAD, formatGloriaDateTime } from '../../lib/format';
import { ALL_DAYS, DAYS_OF_WEEK } from '../../lib/categoryDays';
import {
  AUDIENCES,
  CUSTOM_KIND,
  OFFER_KINDS,
  audienceOf,
  describeOffer,
  formToPayload,
  freeOrderWarning,
  kindFor,
  loyaltyProgress,
  newCustomForm,
  newOfferForm,
  offerExample,
  offerStatus,
  offerToForm,
  validateOffer,
} from '../../lib/offers';

const KIND_ICONS = {
  discount: DollarSign,
  free_item: Gift,
  first_order: Sparkles,
  loyalty: Award,
  custom: SlidersHorizontal,
};

const STATUS_STYLES = {
  Running: 'bg-pine-50 text-pine-700',
  Scheduled: 'bg-blue-50 text-blue-700',
  Off: 'bg-stone-100 text-stone-600',
  Ended: 'bg-stone-100 text-stone-600',
  'Used up': 'bg-amber-50 text-amber-800',
};

const inputClass =
  'mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm text-ink focus:border-gloria-500 focus:outline-none';

function Field({ label, hint, children }) {
  return (
    <label className="block text-sm font-semibold text-ink">
      {label}
      {children}
      {hint && <span className="mt-1 block text-xs font-normal text-muted">{hint}</span>}
    </label>
  );
}

function Choices({ label, value, options, onChange }) {
  return (
    <fieldset>
      <legend className="text-sm font-semibold text-ink">{label}</legend>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={value === o.id}
            onClick={() => onChange(o.id)}
            className={`rounded-xl border px-3.5 py-2 text-sm font-semibold ${
              value === o.id
                ? 'border-gloria-500 bg-gloria-50 text-gloria-700'
                : 'border-stone-200 text-stone-600 hover:border-stone-400'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Check({ checked, onChange, children }) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 text-sm text-ink">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 rounded text-gloria-500"
      />
      {children}
    </label>
  );
}

export default function AdminOffersTab({ menuItems, settings }) {
  const tz = settings?.timezone || 'America/Vancouver';
  const [offers, setOffers] = useState([]);
  const [redemptions, setRedemptions] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState(null); // null while choosing what kind of offer to make
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const loadOffersData = useCallback(async () => {
    if (!supabase) return;
    const [offersRes, redRes, custRes] = await Promise.all([
      supabase
        .from('offers')
        .select('*')
        .order('priority', { ascending: true })
        .order('created_at', { ascending: false }),
      supabase
        .from('offer_redemptions')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(1000),
      supabase.rpc('get_admin_customers', { p_start_date: null, p_end_date: null }),
    ]);
    if (offersRes.error) setError(`Could not load offers: ${offersRes.error.message}`);
    else setOffers(offersRes.data || []);
    if (!redRes.error) setRedemptions(redRes.data || []);
    if (!custRes.error) setCustomers(custRes.data?.customers || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadOffersData();
  }, [loadOffersData]);

  const itemsByCategory = useMemo(() => {
    const groups = {};
    menuItems.forEach((m) => {
      (groups[m.category] ||= []).push(m);
    });
    return Object.entries(groups);
  }, [menuItems]);

  const loyaltyOffer = offers.find((o) => o.is_active && o.rule_type === 'loyalty_milestone');
  const loyaltyList = useMemo(
    () => (loyaltyOffer ? loyaltyProgress(loyaltyOffer, customers, redemptions).slice(0, 10) : []),
    [loyaltyOffer, customers, redemptions]
  );

  const update = (changes) => {
    setFormError('');
    // Changing the offer asks again about free orders
    setForm((prev) => ({ ...prev, acceptFree: false, ...changes }));
  };

  const openDialog = (nextForm) => {
    setForm(nextForm);
    setFormError('');
    setDialogOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const problem = validateOffer(form);
    if (problem) {
      setFormError(problem);
      return;
    }
    if (warning && !form.acceptFree) {
      setFormError('Set a minimum order, or tick the box to say free orders are fine.');
      return;
    }
    setFormError('');
    setSaving(true);
    const payload = formToPayload(form, menuItems, tz);
    const { error: saveError } = form.id
      ? await supabase.from('offers').update(payload).eq('id', form.id)
      : await supabase.from('offers').insert(payload);
    setSaving(false);
    if (saveError) {
      setFormError(
        /promo_code/.test(saveError.message)
          ? `The code ${payload.promo_code} is already used by another offer.`
          : saveError.message
      );
      return;
    }
    setDialogOpen(false);
    loadOffersData();
  };

  const runOnOffer = async (offer, request) => {
    setBusyId(offer.id);
    setError('');
    const { error: actionError } = await request;
    if (actionError) setError(`Could not change "${offer.title}": ${actionError.message}`);
    else await loadOffersData();
    setBusyId(null);
  };

  const toggleActive = (offer) => {
    const risk = offer.is_active ? '' : freeOrderWarning(offer);
    if (risk && !window.confirm(`${risk} Switch on "${offer.title}" anyway?`)) return;
    runOnOffer(
      offer,
      supabase
        .from('offers')
        .update({ is_active: !offer.is_active, updated_at: new Date().toISOString() })
        .eq('id', offer.id)
    );
  };

  const deleteOffer = (offer) => {
    if (
      !window.confirm(
        `Delete "${offer.title}" and its usage history? This cannot be undone. To stop it for now, switch it off instead.`
      )
    )
      return;
    runOnOffer(offer, supabase.from('offers').delete().eq('id', offer.id));
  };

  const draft = form ? formToPayload(form, menuItems, tz) : null;
  const preview = form && !validateOffer(form) ? draft : null;
  const warning = draft ? freeOrderWarning(draft) : '';
  const example = preview ? offerExample(preview) : '';
  // Twice the discount, so customers always pay at least half
  const saferMinimum = draft
    ? String(((draft.discount_cents || draft.max_discount_cents || 0) * 2) / 100)
    : '0';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          Customers get the best offer they qualify for. Only one applies per order.
        </p>
        <button
          type="button"
          onClick={() => openDialog(null)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-gloria-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-ink"
        >
          <Plus className="h-4 w-4" />
          New offer
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </p>
      )}

      <div className="divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
        {loading ? (
          <p className="p-8 text-center text-sm text-muted">Loading offers...</p>
        ) : offers.length === 0 ? (
          <p className="p-10 text-center text-sm text-muted">
            No offers yet. Press &ldquo;New offer&rdquo; to make your first one.
          </p>
        ) : (
          offers.map((offer) => {
            const status = offerStatus(offer);
            return (
              <div key={offer.id} className="flex items-start gap-4 px-4 py-4 sm:px-5">
                <button
                  type="button"
                  role="switch"
                  aria-checked={offer.is_active}
                  aria-label={`${offer.title} on or off`}
                  disabled={busyId !== null}
                  onClick={() => toggleActive(offer)}
                  className={`relative mt-0.5 h-7 w-12 shrink-0 rounded-full transition disabled:opacity-60 ${
                    offer.is_active ? 'bg-pine-600' : 'bg-stone-300'
                  }`}
                >
                  <span
                    className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      offer.is_active ? 'translate-x-5' : ''
                    }`}
                  />
                </button>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-bold text-ink">{offer.title}</h3>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_STYLES[status]}`}
                    >
                      {status}
                    </span>
                  </div>
                  <p className="mt-0.5 text-sm text-stone-600">{describeOffer(offer)}</p>
                  {freeOrderWarning(offer) && (
                    <p className="mt-1 flex items-start gap-1.5 text-sm font-semibold text-amber-800">
                      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                      {freeOrderWarning(offer)}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-muted">
                    {offer.activation_mode === 'code' ? (
                      <>
                        Customer types code{' '}
                        <strong className="font-mono text-ink">{offer.promo_code}</strong>
                      </>
                    ) : (
                      'Added automatically'
                    )}
                    {' · '}Used {offer.total_redemptions || 0}
                    {offer.max_total_redemptions ? ` of ${offer.max_total_redemptions}` : ''} times
                  </p>
                  <div className="mt-2 flex gap-4 text-sm font-semibold">
                    <button
                      type="button"
                      onClick={() => openDialog(offerToForm(offer, tz))}
                      className="text-gloria-700 hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => deleteOffer(offer)}
                      className="text-red-600 hover:underline disabled:opacity-60"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {loyaltyOffer && (
        <details className="rounded-2xl border border-stone-200 bg-white px-5 py-4 shadow-sm">
          <summary className="cursor-pointer text-sm font-bold text-ink">
            Loyalty card progress
            {loyaltyList.some((c) => c.ready) && (
              <span className="ml-2 rounded-full bg-pine-50 px-2.5 py-0.5 text-xs text-pine-700">
                {loyaltyList.filter((c) => c.ready).length} ready for a reward
              </span>
            )}
          </summary>
          {loyaltyList.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No customers have earned stamps yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-stone-100 text-sm">
              {loyaltyList.map((c) => (
                <li key={c.phone_key} className="flex items-center justify-between gap-3 py-2.5">
                  <span>
                    <span className="font-semibold text-ink">{c.customer_name}</span>{' '}
                    <span className="text-muted">{c.customer_phone}</span>
                  </span>
                  <span className={c.ready ? 'font-bold text-pine-700' : 'text-stone-600'}>
                    {c.ready ? 'Reward on next order' : `${c.progress} of ${c.required} orders`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </details>
      )}

      {redemptions.length > 0 && (
        <details className="rounded-2xl border border-stone-200 bg-white px-5 py-4 shadow-sm">
          <summary className="cursor-pointer text-sm font-bold text-ink">Recently used</summary>
          <ul className="mt-3 divide-y divide-stone-100 text-sm">
            {redemptions.slice(0, 10).map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2.5">
                <span>
                  <span className="font-semibold text-ink">{r.reward_summary || 'Offer used'}</span>{' '}
                  <span className="text-muted">
                    {r.phone_key} · {formatGloriaDateTime(r.created_at, tz)}
                  </span>
                </span>
                <span className="font-bold tabular-nums text-pine-700">
                  {r.discount_cents > 0 ? `-${formatCAD(r.discount_cents)}` : 'Free item'}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {dialogOpen && (
        <div className="!mt-0 fixed inset-0 z-50 flex items-end justify-center bg-ink/55 backdrop-blur-sm sm:items-center sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={form?.id ? 'Edit offer' : 'New offer'}
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-ink">
                {!form
                  ? 'What do you want to offer?'
                  : form.id
                    ? 'Edit offer'
                    : form.custom
                      ? CUSTOM_KIND.title
                      : OFFER_KINDS.find((k) => k.id === form.kind).title}
              </h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setDialogOpen(false)}
                className="rounded-full p-1.5 text-muted hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {!form ? (
              <div className="mt-4 space-y-2.5">
                {[...OFFER_KINDS, CUSTOM_KIND].map((kind) => {
                  const Icon = KIND_ICONS[kind.id];
                  return (
                    <button
                      key={kind.id}
                      type="button"
                      onClick={() =>
                        setForm(
                          kind.id === 'custom'
                            ? newCustomForm(menuItems)
                            : newOfferForm(kind.id, menuItems)
                        )
                      }
                      className="flex w-full items-center gap-4 rounded-2xl border border-stone-200 p-4 text-left hover:border-gloria-500 hover:bg-gloria-50"
                    >
                      <Icon className="h-6 w-6 shrink-0 text-gloria-600" />
                      <span>
                        <span className="block font-bold text-ink">{kind.title}</span>
                        <span className="block text-sm text-muted">{kind.example}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <form onSubmit={handleSave} noValidate className="mt-4 space-y-5">
                {form.custom && (
                  <>
                    <Field
                      label="Offer name"
                      hint="What customers see, for example: Family Friday."
                    >
                      <input
                        type="text"
                        maxLength={80}
                        value={form.title}
                        onChange={(e) => update({ title: e.target.value })}
                        className={inputClass}
                      />
                    </Field>
                    <Field
                      label="Description (optional)"
                      hint="This is only wording. The choices below decide what checkout really does."
                    >
                      <textarea
                        rows={2}
                        value={form.description}
                        onChange={(e) => update({ description: e.target.value })}
                        placeholder={preview?.description}
                        className={inputClass}
                      />
                    </Field>
                  </>
                )}

                {(form.custom || form.id) && (
                  <Choices
                    label="Who gets it?"
                    value={audienceOf(form)}
                    onChange={(audience) => update({ kind: kindFor(audience, form.reward_type) })}
                    options={AUDIENCES}
                  />
                )}

                {form.kind === 'loyalty' && (
                  <Field label="Orders needed to earn the reward">
                    <input
                      type="number"
                      min={1}
                      value={form.required_prior_orders}
                      onChange={(e) => update({ required_prior_orders: e.target.value })}
                      className={inputClass}
                    />
                  </Field>
                )}

                {(form.custom || form.id || form.kind !== 'free_item') && (
                  <Choices
                    label="What do they get?"
                    value={form.reward_type}
                    onChange={(reward_type) =>
                      update({ reward_type, kind: kindFor(audienceOf(form), reward_type) })
                    }
                    options={[
                      { id: 'pct_discount', label: '% off' },
                      { id: 'fixed_discount', label: '$ off' },
                      ...(form.kind === 'discount' && !form.custom && !form.id
                        ? []
                        : [{ id: 'free_item', label: 'Free item' }]),
                    ]}
                  />
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  {form.reward_type === 'pct_discount' && (
                    <Field label="Percent off">
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={form.discount_pct}
                        onChange={(e) => update({ discount_pct: e.target.value })}
                        className={inputClass}
                      />
                    </Field>
                  )}
                  {form.reward_type === 'fixed_discount' && (
                    <Field label="Dollars off">
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        value={form.discount_dollars}
                        onChange={(e) => update({ discount_dollars: e.target.value })}
                        className={inputClass}
                      />
                    </Field>
                  )}
                  {form.reward_type === 'free_item' && (
                    <Field label="Free item">
                      <select
                        value={form.reward_menu_item_id}
                        onChange={(e) => update({ reward_menu_item_id: e.target.value })}
                        className={inputClass}
                      >
                        <option value="">Choose an item</option>
                        {itemsByCategory.map(([category, items]) => (
                          <optgroup key={category} label={category}>
                            {items.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name} ({formatCAD(m.price_cents)})
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </Field>
                  )}
                  <Field label="Minimum order ($)" hint="Before tax. Use 0 for no minimum.">
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={form.min_subtotal_dollars}
                      onChange={(e) => update({ min_subtotal_dollars: e.target.value })}
                      className={inputClass}
                    />
                  </Field>
                </div>

                {warning ? (
                  <div
                    role="alert"
                    className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
                  >
                    <p className="flex items-start gap-2 font-bold">
                      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                      {warning}
                    </p>
                    {saferMinimum !== '0' && (
                      <button
                        type="button"
                        onClick={() => update({ min_subtotal_dollars: saferMinimum })}
                        className="min-h-[40px] rounded-xl bg-amber-900 px-4 py-2 font-bold text-white hover:bg-ink"
                      >
                        Set the minimum order to ${saferMinimum}
                      </button>
                    )}
                    <Check
                      checked={Boolean(form.acceptFree)}
                      onChange={(acceptFree) => update({ acceptFree })}
                    >
                      I want these orders to be free
                    </Check>
                  </div>
                ) : (
                  example && <p className="text-sm text-muted">{example}</p>
                )}

                <Choices
                  label="How do they get it?"
                  value={form.activation_mode}
                  onChange={(activation_mode) => update({ activation_mode })}
                  options={[
                    { id: 'auto', label: 'Automatically' },
                    { id: 'code', label: 'With a promo code' },
                  ]}
                />
                {form.activation_mode === 'code' && (
                  <Field label="Promo code">
                    <input
                      type="text"
                      value={form.promo_code}
                      onChange={(e) => update({ promo_code: e.target.value.toUpperCase() })}
                      placeholder="WEEKEND15"
                      className={`${inputClass} font-mono uppercase`}
                    />
                  </Field>
                )}

                <details
                  open={form.custom}
                  className="rounded-2xl border border-stone-200 px-4 py-3"
                >
                  <summary className="cursor-pointer text-sm font-bold text-ink">
                    More options{' '}
                    <span className="font-normal text-muted">(days, dates, limits, wording)</span>
                  </summary>
                  <div className="mt-4 space-y-4">
                    <fieldset>
                      <legend className="text-sm font-semibold text-ink">Days it works</legend>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {DAYS_OF_WEEK.map((d) => {
                          const active = form.valid_days.includes(d.id);
                          return (
                            <button
                              key={d.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() =>
                                update({
                                  valid_days: ALL_DAYS.filter((x) =>
                                    x === d.id ? !active : form.valid_days.includes(x)
                                  ),
                                })
                              }
                              className={`rounded-lg border px-3 py-1.5 text-sm font-semibold ${
                                active
                                  ? 'border-ink bg-ink text-white'
                                  : 'border-stone-200 text-stone-500'
                              }`}
                            >
                              {d.label}
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="First day">
                        <input
                          type="date"
                          value={form.starts_at}
                          onChange={(e) => update({ starts_at: e.target.value })}
                          className={inputClass}
                        />
                      </Field>
                      <Field label="Last day">
                        <input
                          type="date"
                          value={form.ends_at}
                          onChange={(e) => update({ ends_at: e.target.value })}
                          className={inputClass}
                        />
                      </Field>
                      <Field label="Order type">
                        <select
                          value={form.eligible_order_type}
                          onChange={(e) => update({ eligible_order_type: e.target.value })}
                          className={inputClass}
                        >
                          <option value="all">All orders</option>
                          <option value="takeaway">Pickup only</option>
                          <option value="dine_in">Dine-in only</option>
                          <option value="delivery">Delivery only</option>
                        </select>
                      </Field>
                      <Field label="Stop after this many uses">
                        <input
                          type="number"
                          min={1}
                          value={form.max_total_redemptions}
                          onChange={(e) => update({ max_total_redemptions: e.target.value })}
                          placeholder="No limit"
                          className={inputClass}
                        />
                      </Field>
                      {form.reward_type === 'pct_discount' && (
                        <Field label="Most they can save ($)">
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={form.max_discount_dollars}
                            onChange={(e) => update({ max_discount_dollars: e.target.value })}
                            placeholder="No limit"
                            className={inputClass}
                          />
                        </Field>
                      )}
                    </div>

                    {form.kind === 'loyalty' && (
                      <>
                        <Check
                          checked={form.is_recurring}
                          onChange={(is_recurring) => update({ is_recurring })}
                        >
                          Start a new card after each reward
                        </Check>
                        <Check
                          checked={form.count_completed_only}
                          onChange={(count_completed_only) => update({ count_completed_only })}
                        >
                          Only count completed orders
                        </Check>
                      </>
                    )}
                    <Check
                      checked={form.show_on_storefront}
                      onChange={(show_on_storefront) => update({ show_on_storefront })}
                    >
                      Show this offer on the website
                    </Check>

                    {!form.custom && (
                      <Field
                        label="Name"
                        hint="Leave the wording boxes empty and we write them for you."
                      >
                        <input
                          type="text"
                          value={form.title}
                          onChange={(e) => update({ title: e.target.value })}
                          placeholder={preview?.title}
                          className={inputClass}
                        />
                      </Field>
                    )}
                    <Field label="Short label">
                      <input
                        type="text"
                        maxLength={40}
                        value={form.badge_text}
                        onChange={(e) => update({ badge_text: e.target.value })}
                        placeholder={preview?.badge_text}
                        className={inputClass}
                      />
                    </Field>
                    {!form.custom && (
                      <Field label="Description">
                        <input
                          type="text"
                          value={form.description}
                          onChange={(e) => update({ description: e.target.value })}
                          placeholder={preview?.description}
                          className={inputClass}
                        />
                      </Field>
                    )}
                  </div>
                </details>

                {preview && (
                  <div className="rounded-2xl bg-gloria-50 p-4 text-sm">
                    <p className="text-xs font-semibold text-gloria-700">Customers will see</p>
                    <p className="mt-1 font-bold text-ink">{preview.title}</p>
                    <p className="mt-0.5 text-stone-600">{preview.description}</p>
                  </div>
                )}

                {formError && (
                  <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
                    {formError}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2">
                  {form.id ? (
                    <span />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setForm(null);
                        setFormError('');
                      }}
                      className="inline-flex items-center gap-1 text-sm font-semibold text-stone-600 hover:text-ink"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Back
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-xl bg-gloria-700 px-6 py-2.5 text-sm font-bold text-white hover:bg-ink disabled:opacity-60"
                  >
                    {saving ? 'Saving...' : form.id ? 'Save changes' : 'Start offer'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
