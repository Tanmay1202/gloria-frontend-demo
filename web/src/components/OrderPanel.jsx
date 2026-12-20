import React from 'react';
import {
  ShoppingBag,
  UtensilsCrossed,
  Package,
  Banknote,
  CreditCard,
  Trash2,
  Plus,
  Minus,
  AlertCircle,
  Loader2,
  ArrowRight,
  Clock,
} from 'lucide-react';
import { calculateTaxCents, formatCAD } from '../lib/format';

export default function OrderPanel({
  settings,
  cartLines,
  orderType,
  onOrderTypeChange,
  tableNumber,
  onTableNumberChange,
  partySize,
  onPartySizeChange,
  fulfillmentSlots,
  fulfillmentLabel,
  onFulfillmentChange,
  paymentMethod,
  onPaymentMethodChange,
  customerName,
  onCustomerNameChange,
  customerPhone,
  onCustomerPhoneChange,
  customerEmail,
  onCustomerEmailChange,
  specialInstructions,
  onSpecialInstructionsChange,
  onIncrementLine,
  onDecrementLine,
  onClearCart,
  onSubmitOrder,
  submitting,
  errorMessage,
}) {
  const subtotalCents = cartLines.reduce((sum, line) => {
    const addonsSum = (line.addons || []).reduce((a, o) => a + o.price_cents, 0);
    return sum + (line.item.price_cents + addonsSum) * line.quantity;
  }, 0);

  const taxRateBps = settings?.tax_rate_bps ?? 500;
  const taxLabel = settings?.tax_label ?? 'GST (5%)';
  const taxCents = calculateTaxCents(subtotalCents, taxRateBps);
  const totalCents = subtotalCents + taxCents;
  const isAccepting = settings?.is_accepting_orders !== false;
  const counterLabel = orderType === 'dine_in' ? 'Counter' : 'Pickup Counter';

  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between border-b border-stone-100 pb-3.5">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-5 w-5 text-gloria-500" />
          <h2 className="font-display text-lg font-bold text-ink">Your Order</h2>
        </div>
        {cartLines.length > 0 && (
          <button
            type="button"
            onClick={onClearCart}
            className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-red-600"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        )}
      </div>

      {!isAccepting && (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold">Online Ordering Temporarily Paused</p>
            <p className="mt-0.5 text-amber-800">
              The restaurant has paused incoming orders on their counter tablet / portal. Please check back soon.
            </p>
          </div>
        </div>
      )}

      {/* 1. Order Type */}
      <div className="mt-4 space-y-2">
        <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
          1. Order Type
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onOrderTypeChange('takeaway')}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
              orderType === 'takeaway'
                ? 'border-gloria-500 bg-gloria-50 text-gloria-700 ring-1 ring-gloria-500/30'
                : 'border-stone-200 bg-cream/40 text-muted hover:border-stone-300 hover:text-ink'
            }`}
          >
            <Package className="h-4 w-4" />
            Pickup
          </button>
          <button
            type="button"
            onClick={() => onOrderTypeChange('dine_in')}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
              orderType === 'dine_in'
                ? 'border-gloria-500 bg-gloria-50 text-gloria-700 ring-1 ring-gloria-500/30'
                : 'border-stone-200 bg-cream/40 text-muted hover:border-stone-300 hover:text-ink'
            }`}
          >
            <UtensilsCrossed className="h-4 w-4" />
            Dine-In
          </button>
        </div>

        {orderType === 'dine_in' && (
          <div className="grid grid-cols-2 gap-2 pt-1">
            <input
              type="text"
              maxLength={20}
              value={tableNumber}
              onChange={(e) => onTableNumberChange(e.target.value)}
              placeholder="Table # (optional)"
              className="w-full rounded-xl border border-stone-200 bg-cream/50 px-3 py-2 text-sm text-ink placeholder:text-stone-400 focus:border-gloria-500 focus:bg-white focus:outline-none"
            />
            <input
              type="number"
              min={1}
              max={40}
              value={partySize}
              onChange={(e) => onPartySizeChange(e.target.value)}
              placeholder="Guests (optional)"
              className="w-full rounded-xl border border-stone-200 bg-cream/50 px-3 py-2 text-sm text-ink placeholder:text-stone-400 focus:border-gloria-500 focus:bg-white focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* 2. Fulfillment Time */}
      <div className="mt-4 space-y-1.5">
        <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
          <Clock className="h-3.5 w-3.5" />
          2. Pickup / Fulfillment Time
        </label>
        <select
          value={fulfillmentLabel}
          onChange={(e) => onFulfillmentChange(e.target.value)}
          className="w-full rounded-xl border border-stone-200 bg-cream/50 px-3 py-2 text-sm font-medium text-ink focus:border-gloria-500 focus:bg-white focus:outline-none"
        >
          {fulfillmentSlots.map((slot) => (
            <option key={slot} value={slot}>
              {slot}
            </option>
          ))}
        </select>
      </div>

      {/* 3. Payment Method */}
      <div className="mt-4 space-y-2">
        <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
          3. Payment at Counter
        </label>
        <div className="grid grid-cols-1 gap-2">
          <button
            type="button"
            onClick={() => onPaymentMethodChange('cash_on_counter')}
            className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${
              paymentMethod === 'cash_on_counter'
                ? 'border-pine-500 bg-pine-50 text-ink ring-1 ring-pine-500/30'
                : 'border-stone-200 bg-cream/40 text-muted hover:border-stone-300 hover:text-ink'
            }`}
          >
            <Banknote
              className={`h-4 w-4 shrink-0 ${
                paymentMethod === 'cash_on_counter' ? 'text-pine-600' : 'text-stone-400'
              }`}
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink">Cash at {counterLabel}</p>
              <p className="text-[11px] text-muted">Pay in CAD cash when picking up / dining</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onPaymentMethodChange('card_on_counter')}
            className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${
              paymentMethod === 'card_on_counter'
                ? 'border-pine-500 bg-pine-50 text-ink ring-1 ring-pine-500/30'
                : 'border-stone-200 bg-cream/40 text-muted hover:border-stone-300 hover:text-ink'
            }`}
          >
            <CreditCard
              className={`h-4 w-4 shrink-0 ${
                paymentMethod === 'card_on_counter' ? 'text-pine-600' : 'text-stone-400'
              }`}
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink">Card at {counterLabel}</p>
              <p className="text-[11px] text-muted">Interac Debit, Visa or Mastercard at counter</p>
            </div>
          </button>
        </div>
      </div>

      {/* 4. Cart Lines */}
      <div className="mt-5 border-t border-stone-100 pt-4">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted">
          4. Items ({cartLines.reduce((s, e) => s + e.quantity, 0)})
        </span>

        {cartLines.length === 0 ? (
          <div className="mt-3 rounded-xl bg-cream/70 px-4 py-6 text-center text-sm text-muted">
            Select dishes from the menu to build your order.
          </div>
        ) : (
          <ul className="mt-3 max-h-64 space-y-2.5 overflow-y-auto pr-1">
            {cartLines.map((line) => {
              const unitAddons = (line.addons || []).reduce((a, o) => a + o.price_cents, 0);
              const lineTotal = (line.item.price_cents + unitAddons) * line.quantity;
              return (
                <li
                  key={line.key}
                  className="flex items-start justify-between gap-2 rounded-xl bg-cream/55 p-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold leading-snug text-ink">{line.item.name}</p>
                    {(line.addons || []).map((a, idx) => (
                      <p key={idx} className="mt-0.5 text-[11px] text-muted">
                        {a.group_name}: {a.name}
                        {a.price_cents > 0 ? ` (+${formatCAD(a.price_cents)})` : ''}
                      </p>
                    ))}
                    {line.notes && (
                      <p className="mt-0.5 text-xs italic text-gloria-700">“{line.notes}”</p>
                    )}
                    <p className="mt-1 text-xs font-semibold tabular-nums text-ink">
                      {formatCAD(lineTotal)}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1 rounded-lg border border-stone-200 bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => onDecrementLine(line.key)}
                      className="flex h-6 w-6 items-center justify-center rounded text-ink hover:bg-stone-100"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="min-w-[20px] text-center text-xs font-bold tabular-nums">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => onIncrementLine(line.key)}
                      className="flex h-6 w-6 items-center justify-center rounded text-ink hover:bg-stone-100"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* 5. Customer Details */}
      <form onSubmit={onSubmitOrder} className="mt-4 space-y-2.5 border-t border-stone-100 pt-4">
        <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
          5. Your Contact Info
        </label>

        <input
          type="text"
          required
          maxLength={80}
          value={customerName}
          onChange={(e) => onCustomerNameChange(e.target.value)}
          placeholder="Full name *"
          className="w-full rounded-xl border border-stone-200 bg-cream/50 px-3 py-2 text-sm text-ink placeholder:text-stone-400 focus:border-gloria-500 focus:bg-white focus:outline-none"
        />

        <input
          type="tel"
          required
          maxLength={30}
          value={customerPhone}
          onChange={(e) => onCustomerPhoneChange(e.target.value)}
          placeholder="Canadian phone, e.g. +1 604-555-0199 *"
          className="w-full rounded-xl border border-stone-200 bg-cream/50 px-3 py-2 text-sm text-ink placeholder:text-stone-400 focus:border-gloria-500 focus:bg-white focus:outline-none"
        />

        <input
          type="email"
          maxLength={120}
          value={customerEmail}
          onChange={(e) => onCustomerEmailChange(e.target.value)}
          placeholder="Email for receipt (optional)"
          className="w-full rounded-xl border border-stone-200 bg-cream/50 px-3 py-2 text-sm text-ink placeholder:text-stone-400 focus:border-gloria-500 focus:bg-white focus:outline-none"
        />

        <textarea
          rows={2}
          maxLength={300}
          value={specialInstructions}
          onChange={(e) => onSpecialInstructionsChange(e.target.value)}
          placeholder="Allergies or order notes (optional)"
          className="w-full resize-none rounded-xl border border-stone-200 bg-cream/50 px-3 py-2 text-sm text-ink placeholder:text-stone-400 focus:border-gloria-500 focus:bg-white focus:outline-none"
        />

        <div className="space-y-1.5 rounded-xl bg-cream p-3.5 text-sm">
          <div className="flex justify-between text-muted">
            <span>Sub-Total</span>
            <span className="tabular-nums">{formatCAD(subtotalCents)}</span>
          </div>
          <div className="flex justify-between text-muted">
            <span>{taxLabel}</span>
            <span className="tabular-nums">{formatCAD(taxCents)}</span>
          </div>
          <div className="flex justify-between border-t border-stone-200/80 pt-2 text-base font-bold text-ink">
            <span>Total (CAD)</span>
            <span className="tabular-nums">{formatCAD(totalCents)}</span>
          </div>
        </div>

        {errorMessage && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={cartLines.length === 0 || submitting || !isAccepting}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gloria-500 px-4 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-gloria-600 disabled:cursor-not-allowed disabled:bg-stone-300"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Sending to Kitchen...
            </>
          ) : (
            <>
              Place Order · {formatCAD(totalCents)} CAD
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>
    </div>
  );
}
