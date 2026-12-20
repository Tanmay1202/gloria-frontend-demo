import React, { useEffect, useMemo, useState } from 'react';
import { Search, Download, Star, Phone, Mail } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { downloadCsv, formatCAD, formatGloriaDateTime, formatPlainAmount } from '../../lib/format';

export default function AdminCustomersTab({ settings }) {
  const [customers, setCustomers] = useState([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      const { data, error } = await supabase.rpc('get_admin_analytics', { p_days: 365 });
      if (!active) return;
      if (!error && data?.customers) setCustomers(data.customers);
      setLoading(false);
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        (c.customer_name || '').toLowerCase().includes(q) ||
        (c.customer_phone || '').toLowerCase().includes(q) ||
        (c.customer_email || '').toLowerCase().includes(q)
    );
  }, [customers, query]);

  const exportCsv = () => {
    downloadCsv(
      `schnitzelz-customers-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Name', 'Phone', 'Email', 'Order Count', 'Total Spent (CAD)', 'Last Order'],
      filtered.map((c) => [
        c.customer_name,
        c.customer_phone,
        c.customer_email || '',
        c.order_count,
        formatPlainAmount(c.total_spent_cents),
        c.last_order_at,
      ])
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search customers by name, phone, or email..."
            className="w-full rounded-xl border border-stone-200 bg-stone-50 py-2 pl-9 pr-3 text-sm text-ink focus:border-gloria-500 focus:bg-white focus:outline-none"
          />
        </div>

        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800"
        >
          <Download className="h-3.5 w-3.5" />
          Export Customers CSV ({filtered.length})
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
        {loading ? (
          <div className="p-8 text-center text-sm text-muted">Loading customers...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted">
            No customer records yet. Every order placed automatically builds your owned Canadian customer list here.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-stone-200 bg-stone-50 text-xs font-bold uppercase text-stone-500">
                <tr>
                  <th className="px-5 py-3.5">Customer</th>
                  <th className="px-5 py-3.5">Contact</th>
                  <th className="px-5 py-3.5">Orders</th>
                  <th className="px-5 py-3.5">Total Spent</th>
                  <th className="px-5 py-3.5">Last Order</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filtered.map((c, idx) => (
                  <tr key={idx} className="hover:bg-stone-50/60">
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-ink">{c.customer_name}</div>
                      <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600">
                        <Star className="h-3 w-3 fill-blue-500 text-blue-500" />
                        {c.order_count <= 1 ? '1st order' : `Repeat (${c.order_count} orders)`}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-stone-600">
                      <div className="flex items-center gap-1.5">
                        <Phone className="h-3 w-3 text-stone-400" />
                        {c.customer_phone}
                      </div>
                      {c.customer_email && (
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <Mail className="h-3 w-3 text-stone-400" />
                          {c.customer_email}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3.5 font-semibold tabular-nums text-ink">
                      {c.order_count}
                    </td>
                    <td className="px-5 py-3.5 font-bold tabular-nums text-ink">
                      {formatCAD(c.total_spent_cents)}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-muted">
                      {formatGloriaDateTime(c.last_order_at, settings?.timezone || 'America/Vancouver')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
