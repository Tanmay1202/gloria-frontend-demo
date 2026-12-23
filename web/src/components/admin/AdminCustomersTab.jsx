import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Search,
  FileSpreadsheet,
  Star,
  Phone,
  Mail,
  UserPlus,
  QrCode,
  X,
  Calendar,
  Sparkles,
  Send,
  Users,
  Gift,
  CheckCircle2,
  Clock,
  Tag,
  Save,
  Printer,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { downloadWorkbookXlsx } from '../../lib/excel';
import { formatCAD, formatGloriaDateTime } from '../../lib/format';

function getTodayIsoInTz(tz = 'America/Vancouver') {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function resolveDateRange(preset, tz, customStart, customEnd) {
  const today = getTodayIsoInTz(tz);
  if (preset === 'all') return { start: null, end: null, label: 'All Time' };
  if (preset === 'today') return { start: today, end: today, label: 'Today' };
  if (preset === 'custom') {
    return {
      start: customStart || null,
      end: customEnd || null,
      label: `${customStart || 'Start'} to ${customEnd || 'Today'}`,
    };
  }
  const base = new Date(`${today}T12:00:00Z`);
  if (preset === 'year') {
    const startYear = `${today.slice(0, 4)}-01-01`;
    return { start: startYear, end: today, label: `This Year (${today.slice(0, 4)})` };
  }
  const daysBack = preset === '7d' ? 6 : preset === '30d' ? 29 : 89;
  base.setUTCDate(base.getUTCDate() - daysBack);
  const start = base.toISOString().slice(0, 10);
  const labelMap = { '7d': 'Last 7 Days', '30d': 'Last 30 Days', '90d': 'Last 90 Days' };
  return { start, end: today, label: labelMap[preset] || 'Selected Range' };
}

const QUICK_TAGS = ['VIP', 'Regular', 'Vegetarian', 'Gluten-Free', 'Family', 'Catering'];

export default function AdminCustomersTab({ orders, settings, onNavigatePromotions }) {
  const tz = settings?.timezone || 'America/Vancouver';

  // Main directory duration filter
  const [periodPreset, setPeriodPreset] = useState('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [segment, setSegment] = useState('all'); // 'all' | 'first_time' | 'repeat' | 'vip' | 'has_email' | 'inactive'
  const [query, setQuery] = useState('');

  const [crmData, setCrmData] = useState({ customers: [], summary: {}, orders: [] });
  const [loading, setLoading] = useState(true);

  // Excel Export Duration Picker Modal
  const [exportOpen, setExportOpen] = useState(false);
  const [exportPreset, setExportPreset] = useState('30d');
  const [exportStart, setExportStart] = useState(() => getTodayIsoInTz(tz));
  const [exportEnd, setExportEnd] = useState(() => getTodayIsoInTz(tz));
  const [exportFirstTimeOnly, setExportFirstTimeOnly] = useState(false);
  const [exportEmailOnly, setExportEmailOnly] = useState(false);
  const [exportIncludeOrdersSheet, setExportIncludeOrdersSheet] = useState(true);
  const [exportPreview, setExportPreview] = useState(null);
  const [exportLoading, setExportLoading] = useState(false);

  // Walk-in Add Customer Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newGuest, setNewGuest] = useState({
    name: '',
    phone: '',
    email: '',
    birthday: '',
    favorite_dish: '',
    tags: [],
    notes: '',
    marketing_opt_in: true,
  });
  const [addingGuest, setAddingGuest] = useState(false);
  const [addError, setAddError] = useState('');

  // QR Loyalty Capture Modal
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');

  // Customer Profile Drawer
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [crmForm, setCrmForm] = useState(null);
  const [savingCrm, setSavingCrm] = useState(false);
  const [crmSavedToast, setCrmSavedToast] = useState(false);
  const [crmError, setCrmError] = useState('');
  const [loadError, setLoadError] = useState(false);

  const loadCustomers = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    const { start, end } = resolveDateRange(periodPreset, tz, customStart, customEnd);
    const { data, error } = await supabase.rpc('get_admin_customers', {
      p_start_date: start,
      p_end_date: end,
    });
    setLoadError(Boolean(error));
    if (!error && data) {
      setCrmData({
        customers: data.customers || [],
        summary: data.summary || {},
        orders: data.orders || [],
      });
    }
    setLoading(false);
  }, [periodPreset, tz, customStart, customEnd]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers, orders.length]);

  // Live preview inside Export Duration Modal
  useEffect(() => {
    if (!exportOpen || !supabase) return;
    let active = true;
    async function loadExportPreview() {
      setExportLoading(true);
      const { start, end } = resolveDateRange(exportPreset, tz, exportStart, exportEnd);
      const { data, error } = await supabase.rpc('get_admin_customers', {
        p_start_date: start,
        p_end_date: end,
      });
      if (!active) return;
      if (!error && data) setExportPreview(data);
      setExportLoading(false);
    }
    loadExportPreview();
    return () => {
      active = false;
    };
  }, [exportOpen, exportPreset, exportStart, exportEnd, tz]);

  const vipUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/?join=vip` : '/?join=vip';

  useEffect(() => {
    if (!qrModalOpen) return;
    QRCode.toDataURL(vipUrl, { width: 280, margin: 2 }).then(setQrDataUrl).catch(() => {});
  }, [qrModalOpen, vipUrl]);

  const customers = crmData.customers || [];
  const summary = crmData.summary || {};

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return customers.filter((c) => {
      if (segment === 'first_time' && !c.is_first_time) return false;
      if (segment === 'repeat' && Number(c.order_count || 0) < 2) return false;
      if (segment === 'vip' && Number(c.total_spent_cents || 0) < 10000) return false;
      if (segment === 'has_email' && !c.customer_email) return false;
      if (segment === 'inactive' && Number(c.days_since_last || 0) < 30) return false;
      if (!q) return true;
      return (
        (c.customer_name || '').toLowerCase().includes(q) ||
        (c.customer_phone || '').toLowerCase().includes(q) ||
        (c.customer_email || '').toLowerCase().includes(q) ||
        (c.notes || '').toLowerCase().includes(q) ||
        (c.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [customers, segment, query]);

  const exportRowsPreview = useMemo(() => {
    const list = exportPreview?.customers || [];
    return list.filter((c) => {
      if (exportFirstTimeOnly && !c.is_first_time) return false;
      if (exportEmailOnly && !c.customer_email) return false;
      return true;
    });
  }, [exportPreview, exportFirstTimeOnly, exportEmailOnly]);

  const handleDownloadExcel = () => {
    const { start, end, label } = resolveDateRange(exportPreset, tz, exportStart, exportEnd);
    const rangeTag = start || end ? `${start || 'start'}_to_${end || 'today'}` : 'all-time';

    const sheets = [
      {
        name: 'Customers',
        headers: [
          'Customer Name',
          'Phone',
          'Email',
          'Guest Segment',
          'First-Time?',
          'Orders (Period)',
          'Lifetime Orders',
          'Completed Orders',
          'Period Spent (CAD)',
          'Lifetime Spent (CAD)',
          'Avg Order (CAD)',
          'Discounts Saved (CAD)',
          'Preferred Type',
          'Loyalty Stamps (Mod 10)',
          'Email Opt-In',
          'Tags',
          'Birthday',
          'Favorite Dish',
          'Staff Notes',
          'Source',
          'First Order',
          'Last Order',
          'Days Since Visit',
        ],
        rows: exportRowsPreview.map((c) => {
          const ordersCount = Number(c.order_count || 0);
          const spentCents = Number(c.total_spent_cents || 0);
          const periodSpentCents =
            exportPreset === 'all' ? spentCents : Number(c.period_spent_cents || 0);
          const periodOrders =
            exportPreset === 'all' ? ordersCount : Number(c.period_orders || 0);
          const avgCents = ordersCount > 0 ? Math.round(spentCents / ordersCount) : 0;
          const guestTier = c.is_first_time
            ? 'FIRST-TIME'
            : spentCents >= 15000 || ordersCount >= 5
              ? 'VIP'
              : ordersCount >= 2
                ? 'REPEAT'
                : 'PROSPECT';

          return [
            c.customer_name || 'Guest',
            c.customer_phone || '',
            c.customer_email || '',
            guestTier,
            c.is_first_time ? 'YES' : 'No',
            periodOrders,
            ordersCount,
            Number(c.completed_orders || 0),
            Number((periodSpentCents / 100).toFixed(2)),
            Number((spentCents / 100).toFixed(2)),
            Number((avgCents / 100).toFixed(2)),
            Number(((c.total_discount_cents || 0) / 100).toFixed(2)),
            c.preferred_order_type === 'delivery'
              ? 'Delivery'
              : c.preferred_order_type === 'dine_in'
                ? 'Dine-In'
                : 'Pickup',
            Number(c.completed_orders || 0) % 10,
            c.marketing_opt_in !== false ? 'Yes' : 'No',
            (c.tags || []).join(', '),
            c.birthday || '',
            c.favorite_dish || '',
            c.notes || '',
            c.source || 'online_order',
            c.first_order_at ? formatGloriaDateTime(c.first_order_at, tz) : '',
            c.last_order_at ? formatGloriaDateTime(c.last_order_at, tz) : '',
            c.days_since_last ?? '',
          ];
        }),
        currencyCols: [8, 9, 10, 11],
      },
    ];

    if (exportIncludeOrdersSheet && (exportPreview?.orders || []).length > 0) {
      sheets.push({
        name: 'Orders in Period',
        headers: [
          'Order ID',
          'Placed At',
          'Status',
          'Order Type',
          'Payment Method',
          'Customer Name',
          'Phone',
          'Email',
          'Customer Order #',
          'Offer / Promo',
          'Sub-Total (CAD)',
          'Discount (CAD)',
          'Tax (CAD)',
          'Total (CAD)',
        ],
        rows: (exportPreview.orders || []).map((o) => [
          o.order_code,
          formatGloriaDateTime(o.created_at, tz),
          o.status,
          o.order_type,
          o.payment_method,
          o.customer_name,
          o.customer_phone,
          o.customer_email || '',
          o.customer_order_number || 1,
          o.applied_offer_title || '',
          Number(((o.subtotal_cents || 0) / 100).toFixed(2)),
          Number(((o.discount_cents || 0) / 100).toFixed(2)),
          Number(((o.tax_cents || 0) / 100).toFixed(2)),
          Number(((o.total_cents || 0) / 100).toFixed(2)),
        ]),
        currencyCols: [10, 11, 12, 13],
      });
    }

    sheets.push({
      name: 'Export Info',
      headers: ['Setting', 'Value'],
      rows: [
        ['Restaurant', settings?.name || 'Schnitzelz'],
        ['Duration Filter', label],
        ['Customers Exported', exportRowsPreview.length],
        ['First-Time Only', exportFirstTimeOnly ? 'Yes' : 'No'],
        ['Has Email Only', exportEmailOnly ? 'Yes' : 'No'],
        ['Exported On', new Date().toISOString()],
      ],
    });

    downloadWorkbookXlsx(`schnitzelz-customers-${rangeTag}.xlsx`, sheets);
    setExportOpen(false);
  };

  const handleAddGuest = async (e) => {
    e.preventDefault();
    setAddError('');
    const phoneKey = newGuest.phone.replace(/[^0-9]/g, '');
    if (newGuest.name.trim().length < 2) {
      setAddError('Please enter guest full name.');
      return;
    }
    if (phoneKey.length < 7) {
      setAddError('Please enter a valid Canadian phone number.');
      return;
    }

    setAddingGuest(true);
    const { error } = await supabase.from('customer_profiles').upsert({
      phone_key: phoneKey,
      display_name: newGuest.name.trim(),
      phone: newGuest.phone.trim(),
      email: newGuest.email.trim() || null,
      birthday: newGuest.birthday.trim() || null,
      favorite_dish: newGuest.favorite_dish.trim() || null,
      tags: newGuest.tags,
      notes: newGuest.notes.trim(),
      marketing_opt_in: newGuest.marketing_opt_in,
      source: 'walk_in',
      updated_at: new Date().toISOString(),
    });
    setAddingGuest(false);

    if (error) {
      setAddError(error.message);
      return;
    }
    setAddModalOpen(false);
    setNewGuest({
      name: '',
      phone: '',
      email: '',
      birthday: '',
      favorite_dish: '',
      tags: [],
      notes: '',
      marketing_opt_in: true,
    });
    loadCustomers();
  };

  const openCustomerProfile = (c) => {
    setSelectedCustomer(c);
    setCrmForm({
      phone_key: c.phone_key,
      display_name: c.customer_name || '',
      phone: c.customer_phone || '',
      email: c.customer_email || '',
      birthday: c.birthday || '',
      favorite_dish: c.favorite_dish || '',
      tags: Array.isArray(c.tags) ? c.tags : [],
      notes: c.notes || '',
      marketing_opt_in: c.marketing_opt_in !== false,
    });
    setCrmSavedToast(false);
  };

  const handleSaveCrmProfile = async (e) => {
    e.preventDefault();
    if (!crmForm) return;
    setSavingCrm(true);
    setCrmError('');
    setCrmSavedToast(false);
    const { error } = await supabase.from('customer_profiles').upsert({
      phone_key: crmForm.phone_key,
      display_name: crmForm.display_name.trim(),
      phone: crmForm.phone.trim(),
      email: crmForm.email.trim() || null,
      birthday: crmForm.birthday.trim() || null,
      favorite_dish: crmForm.favorite_dish.trim() || null,
      tags: crmForm.tags,
      notes: crmForm.notes.trim(),
      marketing_opt_in: crmForm.marketing_opt_in,
      updated_at: new Date().toISOString(),
    });
    setSavingCrm(false);
    if (error) {
      setCrmError('Not saved. Please try again.');
    } else {
      setCrmSavedToast(true);
      loadCustomers();
    }
  };

  const selectedCustomerHistory = useMemo(() => {
    if (!selectedCustomer) return { customerOrders: [], topDishes: [] };
    const key = selectedCustomer.phone_key;
    const customerOrders = (orders || []).filter(
      (o) => (o.customer_phone || '').replace(/[^0-9]/g, '') === key
    );
    const dishCounts = {};
    for (const o of customerOrders) {
      if (o.status === 'cancelled') continue;
      for (const line of o.items_json || []) {
        dishCounts[line.name] = (dishCounts[line.name] || 0) + (line.quantity || 1);
      }
    }
    const topDishes = Object.entries(dishCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    return { customerOrders, topDishes };
  }, [selectedCustomer, orders]);

  const emailPct =
    summary.total_customers > 0
      ? Math.round((Number(summary.email_count || 0) / Number(summary.total_customers)) * 100)
      : 0;

  return (
    <div className="space-y-5">
      {loadError && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700"
        >
          Customers could not be loaded. Check the internet connection and open this page again.
        </p>
      )}
      {/* KPI Overview Strip */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
            <span>Total Customers</span>
            <Users className="h-4 w-4 text-gloria-600" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
            {summary.total_customers ?? 0}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">Owned Canadian database</p>
        </div>

        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-blue-700">
            <span>First-Time Guests</span>
            <Star className="h-4 w-4 fill-blue-500 text-blue-500" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-blue-900">
            {summary.first_time_count ?? 0}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-blue-700">
            Highlighted for 2nd-visit follow-up
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
            <span>Repeat Regulars</span>
            <Sparkles className="h-4 w-4 text-pine-600" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
            {summary.repeat_count ?? 0}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">2+ completed/placed orders</p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
            <span>Email Reachable</span>
            <Mail className="h-4 w-4 text-gloria-600" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
            {summary.opt_in_email_count ?? 0}{' '}
            <span className="text-sm font-semibold text-muted">({emailPct}%)</span>
          </p>
          <p className="mt-0.5 text-[11px] text-muted">Opted-in for 1-click promos</p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-stone-500">
            <span>Period Revenue</span>
            <Gift className="h-4 w-4 text-gloria-600" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
            {formatCAD(summary.total_revenue_cents || 0)}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">Across filtered duration</p>
        </div>
      </div>

      {/* Action Toolbar: Search + Duration + Data Collection + Excel Download */}
      <div className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative min-w-[230px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, phone, email, tag, or note..."
              className="w-full rounded-xl border border-stone-200 bg-stone-50 py-2 pl-9 pr-3 text-sm text-ink focus:border-gloria-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-ink hover:bg-stone-50"
            >
              <UserPlus className="h-3.5 w-3.5 text-gloria-600" />
              Add Walk-In Guest
            </button>

            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-ink hover:bg-stone-50"
            >
              <QrCode className="h-3.5 w-3.5 text-gloria-600" />
              Loyalty Email QR
            </button>

            {onNavigatePromotions && (
              <button
                type="button"
                onClick={() => onNavigatePromotions(segment === 'first_time' ? 'first_time' : 'all')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-gloria-500/40 bg-gloria-50 px-3.5 py-2 text-xs font-bold text-gloria-700 hover:bg-gloria-100"
              >
                <Send className="h-3.5 w-3.5" />
                Email Promo
              </button>
            )}

            <button
              type="button"
              onClick={() => setExportOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-pine-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-pine-700"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Download Excel (.xlsx)
            </button>
          </div>
        </div>

        {/* Duration & Segment Chips */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: 'All Guests' },
              { id: 'first_time', label: '★ First-Time Only' },
              { id: 'repeat', label: 'Repeat (2+)' },
              { id: 'vip', label: 'VIP ($100+)' },
              { id: 'has_email', label: 'Has Email' },
              { id: 'inactive', label: 'Needs Win-Back (30d+)' },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSegment(s.id)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  segment === s.id
                    ? s.id === 'first_time'
                      ? 'bg-blue-600 text-white'
                      : 'bg-gloria-500 text-white'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-muted" />
            {[
              { id: 'all', label: 'All Time' },
              { id: 'today', label: 'Today' },
              { id: '7d', label: '7D' },
              { id: '30d', label: '30D' },
              { id: '90d', label: '90D' },
              { id: 'custom', label: 'Custom' },
            ].map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setPeriodPreset(d.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                  periodPreset === d.id
                    ? 'bg-ink text-white'
                    : 'border border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
                }`}
              >
                {d.label}
              </button>
            ))}

            {periodPreset === 'custom' && (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="rounded-lg border border-stone-200 px-2 py-1 text-xs"
                />
                <span className="text-xs text-muted">to</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="rounded-lg border border-stone-200 px-2 py-1 text-xs"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Customer Directory Table */}
      <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
        {loading ? (
          <div className="p-8 text-center text-sm text-muted">Loading customer CRM...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted">
            No matching customers for this duration or segment filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-200 bg-stone-50 text-xs font-bold uppercase text-stone-500">
                <tr>
                  <th className="px-5 py-3.5">Customer &amp; Tier</th>
                  <th className="px-5 py-3.5">Contact &amp; Email Capture</th>
                  <th className="px-5 py-3.5">Orders &amp; Stamps</th>
                  <th className="px-5 py-3.5">Spent (CAD)</th>
                  <th className="px-5 py-3.5">Last Activity</th>
                  <th className="px-5 py-3.5 text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filtered.map((c) => {
                  const isFirst = Boolean(c.is_first_time);
                  const stamps = Number(c.completed_orders || 0) % 10;
                  return (
                    <tr
                      key={c.phone_key}
                      onClick={() => openCustomerProfile(c)}
                      className={`cursor-pointer transition ${
                        isFirst ? 'bg-blue-50/45 hover:bg-blue-50/85' : 'hover:bg-stone-50/70'
                      }`}
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-ink">{c.customer_name}</span>
                          {isFirst ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white shadow-sm">
                              <Star className="h-2.5 w-2.5 fill-white" />
                              First-Time Guest
                            </span>
                          ) : Number(c.total_spent_cents || 0) >= 15000 ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800">
                              VIP
                            </span>
                          ) : Number(c.order_count || 0) >= 2 ? (
                            <span className="inline-flex items-center rounded-full bg-pine-50 px-2 py-0.5 text-[10px] font-bold text-pine-700">
                              Repeat ({c.order_count})
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-600">
                              Walk-In / Club
                            </span>
                          )}
                        </div>
                        {(c.tags || []).length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {c.tags.map((t) => (
                              <span
                                key={t}
                                className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-600"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>

                      <td className="px-5 py-3.5 text-xs text-stone-600">
                        <div className="flex items-center gap-1.5 font-medium text-ink">
                          <Phone className="h-3 w-3 text-stone-400" />
                          {c.customer_phone}
                        </div>
                        {c.customer_email ? (
                          <div className="mt-0.5 flex items-center gap-1.5 text-stone-600">
                            <Mail className="h-3 w-3 text-pine-600" />
                            <span>{c.customer_email}</span>
                          </div>
                        ) : (
                          <span className="mt-0.5 inline-block text-[11px] font-medium text-amber-700">
                            No email yet — click to add
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-3.5 text-xs">
                        <div className="font-bold tabular-nums text-ink">
                          {c.order_count} {c.order_count === 1 ? 'order' : 'orders'}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-muted">
                          <span>Stamps: {stamps}/10</span>
                          <div className="h-1.5 w-14 overflow-hidden rounded-full bg-stone-200">
                            <div
                              className="h-full rounded-full bg-gloria-500"
                              style={{ width: `${Math.max(8, stamps * 10)}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      <td className="px-5 py-3.5">
                        <div className="font-bold tabular-nums text-ink">
                          {formatCAD(
                            periodPreset === 'all' ? c.total_spent_cents : c.period_spent_cents
                          )}
                        </div>
                        {c.order_count > 0 && (
                          <div className="text-[11px] text-muted">
                            Avg {formatCAD(Math.round((c.total_spent_cents || 0) / c.order_count))}
                          </div>
                        )}
                      </td>

                      <td className="px-5 py-3.5 text-xs text-muted">
                        <div>{c.last_order_at ? formatGloriaDateTime(c.last_order_at, tz) : '—'}</div>
                        {typeof c.days_since_last === 'number' && (
                          <span className="inline-flex items-center gap-1 text-[11px]">
                            <Clock className="h-3 w-3" />
                            {c.days_since_last === 0 ? 'Today' : `${c.days_since_last}d ago`}
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openCustomerProfile(c);
                          }}
                          className="rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-semibold text-ink hover:bg-stone-100"
                        >
                          CRM &amp; History
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal 1: Choose Duration & Download Customers Excel (.xlsx) */}
      {exportOpen && (
        <div className="!mt-0 fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-3xl border border-stone-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-pine-50 text-pine-700">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-ink">Export Customer Data to Excel</h3>
                  <p className="text-xs text-muted">
                    Choose duration and filters to download a multi-sheet .xlsx workbook
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExportOpen(false)}
                className="rounded-full p-1.5 text-muted hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-stone-500">
                  1. Select Duration
                </label>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {[
                    { id: 'today', label: 'Today' },
                    { id: '7d', label: 'Last 7 Days' },
                    { id: '30d', label: 'Last 30 Days' },
                    { id: '90d', label: 'Last 90 Days' },
                    { id: 'year', label: 'This Year' },
                    { id: 'all', label: 'All Time' },
                    { id: 'custom', label: 'Custom Dates' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setExportPreset(opt.id)}
                      className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                        exportPreset === opt.id
                          ? 'border-gloria-500 bg-gloria-50 text-gloria-700'
                          : 'border-stone-200 text-stone-600 hover:bg-stone-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {exportPreset === 'custom' && (
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-muted">From Date</label>
                      <input
                        type="date"
                        value={exportStart}
                        onChange={(e) => setExportStart(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-xs font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-muted">To Date</label>
                      <input
                        type="date"
                        value={exportEnd}
                        onChange={(e) => setExportEnd(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-xs font-semibold"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2 rounded-2xl border border-stone-200 bg-stone-50 p-3.5 text-xs">
                <label className="flex cursor-pointer items-center gap-2 font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={exportFirstTimeOnly}
                    onChange={(e) => setExportFirstTimeOnly(e.target.checked)}
                    className="h-4 w-4 rounded border-stone-300 text-gloria-500"
                  />
                  Export First-Time Guests only
                </label>
                <label className="flex cursor-pointer items-center gap-2 font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={exportEmailOnly}
                    onChange={(e) => setExportEmailOnly(e.target.checked)}
                    className="h-4 w-4 rounded border-stone-300 text-gloria-500"
                  />
                  Export customers with Email address only
                </label>
                <label className="flex cursor-pointer items-center gap-2 font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={exportIncludeOrdersSheet}
                    onChange={(e) => setExportIncludeOrdersSheet(e.target.checked)}
                    className="h-4 w-4 rounded border-stone-300 text-gloria-500"
                  />
                  Include second &ldquo;Orders in Period&rdquo; sheet
                </label>
              </div>

              <div className="rounded-xl bg-stone-100 px-4 py-3 text-xs text-stone-700">
                {exportLoading ? (
                  'Calculating matching records...'
                ) : (
                  <>
                    Ready to export <strong>{exportRowsPreview.length} customers</strong>
                    {exportIncludeOrdersSheet && exportPreview?.orders
                      ? ` and ${exportPreview.orders.length} orders`
                      : ''}
                    .
                  </>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setExportOpen(false)}
                  className="rounded-xl border border-stone-200 px-4 py-2.5 text-xs font-semibold text-ink hover:bg-stone-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={exportLoading || exportRowsPreview.length === 0}
                  onClick={handleDownloadExcel}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-pine-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-pine-700 disabled:opacity-50"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  Download .xlsx Workbook
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Quick Walk-In / Counter Customer Capture */}
      {addModalOpen && (
        <div className="!mt-0 fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-stone-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-ink">Add Walk-In / Phone Guest</h3>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="rounded-full p-1.5 text-muted hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleAddGuest} className="mt-4 space-y-3 text-sm">
              <input
                type="text"
                required
                value={newGuest.name}
                onChange={(e) => setNewGuest({ ...newGuest, name: e.target.value })}
                placeholder="Customer Full Name *"
                className="w-full rounded-xl border border-stone-200 px-3 py-2"
              />
              <input
                type="tel"
                required
                value={newGuest.phone}
                onChange={(e) => setNewGuest({ ...newGuest, phone: e.target.value })}
                placeholder="Phone Number *"
                className="w-full rounded-xl border border-stone-200 px-3 py-2"
              />
              <input
                type="email"
                value={newGuest.email}
                onChange={(e) => setNewGuest({ ...newGuest, email: e.target.value })}
                placeholder="Email (for promos & rewards)"
                className="w-full rounded-xl border border-stone-200 px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newGuest.birthday}
                  onChange={(e) => setNewGuest({ ...newGuest, birthday: e.target.value })}
                  placeholder="Birthday (e.g. Oct 12)"
                  className="w-full rounded-xl border border-stone-200 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={newGuest.favorite_dish}
                  onChange={(e) => setNewGuest({ ...newGuest, favorite_dish: e.target.value })}
                  placeholder="Favorite Dish"
                  className="w-full rounded-xl border border-stone-200 px-3 py-2 text-xs"
                />
              </div>
              <textarea
                rows={2}
                value={newGuest.notes}
                onChange={(e) => setNewGuest({ ...newGuest, notes: e.target.value })}
                placeholder="Dietary notes / preferences"
                className="w-full rounded-xl border border-stone-200 px-3 py-2 text-xs"
              />
              {addError && <p className="text-xs text-red-600">{addError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addingGuest}
                  className="rounded-xl bg-gloria-500 px-5 py-2 text-xs font-bold text-white hover:bg-gloria-600"
                >
                  {addingGuest ? 'Saving...' : 'Save Guest Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Printable Loyalty QR Flyer for Counter Email Collection */}
      {qrModalOpen && (
        <div className="!mt-0 fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl border border-stone-200 bg-white p-6 text-center shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-ink">Loyalty Club Email Collector QR</h3>
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                className="rounded-full p-1 text-muted hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-2 text-xs text-muted">
              Print and place at counter or dining tables. Guests scan to register their name,
              phone &amp; email directly into your Customers list.
            </p>
            {qrDataUrl && (
              <div className="my-4 inline-block rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
                <img src={qrDataUrl} alt="VIP Loyalty QR" className="mx-auto h-48 w-48" />
                <p className="mt-2 text-xs font-bold text-ink">Join Schnitzelz Rewards</p>
                <p className="text-[11px] text-muted">Scan for Free Rewards &amp; Exclusive Promos</p>
              </div>
            )}
            <div className="flex justify-center gap-2">
              {qrDataUrl && (
                <a
                  href={qrDataUrl}
                  download="schnitzelz-loyalty-qr.png"
                  className="rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold text-ink hover:bg-stone-50"
                >
                  Download QR
                </a>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gloria-500 px-4 py-2 text-xs font-bold text-white hover:bg-gloria-600"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Tent Card
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Customer 360 CRM & Order History Drawer */}
      {selectedCustomer && crmForm && (
        <div className="!mt-0 fixed inset-0 z-50 flex justify-end bg-ink/50 backdrop-blur-sm">
          <div className="flex h-full w-full max-w-lg flex-col overflow-y-auto bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-stone-100 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-xl font-bold text-ink">{selectedCustomer.customer_name}</h3>
                  {selectedCustomer.is_first_time && (
                    <span className="rounded-full bg-blue-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
                      1st-Time Guest
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted">
                  {selectedCustomer.customer_phone} ·{' '}
                  {selectedCustomer.order_count} orders ·{' '}
                  {formatCAD(selectedCustomer.total_spent_cents)} lifetime
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="rounded-full p-1.5 text-muted hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Favorite Ordered Dishes + Loyalty Progress */}
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3.5">
                <p className="text-[11px] font-bold uppercase text-stone-500">Loyalty Progress</p>
                <p className="mt-1 text-lg font-bold text-ink">
                  {Number(selectedCustomer.completed_orders || 0) % 10} / 10 Stamps
                </p>
                <p className="text-[11px] text-muted">
                  {selectedCustomer.completed_orders || 0} completed orders total
                </p>
              </div>

              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3.5">
                <p className="text-[11px] font-bold uppercase text-stone-500">Top Dishes</p>
                {selectedCustomerHistory.topDishes.length === 0 ? (
                  <p className="mt-1 text-xs text-muted">No dishes recorded yet</p>
                ) : (
                  <ul className="mt-1 space-y-0.5 text-xs text-ink">
                    {selectedCustomerHistory.topDishes.map(([dish, qty]) => (
                      <li key={dish} className="truncate font-medium">
                        {qty}× {dish}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Editable CRM Fields */}
            <form onSubmit={handleSaveCrmProfile} className="mt-5 space-y-3 border-t border-stone-100 pt-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                Customer Details &amp; Notes
              </h4>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-muted">Name</label>
                  <input
                    type="text"
                    value={crmForm.display_name}
                    onChange={(e) => setCrmForm({ ...crmForm, display_name: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-muted">Birthday</label>
                  <input
                    type="text"
                    value={crmForm.birthday}
                    onChange={(e) => setCrmForm({ ...crmForm, birthday: e.target.value })}
                    placeholder="e.g. Nov 15"
                    className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-muted">
                  Email (Collect to enable 1-click promos)
                </label>
                <input
                  type="email"
                  value={crmForm.email}
                  onChange={(e) => setCrmForm({ ...crmForm, email: e.target.value })}
                  placeholder="guest@example.com"
                  className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-muted">Quick Tags</label>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {QUICK_TAGS.map((tag) => {
                    const active = crmForm.tags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() =>
                          setCrmForm({
                            ...crmForm,
                            tags: active
                              ? crmForm.tags.filter((t) => t !== tag)
                              : [...crmForm.tags, tag],
                          })
                        }
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                          active
                            ? 'bg-gloria-500 text-white'
                            : 'border border-stone-200 text-stone-600 hover:bg-stone-50'
                        }`}
                      >
                        <Tag className="h-2.5 w-2.5" />
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-muted">Staff Notes</label>
                <textarea
                  rows={2}
                  value={crmForm.notes}
                  onChange={(e) => setCrmForm({ ...crmForm, notes: e.target.value })}
                  placeholder="Allergies, preferred sauces, seating preference..."
                  className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-xs"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
                <input
                  type="checkbox"
                  checked={crmForm.marketing_opt_in}
                  onChange={(e) => setCrmForm({ ...crmForm, marketing_opt_in: e.target.checked })}
                  className="h-4 w-4 rounded border-stone-300 text-gloria-500"
                />
                Opted-in to Promotional Emails
              </label>

              <div className="flex items-center justify-between pt-1">
                {crmSavedToast ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-pine-600">
                    <CheckCircle2 className="h-4 w-4" />
                    CRM Profile Saved
                  </span>
                ) : (
                  <span role="alert" className="text-xs font-semibold text-red-700">
                    {crmError}
                  </span>
                )}
                <button
                  type="submit"
                  disabled={savingCrm}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gloria-500 px-4 py-2 text-xs font-bold text-white hover:bg-gloria-600"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingCrm ? 'Saving...' : 'Save CRM Notes'}
                </button>
              </div>
            </form>

            {/* Recent Order History */}
            <div className="mt-5 border-t border-stone-100 pt-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                Recent Orders ({selectedCustomerHistory.customerOrders.length})
              </h4>
              <div className="mt-2.5 space-y-2">
                {selectedCustomerHistory.customerOrders.slice(0, 10).map((ord) => (
                  <div
                    key={ord.id}
                    className="flex items-center justify-between rounded-xl border border-stone-200 p-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-ink">
                        #{ord.order_code} · {ord.status.toUpperCase()}
                      </p>
                      <p className="text-muted">
                        {formatGloriaDateTime(ord.created_at, tz)} ·{' '}
                        {(ord.items_json || []).map((i) => `${i.quantity}x ${i.name}`).join(', ')}
                      </p>
                    </div>
                    <span className="font-bold tabular-nums text-ink">
                      {formatCAD(ord.total_cents)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
