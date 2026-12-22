import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Gift,
  Plus,
  Sparkles,
  Tag,
  Trash2,
  Edit3,
  Copy,
  Check,
  X,
  Award,
  Percent,
  DollarSign,
  Power,
  Users,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatCAD, formatGloriaDateTime } from '../../lib/format';

const RULE_TYPES = [
  {
    id: 'loyalty_milestone',
    label: 'Loyalty Punch Card (N+1)',
    hint: 'e.g. Complete 10 orders -> Free item or discount on order #11',
  },
  {
    id: 'first_order',
    label: 'First-Time Customer Welcome',
    hint: 'Automatically rewards brand-new guests on their 1st order',
  },
  {
    id: 'pct_discount',
    label: 'Percentage Discount (% Off)',
    hint: 'e.g. 15% off orders over $30 (Auto or Promo Code)',
  },
  {
    id: 'fixed_discount',
    label: 'Fixed Dollar Off ($ Off)',
    hint: 'e.g. $5 off orders over $35',
  },
  {
    id: 'free_item_threshold',
    label: 'Spend $X -> Free Item',
    hint: 'e.g. Spend $50+ and get a free soup, side, or dessert',
  },
];

const DAYS_OF_WEEK = [
  { id: 'mon', label: 'Mon' },
  { id: 'tue', label: 'Tue' },
  { id: 'wed', label: 'Wed' },
  { id: 'thu', label: 'Thu' },
  { id: 'fri', label: 'Fri' },
  { id: 'sat', label: 'Sat' },
  { id: 'sun', label: 'Sun' },
];

function emptyOfferForm(menuItems) {
  const defaultItem =
    menuItems.find((m) => /dessert|strudel|cake|soup|fries/i.test(`${m.category} ${m.name}`)) ||
    menuItems[0] ||
    null;

  return {
    id: null,
    title: '',
    badge_text: '',
    description: '',
    rule_type: 'loyalty_milestone',
    activation_mode: 'auto',
    promo_code: '',
    required_prior_orders: 10,
    count_completed_only: true,
    is_recurring: true,
    reward_type: 'free_item',
    discount_pct: 10,
    discount_dollars: '5.00',
    max_discount_dollars: '',
    reward_menu_item_id: defaultItem?.id || '',
    min_subtotal_dollars: '0.00',
    eligible_order_type: 'all',
    valid_days: DAYS_OF_WEEK.map((d) => d.id),
    starts_at: '',
    ends_at: '',
    max_total_redemptions: '',
    show_on_storefront: true,
    is_active: true,
    priority: 50,
  };
}

