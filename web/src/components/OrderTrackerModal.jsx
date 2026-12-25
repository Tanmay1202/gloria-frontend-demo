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
import StampCard from './StampCard';
import { useDialog } from '../lib/useDialog';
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
  stamps,
  timezone,
  phone,
  onClose,
  onRefresh,
  refreshing,
}) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const dialogRef = useDialog(onClose, Boolean(order));
  const isCompleted = order?.status === 'completed';
  const isCancelled = order?.status === 'cancelled';
  const isTerminal = isCompleted || isCancelled;
  const [autoCloseSeconds, setAutoCloseSeconds] = useState(15);

  useEffect(() => {
    if (!isCompleted) {
      setAutoCloseSeconds(15);
      return undefined;
    }
    setAutoCloseSeconds(15);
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

  const waitedMinutes = (Date.now() - new Date(order.created_at).getTime()) / 60000;
  const slowToConfirm = order.status === 'pending' && waitedMinutes > 5;

  const statusHeadline = {
    pending: 'Sent! Waiting for the restaurant to confirm.',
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-bark-900/50 p-4 backdrop-blur-sm">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Order ${order.order_code} status`}
        tabIndex={-1}
        className="relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-line bg-white p-5 text-bark-900 shadow-2xl focus:outline-none sm:p-6"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close order tracker"
          className="absolute right-4 top-4 rounded-full p-2 text-bark-500 hover:bg-honey-50 hover:text-bark-900"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-500/30 bg-cream-50 px-3 py-1 text-xs font-semibold text-brand-600">
            <Clock className="h-3.5 w-3.5" />
            {formatGloriaDateTime(order.created_at, timezone)}
          </span>
          <p className="mt-3 text-xs font-semibold uppercase tracking-widest text-bark-500">
            Order ID
          </p>
          <h2 className="mt-1 font-display text-3xl font-bold tracking-tight text-bark-900 tabular-nums sm:text-4xl">
            #{order.order_code}
          </h2>
          <p role="status" className="mt-2 text-sm font-medium text-bark-900">
            {statusHeadline}
          </p>
          {slowToConfirm && (
            <p className="mt-2 rounded-xl bg-honey-50 px-3 py-2 text-xs text-bark-900">
              Taking longer than usual? Call{' '}
              <a href={`tel:${phone.replace(/[^+\d]/g, '')}`} className="font-bold text-brand-600 underline">
                {phone}
              </a>{' '}
              and mention order #{order.order_code}.
            </p>
          )}
          {order.fulfillment_label && (
            <p className="mt-1 text-xs font-semibold text-brand-600">
              Fulfillment: {order.fulfillment_label}
            </p>
          )}
        </div>

        {isCancelled ? (
          <div className="mt-5 flex items-start gap-3 rounded-2xl border border-crimson/40 bg-crimson/10 p-4 text-sm text-red-700">
            <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-crimson" />
            <div>
              <p className="font-semibold">Order Declined</p>
              <p className="mt-0.5 text-xs text-red-700">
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
                        ? 'border-brand-500 bg-brand-500 text-white shadow-md'
                        : done
                          ? 'border-pine-500 bg-pine-500 text-white'
                          : 'border-line bg-cream-50 text-bark-500'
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
                      active ? 'text-brand-600' : done ? 'text-pine-600' : 'text-bark-500'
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
          <div className="mt-5 flex items-start gap-3 rounded-2xl border border-pine-500/40 bg-pine-50 p-3.5 text-xs text-bark-900">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-pine-600" />
            <div>
              <p className="font-bold text-pine-600">Order Received &amp; Paid</p>
              <p className="mt-0.5 text-bark-500">
                Closing automatically in {autoCloseSeconds}s and clearing from your header so you can place a new order anytime.
              </p>
            </div>
          </div>
        )}

        {!isCancelled && (
          <StampCard
            className="mt-5"
            stamps={stamps}
            pressLast={isCompleted}
            note={isCompleted ? 'Thank you! See you again soon.' : 'This order earns a stamp once it is completed.'}
          />
        )}

        <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="flex items-center gap-2.5 rounded-xl border border-line bg-cream-50 p-3">
            {order.order_type === 'dine_in' ? (
              <UtensilsCrossed className="h-4 w-4 text-brand-600" />
            ) : order.order_type === 'delivery' ? (
              <Truck className="h-4 w-4 text-brand-600" />
            ) : (
              <Package className="h-4 w-4 text-brand-600" />
            )}
            <div>
              <p className="text-[11px] font-medium uppercase text-bark-500">Order Type</p>
              <p className="text-xs font-bold text-bark-900">
                {formatOrderTypeLabel(
                  order.order_type,
                  order.table_number,
                  order.party_size,
                  order.delivery_address
                )}
              </p>
              {order.order_type === 'delivery' && order.delivery_instructions && (
                <p className="mt-0.5 text-[11px] text-bark-500">
                  Note: {order.delivery_instructions}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 rounded-xl border border-line bg-cream-50 p-3">
            {order.payment_method === 'cash_on_counter' ? (
              <Banknote className="h-4 w-4 text-brand-600" />
            ) : (
              <CreditCard className="h-4 w-4 text-brand-600" />
            )}
            <div>
              <p className="text-[11px] font-medium uppercase text-bark-500">Payment</p>
              <p className="text-xs font-bold text-bark-900">
                {formatPaymentMethodLabel(order.payment_method, order.order_type)}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 rounded-2xl border border-line bg-cream-50 p-4">
          <div className="flex items-center justify-between border-b border-line pb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-bark-500">
              Order Items · {order.customer_name}
            </span>
            <span className="text-xs font-semibold text-brand-600">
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
                  <span className="font-bold text-brand-600">{line.quantity} ×</span>{' '}
                  <span className="font-medium text-bark-900">{line.name}</span>
                  {(line.addons || []).map((a, idx) => (
                    <p key={idx} className="pl-5 text-xs text-bark-500">
                      {a.group_name}: {a.option_name}
                      {a.price_cents > 0 ? ` (+${formatCAD(a.price_cents)})` : ''}
                    </p>
                  ))}
                  {line.notes && (
                    <p className="pl-5 text-xs italic text-brand-600">Note: {line.notes}</p>
                  )}
                </div>
                <span className="shrink-0 tabular-nums font-semibold text-bark-900">
                  {formatCAD(line.line_total_cents)}
                </span>
              </li>
            ))}
          </ul>

          {order.special_instructions && (
            <p className="mt-3 rounded-lg border border-brand-500/30 bg-brand-50 px-3 py-2 text-xs text-brand-600">
              <strong>Instructions:</strong> {order.special_instructions}
            </p>
          )}

          <div className="mt-3 space-y-1 border-t border-line pt-3 text-xs text-bark-500">
            <div className="flex justify-between">
              <span>Sub-Total</span>
              <span className="tabular-nums">{formatCAD(order.subtotal_cents)}</span>
            </div>
            {Number(order.discount_cents || 0) > 0 && (
              <div className="flex justify-between font-semibold text-pine-600">
                <span>{order.applied_offer_title || 'Offer Discount'}</span>
                <span className="tabular-nums">-{formatCAD(order.discount_cents)}</span>
              </div>
            )}
            {order.applied_offer_title && Number(order.discount_cents || 0) === 0 && (
              <div className="flex justify-between font-semibold text-pine-600">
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
            <div className="flex justify-between pt-1 text-sm font-bold text-bark-900">
              <span>Total (CAD)</span>
              <span className="tabular-nums text-brand-600">{formatCAD(order.total_cents)}</span>
            </div>
          </div>
        </div>

        <div className={`mt-5 flex items-center gap-3 ${isTerminal ? 'justify-end' : 'justify-between'}`}>
          {!isTerminal && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3.5 py-2.5 text-xs font-semibold text-bark-900 hover:bg-honey-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh Status
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-brand-500 px-5 py-2.5 text-xs font-bold text-white hover:bg-brand-700"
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
