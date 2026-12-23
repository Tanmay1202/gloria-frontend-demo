import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Printer,
  TrendingUp,
  ShoppingBag,
  CreditCard,
  Users,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { fetchAllRows } from '../../lib/orders';
import { downloadWorkbookXlsx } from '../../lib/excel';
import { formatCAD, formatPlainAmount } from '../../lib/format';

function getRestaurantTodayIso(tz = 'America/Vancouver') {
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

export default function AdminReportsTab({ orders, settings }) {
  const [eodDate, setEodDate] = useState(() =>
    getRestaurantTodayIso(settings?.timezone || 'America/Vancouver')
  );
  const [eod, setEod] = useState(null);
  const [days, setDays] = useState(30);
  const [analytics, setAnalytics] = useState(null);
  const [hoveredDay, setHoveredDay] = useState(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let active = true;
    async function loadReports() {
      setLoading(true);
      const [eodRes, anaRes] = await Promise.all([
        supabase.rpc('get_end_of_day_report', { p_date: eodDate }),
        supabase.rpc('get_admin_analytics', { p_days: days }),
      ]);
      if (!active) return;
      const failed = Boolean(eodRes.error || anaRes.error);
      setProblem(failed ? 'Reports could not be loaded, so numbers may be missing. Please try again.' : '');
      // Never leave another day's numbers on screen under a new date
      setEod(eodRes.error ? null : eodRes.data);
      setAnalytics(anaRes.error ? null : anaRes.data);
      setLoading(false);
    }
    loadReports();
    return () => {
      active = false;
    };
  }, [eodDate, days, orders.length]);

  const shiftDate = (delta) => {
    const d = new Date(`${eodDate}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + delta);
    setEodDate(d.toISOString().slice(0, 10));
  };

  const summary = analytics?.summary || {};
  const dailySeries = analytics?.daily || [];
  const topItems = analytics?.top_items || [];

  const maxDailyRevenue = useMemo(
    () => Math.max(100, ...dailySeries.map((d) => Number(d.revenue_cents || 0))),
    [dailySeries]
  );

  const [exportingExcel, setExportingExcel] = useState(false);

  const exportOrdersExcel = async () => {
    setExportingExcel(true);
    setProblem('');
    let exportList;
    try {
      exportList = await fetchAllRows((from, to) =>
        supabase.from('orders').select('*').order('created_at', { ascending: false }).range(from, to)
      );
    } catch {
      setProblem('The export was not created. Check the internet connection and try again.');
      setExportingExcel(false);
      return;
    }
    const todayStr = getRestaurantTodayIso(settings?.timezone || 'America/Vancouver');
    downloadWorkbookXlsx(`schnitzelz-reports-${todayStr}.xlsx`, [
      {
        name: 'Orders',
        headers: [
          'Order ID',
          'Created At',
          'Status',
          'Order Type',
          'Table',
          'Payment Method',
          'Payment Status',
          'Customer Name',
          'Phone',
          'Email',
          'Delivery Address',
          'Offer / Promo',
          'Sub-Total (CAD)',
          'Discount (CAD)',
          'Delivery Fee (CAD)',
          'Tax (CAD)',
          'Total (CAD)',
          'Items',
        ],
        rows: exportList.map((o) => [
          o.order_code,
          o.created_at,
          o.status,
          o.order_type,
          o.table_number || '',
          o.payment_method,
          o.payment_status,
          o.customer_name,
          o.customer_phone,
          o.customer_email || '',
          o.delivery_address || '',
          o.applied_offer_title || o.promo_code || '',
          Number(((o.subtotal_cents || 0) / 100).toFixed(2)),
          Number(((o.discount_cents || 0) / 100).toFixed(2)),
          Number(((o.delivery_fee_cents || 0) / 100).toFixed(2)),
          Number(((o.tax_cents || 0) / 100).toFixed(2)),
          Number(((o.total_cents || 0) / 100).toFixed(2)),
          (o.items_json || []).map((i) => `${i.quantity}x ${i.name}`).join('; '),
        ]),
        currencyCols: [12, 13, 14, 15, 16],
      },
      {
        name: `Summary (${days}d)`,
        headers: ['Metric', 'Value'],
        rows: [
          ['Period Days', days],
          ['Total Revenue (CAD)', Number(((summary.total_revenue_cents || 0) / 100).toFixed(2))],
          ['Tax Collected (CAD)', Number(((summary.total_tax_cents || 0) / 100).toFixed(2))],
          ['Delivery Fees Collected (CAD)', Number(((summary.delivery_fees_cents || 0) / 100).toFixed(2))],
          ['Total Orders', summary.total_orders || 0],
          ['Avg Order Value (CAD)', Number(((summary.avg_order_cents || 0) / 100).toFixed(2))],
          ['Cash Revenue (CAD)', Number(((summary.cash_revenue_cents || 0) / 100).toFixed(2))],
          ['Card Revenue (CAD)', Number(((summary.card_revenue_cents || 0) / 100).toFixed(2))],
          ['Pickup Orders', summary.pickup_orders || 0],
          ['Dine-In Orders', summary.dine_in_orders || 0],
          ['Delivery Orders', summary.delivery_orders || 0],
          ['Unique Customers', summary.unique_customers || 0],
        ],
      },
      {
        name: 'Top Items',
        headers: ['Menu Item', 'Qty Sold', 'Revenue (CAD)'],
        rows: topItems.map((it) => [
          it.name,
          Number(it.qty_sold || 0),
          Number(((it.revenue_cents || 0) / 100).toFixed(2)),
        ]),
        currencyCols: [2],
      },
    ]);
    setExportingExcel(false);
  };

  const cashTotal = Number(summary.cash_revenue_cents || 0);
  const cardTotal = Number(summary.card_revenue_cents || 0);
  const totalRev = Math.max(1, cashTotal + cardTotal);
  const cashPct = Math.round((cashTotal / totalRev) * 100);

  return (
    <div className="space-y-6">
      {problem && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700"
        >
          {problem}
        </p>
      )}
      {/* Section 1: Exact GloriaFood End of Day Report Replica */}
      <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-ink">End of Day report</h2>
            <p className="text-xs text-muted">
              {eod?.is_accepting_orders ? 'Restaurant currently open' : 'Restaurant paused'} ·{' '}
              {settings?.timezone || 'America/Vancouver'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => shiftDate(-1)}
              className="rounded-lg border border-stone-200 p-2 text-stone-600 hover:bg-stone-50"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              type="date"
              value={eodDate}
              onChange={(e) => setEodDate(e.target.value)}
              className="rounded-lg border border-stone-200 px-3 py-1.5 text-sm font-semibold text-ink focus:border-gloria-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => shiftDate(1)}
              className="rounded-lg border border-stone-200 p-2 text-stone-600 hover:bg-stone-50"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="ml-2 inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-3 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-50"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
          </div>
        </div>

        <div className="space-y-5 bg-stone-50/50 p-6">
          <div>
            <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-stone-500">
              Sales performance
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-stone-200 bg-white p-4">
                <p className="text-xs text-stone-500">Sales (CAD)</p>
                <p className="mt-2 text-3xl font-bold tabular-nums text-ink">
                  {formatPlainAmount(eod?.sales_cents || 0)}
                </p>
              </div>
              <div className="rounded-xl border border-stone-200 bg-white p-4">
                <p className="text-xs text-stone-500">Online orders</p>
                <p className="mt-2 text-3xl font-bold tabular-nums text-ink">
                  {eod?.order_count ?? 0}
                </p>
              </div>
            </div>
          </div>

          <div>
            <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-stone-500">
              Sales breakdown
            </p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-stone-200 bg-white p-4">
                <p className="text-xs text-stone-500">Sub-Totals (CAD)</p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
                  {formatPlainAmount(eod?.subtotal_cents || 0)}
                </p>
                <p className="mt-1 text-xs text-stone-500">
                  with {formatPlainAmount(eod?.tax_cents || 0)} Tax ({settings?.tax_label || 'GST 5%'})
                </p>
              </div>

              <div className="rounded-xl border border-stone-200 bg-white p-4">
                <p className="text-xs text-stone-500">Cash at Counter (CAD)</p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
                  {formatPlainAmount(eod?.cash_cents || 0)}
                </p>
                <p className="mt-1 text-xs text-stone-500">Pickup: {eod?.pickup_count ?? 0} orders</p>
              </div>

              <div className="rounded-xl border border-stone-200 bg-white p-4">
                <p className="text-xs text-stone-500">Card at Counter (CAD)</p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
                  {formatPlainAmount(eod?.card_cents || 0)}
                </p>
                <p className="mt-1 text-xs text-stone-500">Dine-In: {eod?.dine_in_count ?? 0} orders</p>
              </div>

              <div className="rounded-xl border border-stone-200 bg-white p-4">
                <p className="text-xs text-stone-500">Delivery fees (CAD)</p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
                  {formatPlainAmount(eod?.delivery_fees_cents || 0)}
                </p>
                <p className="mt-1 text-xs text-stone-500">Delivery: {eod?.delivery_count ?? 0} orders</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Section 2: Analytics & Charts */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-ink">Sales &amp; Order Analytics</h2>
          <p className="text-xs text-muted">
            Server-aggregated directly in Supabase PostgreSQL (CAD)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-stone-200 bg-white p-1">
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  days === d ? 'bg-gloria-500 text-white' : 'text-stone-600 hover:bg-stone-50'
                }`}
              >
                {d} Days
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={exportingExcel}
            onClick={exportOrdersExcel}
            className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-3.5 py-2 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {exportingExcel ? 'Preparing Excel...' : 'Download Excel (.xlsx)'}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          icon={TrendingUp}
          label={`Revenue (${days}d)`}
          value={formatCAD(summary.total_revenue_cents || 0)}
          sub={`Tax ${formatCAD(summary.total_tax_cents || 0)}`}
        />
        <KpiCard
          icon={ShoppingBag}
          label={`Total Orders (${days}d)`}
          value={String(summary.total_orders || 0)}
          sub={`Avg ${formatCAD(summary.avg_order_cents || 0)} / order`}
        />
        <KpiCard
          icon={CreditCard}
          label="Counter Payment Split"
          value={`${100 - cashPct}% Card / ${cashPct}% Cash`}
          sub={`${summary.card_orders || 0} card · ${summary.cash_orders || 0} cash`}
        />
        <KpiCard
          icon={Users}
          label="Unique Customers"
          value={String(summary.unique_customers || 0)}
          sub={`Pickup ${summary.pickup_orders || 0} · Dine-In ${summary.dine_in_orders || 0} · Deliv ${summary.delivery_orders || 0}`}
        />
      </div>

      {/* Daily Revenue Bar Chart */}
      <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-ink">Daily Revenue (CAD)</h3>
            <p className="text-xs text-muted">
              {hoveredDay
                ? `${hoveredDay.day}: ${formatCAD(hoveredDay.revenue_cents)} across ${hoveredDay.order_count} orders (Cash ${formatCAD(hoveredDay.cash_cents)} · Card ${formatCAD(hoveredDay.card_cents)})`
                : 'Hover any bar to inspect daily revenue & order count'}
            </p>
          </div>
          {loading && <span className="text-xs text-muted">Updating...</span>}
        </div>

        <div className="mt-5 h-56 w-full">
          {dailySeries.length === 0 ? (
            <div className="flex h-full items-center justify-center text-sm text-muted">
              No chart data yet.
            </div>
          ) : (
            <svg
              viewBox={`0 0 ${Math.max(dailySeries.length * 24, 300)} 180`}
              className="h-full w-full overflow-visible"
              preserveAspectRatio="none"
            >
              {[0.25, 0.5, 0.75, 1].map((frac) => (
                <line
                  key={frac}
                  x1="0"
                  x2={dailySeries.length * 24}
                  y1={155 - frac * 135}
                  y2={155 - frac * 135}
                  stroke="#E7E5E4"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
              ))}

              {dailySeries.map((pt, idx) => {
                const rev = Number(pt.revenue_cents || 0);
                const h = rev > 0 ? Math.max(6, (rev / maxDailyRevenue) * 135) : 2;
                const x = idx * 24 + 4;
                const y = 155 - h;
                const isHover = hoveredDay?.day === pt.day;
                return (
                  <g
                    key={pt.day}
                    onMouseEnter={() => setHoveredDay(pt)}
                    onMouseLeave={() => setHoveredDay(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={x}
                      y={y}
                      width="16"
                      height={h}
                      rx="4"
                      fill={
                        rev === 0 ? '#E5E7EB' : isHover ? '#DF6E0E' : '#F58220'
                      }
                    />
                    {(idx === 0 ||
                      idx === dailySeries.length - 1 ||
                      idx % Math.ceil(dailySeries.length / 6) === 0) && (
                      <text
                        x={x + 8}
                        y="173"
                        textAnchor="middle"
                        fontSize="9"
                        fill="#78716C"
                      >
                        {String(pt.day).slice(5)}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          )}
        </div>
      </div>

      {/* Top Selling Dishes */}
      <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
        <h3 className="text-base font-bold text-ink">Top Selling Menu Items ({days}d)</h3>
        {topItems.length === 0 ? (
          <p className="mt-3 text-sm text-muted">
            Place orders on the website to see best-selling dishes populate here automatically.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {topItems.map((item) => {
              const maxQty = Math.max(1, Number(topItems[0]?.qty_sold || 1));
              const pct = Math.max(8, Math.round((item.qty_sold / maxQty) * 100));
              return (
                <div key={item.name} className="space-y-1">
                  <div className="flex justify-between text-sm">
                    <span className="font-semibold text-ink">{item.name}</span>
                    <span className="tabular-nums text-stone-600">
                      {item.qty_sold} sold · <strong>{formatCAD(item.revenue_cents)}</strong>
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-stone-100">
                    <div
                      className="h-full rounded-full bg-gloria-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function KpiCard({ icon: Icon, label, value, sub }) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-stone-500">{label}</span>
        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gloria-50 text-gloria-600">
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <p className="mt-2.5 text-xl font-bold tabular-nums text-ink">{value}</p>
      <p className="mt-0.5 text-xs text-muted">{sub}</p>
    </div>
  );
}
