import React from 'react';
import {
  CheckCircle2,
  Clock,
  ChefHat,
  BellRing,
  XCircle,
  RefreshCw,
  X,
  Banknote,
  CreditCard,
  UtensilsCrossed,
  Package,
} from 'lucide-react';
import {
  formatCAD,
  formatCanadianTime,
  formatOrderTypeLabel,
  formatPaymentMethodLabel,
} from '../lib/format';

const STEPS = [
  { key: 'pending', label: 'Order Sent', icon: BellRing },
  { key: 'preparing', label: 'Preparing', icon: ChefHat },
  { key: 'ready', label: 'Ready', icon: CheckCircle2 },
  { key: 'completed', label: 'Completed', icon: CheckCircle2 },
];

const STATUS_INDEX = {
  pending: 0,
  preparing: 1,
  ready: 2,
  completed: 3,
};

export default function OrderTrackerModal({
  order,
  timezone,
  onClose,
  onRefresh,
  refreshing,
}) {
  if (!order) return null;

  const isCancelled = order.status === 'cancelled';
  const currentIdx = STATUS_INDEX[order.status] ?? 0;

  const statusHeadline = {
    pending: 'Ringing at the counter tablet...',
    preparing: `Accepted! Kitchen is preparing your order (~${order.estimated_minutes || 20} min).`,
    ready:
      order.order_type === 'dine_in'
        ? 'Your order is ready! Our team or counter has it ready.'
        : 'Your order is ready for pickup at the counter!',
    completed: 'Order completed & settled. Enjoy your meal!',
    cancelled: 'This order was declined by the restaurant.',
  }[order.status];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4 backdrop-blur-sm">
      <div className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close order tracker"
          className="absolute right-4 top-4 rounded-full p-2 text-muted hover:bg-stone-100 hover:text-ink"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Unique Order ID Hero */}
        <div className="text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-pine-50 px-3 py-1 text-xs font-semibold text-pine-700">
            <Clock className="h-3.5 w-3.5" />
            Placed at {formatCanadianTime(order.created_at, timezone)}
          </span>
          <p className="mt-3 text-xs font-semibold uppercase tracking-widest text-muted">
            Unique Order ID
          </p>
          <h2 className="mt-1 font-display text-4xl font-bold tracking-tight text-ink tabular-nums">
            {order.order_code}
          </h2>
          <p className="mt-2 text-sm font-medium text-ink">{statusHeadline}</p>
        </div>

        {/* Status Stepper */}
        {isCancelled ? (
          <div className="mt-5 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div>
              <p className="font-semibold">Order Cancelled</p>
              <p className="mt-0.5 text-xs text-red-700">
                {order.cancel_reason || 'The kitchen could not fulfill this order right now.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-4 gap-2">
            {STEPS.map((step, idx) => {
              const Icon = step.icon;
              const done = idx < currentIdx;
              const active = idx === currentIdx;
              return (
                <div key={step.key} className="flex flex-col items-center text-center">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-full border-2 transition ${
                      active
                        ? 'border-maple-500 bg-maple-500 text-white shadow-md shadow-maple-500/25'
                        : done
                          ? 'border-pine-600 bg-pine-600 text-white'
                          : 'border-stone-200 bg-stone-50 text-stone-400'
                    }`}
                  >
                    <Icon className={`h-4 w-4 ${active && order.status === 'pending' ? 'animate-bounce' : ''}`} />
                  </div>
                  <span
                    className={`mt-1.5 text-[11px] font-semibold ${
                      active ? 'text-maple-700' : done ? 'text-pine-700' : 'text-stone-400'
                    }`}
                  >
                    {step.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* Order Metadata Pills */}
        <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="flex items-center gap-2.5 rounded-xl bg-cream p-3">
            {order.order_type === 'dine_in' ? (
              <UtensilsCrossed className="h-4 w-4 text-maple-600" />
            ) : (
              <Package className="h-4 w-4 text-maple-600" />
            )}
            <div>
              <p className="text-[11px] font-medium uppercase text-muted">Order Type</p>
              <p className="text-xs font-bold text-ink">
                {formatOrderTypeLabel(order.order_type, order.table_number)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 rounded-xl bg-cream p-3">
            {order.payment_method === 'cash_on_counter' ? (
              <Banknote className="h-4 w-4 text-pine-700" />
            ) : (
              <CreditCard className="h-4 w-4 text-pine-700" />
            )}
            <div>
              <p className="text-[11px] font-medium uppercase text-muted">Payment</p>
              <p className="text-xs font-bold text-ink">
                {formatPaymentMethodLabel(order.payment_method)}
              </p>
            </div>
          </div>
        </div>

        {/* Itemized Receipt */}
        <div className="mt-5 rounded-2xl border border-stone-200 p-4">
          <div className="flex items-center justify-between border-b border-stone-100 pb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              Order Summary · {order.customer_name}
            </span>
            <span className="text-xs font-semibold text-pine-700">
              {order.payment_status === 'paid' ? 'Paid' : 'Pay at Counter'}
            </span>
          </div>

          <ul className="mt-3 space-y-2 text-sm">
            {(order.items || []).map((line, i) => (
              <li key={i} className="flex justify-between gap-3">
                <div>
                  <span className="font-semibold text-ink">{line.quantity}×</span>{' '}
                  <span className="text-ink">{line.name}</span>
                  {line.notes && (
                    <p className="text-xs text-maple-700 italic">Note: {line.notes}</p>
                  )}
                </div>
                <span className="shrink-0 tabular-nums font-medium text-ink">
                  {formatCAD(line.line_total_cents)}
                </span>
              </li>
            ))}
          </ul>

          {order.special_instructions && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <strong>Instructions:</strong> {order.special_instructions}
            </p>
          )}

          <div className="mt-3 space-y-1 border-t border-stone-100 pt-3 text-xs text-muted">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatCAD(order.subtotal_cents)}</span>
            </div>
            <div className="flex justify-between">
              <span>{order.tax_label || 'HST (13%)'}</span>
              <span className="tabular-nums">{formatCAD(order.tax_cents)}</span>
            </div>
            <div className="flex justify-between pt-1 text-sm font-bold text-ink">
              <span>Total (CAD)</span>
              <span className="tabular-nums">{formatCAD(order.total_cents)}</span>
            </div>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 px-3.5 py-2.5 text-xs font-semibold text-ink hover:bg-stone-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh Status
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-ink px-5 py-2.5 text-xs font-semibold text-white hover:bg-stone-800"
          >
            Back to Menu
          </button>
        </div>
      </div>
    </div>
  );
}
