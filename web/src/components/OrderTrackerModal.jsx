import React, { useEffect, useRef, useState } from 'react';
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
  Truck,
} from 'lucide-react';
import {
  formatCAD,
  formatGloriaDateTime,
  formatOrderTypeLabel,
  formatPaymentMethodLabel,
} from '../lib/format';

const STEPS = [
  { key: 'pending', label: 'Order Sent', icon: BellRing },
  { key: 'preparing', label: 'Accepted', icon: ChefHat },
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
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const isCompleted = order?.status === 'completed';
  const isCancelled = order?.status === 'cancelled';
  const isTerminal = isCompleted || isCancelled;
  const [autoCloseSeconds, setAutoCloseSeconds] = useState(6);

  useEffect(() => {
    if (!isCompleted) {
      setAutoCloseSeconds(6);
      return undefined;
    }
    setAutoCloseSeconds(6);
    const interval = setInterval(() => {
      setAutoCloseSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          onCloseRef.current?.();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isCompleted, order?.order_code]);

  if (!order) return null;

  const currentIdx = STATUS_INDEX[order.status] ?? 0;

  const statusHeadline = {
    pending: 'Waiting for restaurant confirmation (ringing at counter)...',
    preparing:
      order.order_type === 'delivery'
        ? `Accepted! Kitchen is preparing your delivery order (~${order.estimated_minutes || 35} min).`
        : `Accepted! Kitchen is preparing your order (~${order.estimated_minutes || 20} min).`,
    ready:
      order.order_type === 'delivery'
        ? 'Your order is ready / out for delivery!'
        : order.order_type === 'dine_in'
          ? 'Your order is ready!'
          : 'Your order is ready at the pickup counter!',
    completed: 'Order completed & paid. Thank you!',
    cancelled: 'This order was declined by the restaurant.',
  }[order.status];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-cocoa-700 bg-cocoa-900 p-6 text-cream shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close order tracker"
          className="absolute right-4 top-4 rounded-full p-2 text-almond hover:bg-cocoa-800 hover:text-cream"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amberbavaria-500/30 bg-cocoa-950 px-3 py-1 text-xs font-semibold text-amberbavaria-400">
            <Clock className="h-3.5 w-3.5" />
            {formatGloriaDateTime(order.created_at, timezone)}
          </span>
          <p className="mt-3 text-xs font-semibold uppercase tracking-widest text-almond">
            Order ID
          </p>
          <h2 className="mt-1 font-display text-3xl font-bold tracking-tight text-cream tabular-nums sm:text-4xl">
            #{order.order_code}
          </h2>
          <p className="mt-2 text-sm font-medium text-cream">{statusHeadline}</p>
          {order.fulfillment_label && (
            <p className="mt-1 text-xs font-semibold text-amberbavaria-400">
              Fulfillment: {order.fulfillment_label}
            </p>
          )}
        </div>

        {isCancelled ? (
          <div className="mt-5 flex items-start gap-3 rounded-2xl border border-crimson/40 bg-crimson/10 p-4 text-sm text-red-200">
            <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-crimson" />
            <div>
              <p className="font-semibold">Order Declined</p>
              <p className="mt-0.5 text-xs text-red-300">
                {order.cancel_reason || 'The kitchen could not fulfill this order right now.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-4 gap-2">
            {STEPS.map((step, idx) => {
              const Icon = step.icon;
              const done = isCompleted || idx < currentIdx;
              const active = !isCompleted && idx === currentIdx;
              return (
                <div key={step.key} className="flex flex-col items-center text-center">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-full border-2 transition ${
                      active
                        ? 'border-amberbavaria-500 bg-amberbavaria-500 text-cocoa-950 shadow-md'
                        : done
                          ? 'border-pine-500 bg-pine-500 text-white'
                          : 'border-cocoa-700 bg-cocoa-950 text-almond/50'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 ${
                        active && order.status === 'pending' ? 'animate-bounce' : ''
                      }`}
                    />
                  </div>
                  <span
                    className={`mt-1.5 text-[11px] font-semibold ${
                      active ? 'text-amberbavaria-400' : done ? 'text-pine-500' : 'text-almond/50'
                    }`}
                  >
                    {step.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {isCompleted && (
          <div className="mt-5 flex items-start gap-3 rounded-2xl border border-pine-500/40 bg-pine-500/15 p-3.5 text-xs text-cream">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-pine-500" />
            <div>
              <p className="font-bold text-pine-500">Order Received &amp; Paid</p>
              <p className="mt-0.5 text-almond">
                Closing automatically in {autoCloseSeconds}s and clearing from your header so you can place a new order anytime.
              </p>
            </div>
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="flex items-center gap-2.5 rounded-xl border border-cocoa-700 bg-cocoa-950 p-3">
            {order.order_type === 'dine_in' ? (
              <UtensilsCrossed className="h-4 w-4 text-amberbavaria-400" />
            ) : order.order_type === 'delivery' ? (
              <Truck className="h-4 w-4 text-amberbavaria-400" />
            ) : (
              <Package className="h-4 w-4 text-amberbavaria-400" />
            )}
            <div>
              <p className="text-[11px] font-medium uppercase text-almond">Order Type</p>
              <p className="text-xs font-bold text-cream">
                {formatOrderTypeLabel(
                  order.order_type,
                  order.table_number,
                  order.party_size,
                  order.delivery_address
                )}
              </p>
              {order.order_type === 'delivery' && order.delivery_instructions && (
                <p className="mt-0.5 text-[11px] text-almond/80">
                  Note: {order.delivery_instructions}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 rounded-xl border border-cocoa-700 bg-cocoa-950 p-3">
            {order.payment_method === 'cash_on_counter' ? (
              <Banknote className="h-4 w-4 text-amberbavaria-400" />
            ) : (
              <CreditCard className="h-4 w-4 text-amberbavaria-400" />
            )}
            <div>
              <p className="text-[11px] font-medium uppercase text-almond">Payment</p>
              <p className="text-xs font-bold text-cream">
                {formatPaymentMethodLabel(order.payment_method, order.order_type)}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 rounded-2xl border border-cocoa-700 bg-cocoa-950 p-4">
          <div className="flex items-center justify-between border-b border-cocoa-700 pb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-almond">
              Order Items · {order.customer_name}
            </span>
            <span className="text-xs font-semibold text-amberbavaria-400">
              {order.payment_status === 'paid'
                ? 'Paid'
                : order.order_type === 'delivery'
                  ? 'Pay on Delivery'
                  : 'Pay at Counter'}
            </span>
          </div>

          <ul className="mt-3 space-y-2.5 text-sm">
            {(order.items || []).map((line, i) => (
              <li key={i} className="flex justify-between gap-3">
                <div>
                  <span className="font-bold text-amberbavaria-400">{line.quantity} ×</span>{' '}
                  <span className="font-medium text-cream">{line.name}</span>
                  {(line.addons || []).map((a, idx) => (
                    <p key={idx} className="pl-5 text-xs text-almond/80">
                      {a.group_name}: {a.option_name}
                      {a.price_cents > 0 ? ` (+${formatCAD(a.price_cents)})` : ''}
                    </p>
                  ))}
                  {line.notes && (
                    <p className="pl-5 text-xs italic text-amberbavaria-400">Note: {line.notes}</p>
                  )}
                </div>
                <span className="shrink-0 tabular-nums font-semibold text-cream">
                  {formatCAD(line.line_total_cents)}
                </span>
              </li>
            ))}
          </ul>

          {order.special_instructions && (
            <p className="mt-3 rounded-lg border border-amberbavaria-500/30 bg-amberbavaria-500/10 px-3 py-2 text-xs text-amberbavaria-400">
              <strong>Instructions:</strong> {order.special_instructions}
            </p>
          )}

          <div className="mt-3 space-y-1 border-t border-cocoa-700 pt-3 text-xs text-almond">
            <div className="flex justify-between">
              <span>Sub-Total</span>
              <span className="tabular-nums">{formatCAD(order.subtotal_cents)}</span>
            </div>
            {Number(order.discount_cents || 0) > 0 && (
              <div className="flex justify-between font-semibold text-pine-500">
                <span>{order.applied_offer_title || 'Offer Discount'}</span>
                <span className="tabular-nums">-{formatCAD(order.discount_cents)}</span>
              </div>
            )}
            {order.applied_offer_title && Number(order.discount_cents || 0) === 0 && (
              <div className="flex justify-between font-semibold text-pine-500">
                <span>Reward Applied</span>
                <span>{order.applied_offer_title}</span>
              </div>
            )}
            {order.order_type === 'delivery' && (
              <div className="flex justify-between">
                <span>Delivery Fee</span>
                <span className="tabular-nums">
                  {Number(order.delivery_fee_cents || 0) > 0
                    ? formatCAD(order.delivery_fee_cents)
                    : 'FREE'}
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span>{order.tax_label || 'GST (5%)'}</span>
              <span className="tabular-nums">{formatCAD(order.tax_cents)}</span>
            </div>
            <div className="flex justify-between pt-1 text-sm font-bold text-cream">
              <span>Total (CAD)</span>
              <span className="tabular-nums text-amberbavaria-400">{formatCAD(order.total_cents)}</span>
            </div>
          </div>
        </div>

        <div className={`mt-5 flex items-center gap-3 ${isTerminal ? 'justify-end' : 'justify-between'}`}>
          {!isTerminal && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cocoa-700 px-3.5 py-2.5 text-xs font-semibold text-cream hover:bg-cocoa-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh Status
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-amberbavaria-500 px-5 py-2.5 text-xs font-bold text-cocoa-950 hover:bg-amberbavaria-400"
          >
            {isCompleted
              ? 'Done · Order Again'
              : isCancelled
                ? 'Dismiss · Back to Menu'
                : 'Back to Menu'}
          </button>
        </div>
      </div>
    </div>
  );
}