export default function AdminOffersTab({ menuItems, settings }) {
  const tz = settings?.timezone || 'America/Vancouver';
  const [offers, setOffers] = useState([]);
  const [redemptions, setRedemptions] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(() => emptyOfferForm(menuItems));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [copiedCode, setCopiedCode] = useState(null);

  const loadOffersData = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    const [offersRes, redRes, custRes] = await Promise.all([
      supabase.from('offers').select('*').order('priority', { ascending: true }).order('created_at', { ascending: false }),
      supabase.from('offer_redemptions').select('*').order('created_at', { ascending: false }).limit(50),
      supabase.rpc('get_admin_customers', { p_start_date: null, p_end_date: null }),
    ]);
    if (!offersRes.error && offersRes.data) setOffers(offersRes.data);
    if (!redRes.error && redRes.data) setRedemptions(redRes.data);
    if (!custRes.error && custRes.data?.customers) setCustomers(custRes.data.customers);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadOffersData();
  }, [loadOffersData]);

  const applyTemplate = (tplKey) => {
    const base = emptyOfferForm(menuItems);
    const dessert =
      menuItems.find((m) => /dessert|strudel|cake|chocolate/i.test(`${m.category} ${m.name}`)) ||
      menuItems.find((m) => /goulash|onion|fries|mushroom/i.test(m.name)) ||
      menuItems[0];

    if (tplKey === 'loyalty_10_1') {
      setForm({
        ...base,
        title: 'Complete 10 Orders -> Free Reward on #11',
        badge_text: '10+1 LOYALTY',
        description: 'Order 10 times and unlock a complimentary treat automatically on your 11th order!',
        rule_type: 'loyalty_milestone',
        activation_mode: 'auto',
        required_prior_orders: 10,
        count_completed_only: true,
        is_recurring: true,
        reward_type: 'free_item',
        reward_menu_item_id: dessert?.id || '',
        min_subtotal_dollars: '0.00',
      });
    } else if (tplKey === 'first_order_10') {
      setForm({
        ...base,
        title: 'Welcome: 10% Off Your 1st Order',
        badge_text: '1ST ORDER 10% OFF',
        description: 'First-time guests save 10% on orders $20 or more.',
        rule_type: 'first_order',
        activation_mode: 'auto',
        reward_type: 'pct_discount',
        discount_pct: 10,
        min_subtotal_dollars: '20.00',
      });
    } else if (tplKey === 'spend_save_5') {
      setForm({
        ...base,
        title: '$5 Off Orders $35+',
        badge_text: '$5 OFF $35+',
        description: 'Save $5 CAD when your order reaches $35 before tax.',
        rule_type: 'fixed_discount',
        activation_mode: 'auto',
        reward_type: 'fixed_discount',
        discount_dollars: '5.00',
        min_subtotal_dollars: '35.00',
      });
    } else if (tplKey === 'code_weekend15') {
      setForm({
        ...base,
        title: 'Weekend 15% Off Schnitzel Code',
        badge_text: 'CODE: WEEKEND15',
        description: 'Apply promo code WEEKEND15 Fri–Sun on orders $30+.',
        rule_type: 'pct_discount',
        activation_mode: 'code',
        promo_code: 'WEEKEND15',
        reward_type: 'pct_discount',
        discount_pct: 15,
        max_discount_dollars: '20.00',
        min_subtotal_dollars: '30.00',
        valid_days: ['fri', 'sat', 'sun'],
      });
    } else if (tplKey === 'threshold_free') {
      setForm({
        ...base,
        title: 'Spend $50+ Get Free Side/Appetizer',
        badge_text: 'FREE TREAT $50+',
        description: 'Orders of $50+ automatically receive a complimentary bonus item.',
        rule_type: 'free_item_threshold',
        activation_mode: 'auto',
        reward_type: 'free_item',
        reward_menu_item_id: dessert?.id || '',
        min_subtotal_dollars: '50.00',
      });
    }
    setFormError('');
    setModalOpen(true);
  };

  const openEditOffer = (offer) => {
    setForm({
      id: offer.id,
      title: offer.title || '',
      badge_text: offer.badge_text || '',
      description: offer.description || '',
      rule_type: offer.rule_type || 'pct_discount',
      activation_mode: offer.activation_mode || 'auto',
      promo_code: offer.promo_code || '',
      required_prior_orders: offer.required_prior_orders ?? 10,
      count_completed_only: offer.count_completed_only !== false,
      is_recurring: offer.is_recurring !== false,
      reward_type: offer.reward_type || 'pct_discount',
      discount_pct: offer.discount_pct ?? 10,
      discount_dollars: ((offer.discount_cents || 0) / 100).toFixed(2),
      max_discount_dollars:
        offer.max_discount_cents != null ? (offer.max_discount_cents / 100).toFixed(2) : '',
      reward_menu_item_id: offer.reward_menu_item_id || menuItems[0]?.id || '',
      min_subtotal_dollars: ((offer.min_subtotal_cents || 0) / 100).toFixed(2),
      eligible_order_type: offer.eligible_order_type || 'all',
      valid_days: Array.isArray(offer.valid_days) ? offer.valid_days : DAYS_OF_WEEK.map((d) => d.id),
      starts_at: offer.starts_at ? offer.starts_at.slice(0, 10) : '',
      ends_at: offer.ends_at ? offer.ends_at.slice(0, 10) : '',
      max_total_redemptions: offer.max_total_redemptions != null ? String(offer.max_total_redemptions) : '',
      show_on_storefront: offer.show_on_storefront !== false,
      is_active: offer.is_active !== false,
      priority: offer.priority ?? 50,
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSaveOffer = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!form.title.trim()) {
      setFormError('Offer title is required.');
      return;
    }
    if (form.activation_mode === 'code' && !form.promo_code.trim()) {
      setFormError('Enter a promo code or switch activation to Automatic.');
      return;
    }
    if (form.reward_type === 'free_item' && !form.reward_menu_item_id) {
      setFormError('Select which menu item is awarded for free.');
      return;
    }

    const pickedItem = menuItems.find((m) => m.id === form.reward_menu_item_id);
    const payload = {
      title: form.title.trim(),
      badge_text: (form.badge_text || form.title).trim().slice(0, 40),
      description: form.description.trim(),
      rule_type: form.rule_type,
      activation_mode: form.activation_mode,
      promo_code:
        form.activation_mode === 'code'
          ? form.promo_code.trim().toUpperCase().replace(/\s+/g, '')
          : null,
      required_prior_orders:
        form.rule_type === 'loyalty_milestone'
          ? Math.max(1, Number.parseInt(form.required_prior_orders || '10', 10))
          : 0,
      count_completed_only: Boolean(form.count_completed_only),
      is_recurring: Boolean(form.is_recurring),
      reward_type: form.reward_type,
      discount_pct:
        form.reward_type === 'pct_discount'
          ? Math.min(100, Math.max(1, Number.parseInt(form.discount_pct || '10', 10)))
          : 0,
      discount_cents:
        form.reward_type === 'fixed_discount'
          ? Math.max(0, Math.round(Number.parseFloat(form.discount_dollars || '0') * 100))
          : 0,
      max_discount_cents:
        form.reward_type === 'pct_discount' && form.max_discount_dollars
          ? Math.max(0, Math.round(Number.parseFloat(form.max_discount_dollars) * 100))
          : null,
      reward_menu_item_id: form.reward_type === 'free_item' ? form.reward_menu_item_id : null,
      reward_item_name: form.reward_type === 'free_item' ? pickedItem?.name || 'Free Reward' : null,
      min_subtotal_cents: Math.max(
        0,
        Math.round(Number.parseFloat(form.min_subtotal_dollars || '0') * 100)
      ),
      eligible_order_type: form.eligible_order_type,
      valid_days: form.valid_days.length > 0 ? form.valid_days : DAYS_OF_WEEK.map((d) => d.id),
      starts_at: form.starts_at ? `${form.starts_at}T00:00:00Z` : null,
      ends_at: form.ends_at ? `${form.ends_at}T23:59:59Z` : null,
      max_total_redemptions: form.max_total_redemptions
        ? Math.max(1, Number.parseInt(form.max_total_redemptions, 10))
        : null,
      show_on_storefront: Boolean(form.show_on_storefront),
      is_active: Boolean(form.is_active),
      priority: Number.parseInt(form.priority || '50', 10) || 50,
      updated_at: new Date().toISOString(),
    };

    setSaving(true);
    let err;
    if (form.id) {
      ({ error: err } = await supabase.from('offers').update(payload).eq('id', form.id));
    } else {
      ({ error: err } = await supabase.from('offers').insert(payload));
    }
    setSaving(false);

    if (err) {
      setFormError(err.message);
      return;
    }
    setModalOpen(false);
    loadOffersData();
  };

  const toggleActive = async (offer) => {
    await supabase
      .from('offers')
      .update({ is_active: !offer.is_active, updated_at: new Date().toISOString() })
      .eq('id', offer.id);
    loadOffersData();
  };

  const deleteOffer = async (offer) => {
    if (!window.confirm(`Delete offer "${offer.title}"?`)) return;
    await supabase.from('offers').delete().eq('id', offer.id);
    loadOffersData();
  };

  const totalRedemptions = offers.reduce((s, o) => s + Number(o.total_redemptions || 0), 0);
  const totalSavingsCents = redemptions.reduce((s, r) => s + Number(r.discount_cents || 0), 0);
  const activeCount = offers.filter((o) => o.is_active).length;

  // Primary milestone target for showing live customer progress table
  const activeMilestone = offers.find((o) => o.is_active && o.rule_type === 'loyalty_milestone');
  const loyaltyLeaders = useMemo(() => {
    if (!activeMilestone) return [];
    const req = Math.max(1, activeMilestone.required_prior_orders || 10);
    return customers
      .map((c) => {
        const count = activeMilestone.count_completed_only
          ? Number(c.completed_orders || 0)
          : Number(c.order_count || 0);
        const mod = count % req;
        const unlockedNow = count >= req && mod === 0;
        return {
          ...c,
          qualifying: count,
          progress: unlockedNow ? req : mod,
          required: req,
          unlockedNow,
        };
      })
      .filter((c) => c.qualifying > 0)
      .sort((a, b) => Number(b.unlockedNow) - Number(a.unlockedNow) || b.progress - a.progress)
      .slice(0, 8);
  }, [customers, activeMilestone]);

  return (
    <div className="space-y-6">
      {/* KPI Header */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-stone-500">Active Offers</p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
            {activeCount} <span className="text-sm font-normal text-muted">/ {offers.length} total</span>
          </p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-stone-500">Total Redemptions</p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-ink">{totalRedemptions}</p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-stone-500">Customer Savings Tracked</p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
            {formatCAD(totalSavingsCents)}
          </p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-semibold text-stone-500">Engine Cost</p>
          <p className="mt-2 text-2xl font-bold text-pine-600">$0.00 / mo</p>
        </div>
      </div>

      {/* Quick-Start Enterprise Templates */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink">Create Custom Offer or Loyalty Rule</h2>
            <p className="text-xs text-muted">
              Start from a proven restaurant campaign or configure your own rule from scratch
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setForm(emptyOfferForm(menuItems));
              setFormError('');
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gloria-500 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-gloria-600"
          >
            <Plus className="h-4 w-4" />
            Create Custom Offer
          </button>
        </div>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {[
            {
              key: 'loyalty_10_1',
              icon: Award,
              title: '10+1 Loyalty Card',
              sub: '10 orders = Free item on #11',
            },
            {
              key: 'first_order_10',
              icon: Sparkles,
              title: '1st Order Welcome',
              sub: '10% off 1st visit ($20+)',
            },
            {
              key: 'spend_save_5',
              icon: DollarSign,
              title: '$5 Off $35+',
              sub: 'Auto dollar discount',
            },
            {
              key: 'code_weekend15',
              icon: Percent,
              title: 'Promo Code (15%)',
              sub: 'WEEKEND15 Fri–Sun',
            },
            {
              key: 'threshold_free',
              icon: Gift,
              title: 'Spend $50 Free Dish',
              sub: 'Free item on big baskets',
            },
          ].map((tpl) => {
            const Icon = tpl.icon;
            return (
              <button
                key={tpl.key}
                type="button"
                onClick={() => applyTemplate(tpl.key)}
                className="flex flex-col items-start rounded-2xl border border-stone-200 bg-stone-50/70 p-3.5 text-left transition hover:border-gloria-500 hover:bg-gloria-50/50"
              >
                <Icon className="h-4 w-4 text-gloria-600" />
                <p className="mt-2 text-xs font-bold text-ink">{tpl.title}</p>
                <p className="mt-0.5 text-[11px] text-muted">{tpl.sub}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Configured Offers List */}
      <div className="rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="border-b border-stone-100 px-5 py-4">
          <h3 className="text-base font-bold text-ink">Configured Offers &amp; Loyalty Programs</h3>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-muted">Loading offers...</div>
        ) : offers.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted">
            No offers created yet. Use one of the quick templates above!
          </div>
        ) : (
          <div className="divide-y divide-stone-100">
            {offers.map((offer) => {
              const rewardText =
                offer.reward_type === 'free_item'
                  ? `Free ${offer.reward_item_name || 'Menu Item'}`
                  : offer.reward_type === 'pct_discount'
                    ? `${offer.discount_pct}% Off`
                    : `${formatCAD(offer.discount_cents)} Off`;

              return (
                <div
                  key={offer.id}
                  className={`flex flex-wrap items-center justify-between gap-4 px-5 py-4 ${
                    offer.is_active ? '' : 'bg-stone-50/70 opacity-75'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-ink">{offer.title}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          offer.is_active
                            ? 'bg-pine-50 text-pine-700'
                            : 'bg-stone-200 text-stone-600'
                        }`}
                      >
                        {offer.is_active ? 'Active' : 'Paused'}
                      </span>
                      <span className="rounded-full bg-gloria-50 px-2.5 py-0.5 text-[10px] font-bold text-gloria-700">
                        {rewardText}
                      </span>
                      {offer.activation_mode === 'code' && offer.promo_code ? (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(offer.promo_code);
                            setCopiedCode(offer.id);
                            setTimeout(() => setCopiedCode(null), 1500);
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-stone-100 px-2 py-0.5 font-mono text-[11px] font-bold text-ink hover:bg-stone-200"
                        >
                          <Tag className="h-3 w-3 text-gloria-600" />
                          {offer.promo_code}
                          {copiedCode === offer.id ? (
                            <Check className="h-3 w-3 text-pine-600" />
                          ) : (
                            <Copy className="h-3 w-3 text-stone-400" />
                          )}
                        </button>
                      ) : (
                        <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                          Auto-Applied
                        </span>
                      )}
                    </div>

                    {offer.description && (
                      <p className="text-xs text-stone-600">{offer.description}</p>
                    )}

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
                      {offer.rule_type === 'loyalty_milestone' && (
                        <span>
                          Requirement: <strong>{offer.required_prior_orders}</strong>{' '}
                          {offer.count_completed_only ? 'completed' : 'placed'} orders (
                          {offer.is_recurring ? 'Repeats every cycle' : 'Once per guest'})
                        </span>
                      )}
                      {offer.min_subtotal_cents > 0 && (
                        <span>Min spend: {formatCAD(offer.min_subtotal_cents)}</span>
                      )}
                      <span>
                        Order types:{' '}
                        {offer.eligible_order_type === 'all'
                          ? 'Pickup & Dine-In'
                          : offer.eligible_order_type}
                      </span>
                      <span>
                        Redemptions: <strong>{offer.total_redemptions || 0}</strong>
                        {offer.max_total_redemptions ? ` / ${offer.max_total_redemptions}` : ''}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleActive(offer)}
                      className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                        offer.is_active
                          ? 'border-stone-200 text-stone-700 hover:bg-stone-100'
                          : 'border-pine-500/40 bg-pine-50 text-pine-700'
                      }`}
                    >
                      <Power className="h-3.5 w-3.5" />
                      {offer.is_active ? 'Pause' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditOffer(offer)}
                      className="rounded-xl border border-stone-200 p-2 text-stone-600 hover:bg-stone-100"
                      title="Edit Offer"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteOffer(offer)}
                      className="rounded-xl border border-stone-200 p-2 text-red-600 hover:bg-red-50"
                      title="Delete Offer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Two Columns: Customer Loyalty Leaderboard + Recent Redemptions */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-gloria-600" />
            <h3 className="text-sm font-bold text-ink">
              Loyalty Stamp Progress ({activeMilestone?.title || 'No milestone rule'})
            </h3>
          </div>
          {loyaltyLeaders.length === 0 ? (
            <p className="mt-3 text-xs text-muted">
              Completed orders automatically add loyalty stamps for customers matched by phone/email.
            </p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {loyaltyLeaders.map((c) => (
                <div
                  key={c.phone_key}
                  className="flex items-center justify-between rounded-xl border border-stone-100 bg-stone-50 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-bold text-ink">{c.customer_name}</p>
                    <p className="text-[11px] text-muted">{c.customer_phone}</p>
                  </div>
                  <div className="text-right">
                    {c.unlockedNow ? (
                      <span className="rounded-full bg-pine-500 px-2.5 py-0.5 text-[10px] font-bold text-white">
                        READY TO CLAIM NEXT ORDER!
                      </span>
                    ) : (
                      <span className="font-bold tabular-nums text-gloria-700">
                        {c.progress} / {c.required} stamps
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <Gift className="h-4 w-4 text-gloria-600" />
            <h3 className="text-sm font-bold text-ink">Recent Offer Redemptions</h3>
          </div>
          {redemptions.length === 0 ? (
            <p className="mt-3 text-xs text-muted">
              Once customers apply promo codes or unlock loyalty/welcome deals, redemptions log here.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {redemptions.slice(0, 8).map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between rounded-xl border border-stone-100 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-ink">{r.reward_summary || 'Offer Redeemed'}</p>
                    <p className="text-[11px] text-muted">
                      Phone: {r.phone_key} · {formatGloriaDateTime(r.created_at, tz)}
                    </p>
                  </div>
                  <span className="font-bold tabular-nums text-pine-700">
                    {r.discount_cents > 0 ? `-${formatCAD(r.discount_cents)}` : 'Free Item'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Offer Configuration Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-stone-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h3 className="text-lg font-bold text-ink">
                {form.id ? 'Edit Offer Rule' : 'Configure Custom Offer'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-full p-1.5 text-muted hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveOffer} className="mt-4 space-y-4 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-muted">Offer Title *</label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="e.g. Order 10 Times -> Free Dessert #11"
                    className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted">
                    Storefront Badge Tag
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={form.badge_text}
                    onChange={(e) => setForm({ ...form, badge_text: e.target.value })}
                    placeholder="e.g. 10+1 FREE DESSERT"
                    className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted">Customer Description</label>
                <input
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Shown to customers on website banner & checkout"
                  className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2"
                />
              </div>

              {/* Rule Type + Activation */}
              <div className="grid gap-3 rounded-2xl border border-stone-200 bg-stone-50 p-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-ink">1. Qualification Rule</label>
                  <select
                    value={form.rule_type}
                    onChange={(e) => setForm({ ...form, rule_type: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-semibold"
                  >
                    {RULE_TYPES.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] text-muted">
                    {RULE_TYPES.find((r) => r.id === form.rule_type)?.hint}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-ink">2. Trigger Method</label>
                  <select
                    value={form.activation_mode}
                    onChange={(e) => setForm({ ...form, activation_mode: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-semibold"
                  >
                    <option value="auto">Automatic when eligible</option>
                    <option value="code">Customer enters Promo Code</option>
                  </select>

                  {form.activation_mode === 'code' && (
                    <div className="mt-2 flex gap-1.5">
                      <input
                        type="text"
                        value={form.promo_code}
                        onChange={(e) =>
                          setForm({ ...form, promo_code: e.target.value.toUpperCase() })
                        }
                        placeholder="e.g. FREEBIE10"
                        className="flex-1 rounded-xl border border-stone-200 bg-white px-3 py-1.5 font-mono text-xs uppercase"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            promo_code: `SCHNITZEL${Math.floor(10 + Math.random() * 89)}`,
                          })
                        }
                        className="rounded-xl border border-stone-200 bg-white px-2.5 text-[11px] font-semibold text-ink hover:bg-stone-100"
                      >
                        Gen
                      </button>
                    </div>
                  )}
                </div>

                {form.rule_type === 'loyalty_milestone' && (
                  <div className="space-y-2 border-t border-stone-200 pt-3 sm:col-span-2">
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label className="block text-xs font-semibold text-ink">
                          Qualifying Orders Needed
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={form.required_prior_orders}
                          onChange={(e) =>
                            setForm({ ...form, required_prior_orders: e.target.value })
                          }
                          className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-sm font-bold"
                        />
                        <p className="mt-0.5 text-[10px] text-muted">
                          Unlocks reward on order #{Number(form.required_prior_orders || 10) + 1}
                        </p>
                      </div>
                      <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink pt-4">
                        <input
                          type="checkbox"
                          checked={form.count_completed_only}
                          onChange={(e) =>
                            setForm({ ...form, count_completed_only: e.target.checked })
                          }
                          className="h-4 w-4 rounded text-gloria-500"
                        />
                        Count completed orders only
                      </label>
                      <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink pt-4">
                        <input
                          type="checkbox"
                          checked={form.is_recurring}
                          onChange={(e) => setForm({ ...form, is_recurring: e.target.checked })}
                          className="h-4 w-4 rounded text-gloria-500"
                        />
                        Repeat every cycle
                      </label>
                    </div>
                  </div>
                )}
              </div>

              {/* Reward Section */}
              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
                <label className="block text-xs font-bold text-ink">3. Customer Reward</label>
                <div className="mt-2 grid gap-3 sm:grid-cols-3">
                  <div>
                    <select
                      value={form.reward_type}
                      onChange={(e) => setForm({ ...form, reward_type: e.target.value })}
                      className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-semibold"
                    >
                      <option value="free_item">Free Menu Item</option>
                      <option value="pct_discount">Percentage Discount (%)</option>
                      <option value="fixed_discount">Fixed Dollar Off ($ CAD)</option>
                    </select>
                  </div>

                  {form.reward_type === 'free_item' && (
                    <div className="sm:col-span-2">
                      <select
                        value={form.reward_menu_item_id}
                        onChange={(e) =>
                          setForm({ ...form, reward_menu_item_id: e.target.value })
                        }
                        className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-semibold"
                      >
                        <option value="">-- Select Free Reward Item --</option>
                        {menuItems.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.category}: {m.name} ({formatCAD(m.price_cents)})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {form.reward_type === 'pct_discount' && (
                    <>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={form.discount_pct}
                        onChange={(e) => setForm({ ...form, discount_pct: e.target.value })}
                        placeholder="Discount %"
                        className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-bold"
                      />
                      <input
                        type="number"
                        step="0.50"
                        min={0}
                        value={form.max_discount_dollars}
                        onChange={(e) => setForm({ ...form, max_discount_dollars: e.target.value })}
                        placeholder="Max $ cap (optional)"
                        className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs"
                      />
                    </>
                  )}

                  {form.reward_type === 'fixed_discount' && (
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        step="0.50"
                        min={0.5}
                        value={form.discount_dollars}
                        onChange={(e) => setForm({ ...form, discount_dollars: e.target.value })}
                        placeholder="Dollar amount off (CAD)"
                        className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-bold"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Limits & Schedule */}
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-muted">Min Order (CAD)</label>
                  <input
                    type="number"
                    step="0.50"
                    min={0}
                    value={form.min_subtotal_dollars}
                    onChange={(e) => setForm({ ...form, min_subtotal_dollars: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted">Order Types</label>
                  <select
                    value={form.eligible_order_type}
                    onChange={(e) => setForm({ ...form, eligible_order_type: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-xs"
                  >
                    <option value="all">Pickup, Dine-In &amp; Delivery</option>
                    <option value="takeaway">Pickup Only</option>
                    <option value="dine_in">Dine-In Only</option>
                    <option value="delivery">Delivery Only</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted">
                    Total Uses Cap (Optional)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={form.max_total_redemptions}
                    onChange={(e) => setForm({ ...form, max_total_redemptions: e.target.value })}
                    placeholder="Unlimited"
                    className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted">Valid Days of Week</label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {DAYS_OF_WEEK.map((d) => {
                    const active = form.valid_days.includes(d.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            valid_days: active
                              ? form.valid_days.filter((x) => x !== d.id)
                              : [...form.valid_days, d.id],
                          })
                        }
                        className={`rounded-lg px-3 py-1 text-xs font-bold ${
                          active
                            ? 'bg-ink text-white'
                            : 'border border-stone-200 text-stone-500'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-muted">Start Date (Optional)</label>
                  <input
                    type="date"
                    value={form.starts_at}
                    onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted">End Date (Optional)</label>
                  <input
                    type="date"
                    value={form.ends_at}
                    onChange={(e) => setForm({ ...form, ends_at: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-6 pt-1 text-xs font-semibold text-ink">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                    className="h-4 w-4 rounded text-gloria-500"
                  />
                  Offer Active
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.show_on_storefront}
                    onChange={(e) => setForm({ ...form, show_on_storefront: e.target.checked })}
                    className="h-4 w-4 rounded text-gloria-500"
                  />
                  Highlight in Customer Website Deals Bar
                </label>
              </div>

              {formError && (
                <p className="rounded-xl bg-red-50 p-3 text-xs text-red-700">{formError}</p>
              )}

              <div className="flex justify-end gap-2 border-t border-stone-100 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-stone-200 bg-white px-4 py-2 text-xs font-semibold text-ink hover:bg-stone-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-gloria-500 px-5 py-2 text-xs font-bold text-white hover:bg-gloria-600"
                >
                  {saving ? 'Saving...' : form.id ? 'Save Changes' : 'Create Offer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
