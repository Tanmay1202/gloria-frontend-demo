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
} from 'lucide-react';
import { calculateTaxCents, formatCAD } from '../lib/format';

export default function OrderPanel({
  settings,
  cartItems,
  orderType,
  onOrderTypeChange,
  tableNumber,
  onTableNumberChange,
  paymentMethod,
  onPaymentMethodChange,
  customerName,
  onCustomerNameChange,
  customerPhone,
  onCustomerPhoneChange,
  specialInstructions,
  onSpecialInstructionsChange,
  onIncrement,
  onDecrement,
  onClearCart,
  onSubmitOrder,
  submitting,
  errorMessage,
}) {
  const subtotalCents = cartItems.reduce(
    (sum, entry) => sum + entry.item.price_cents * entry.quantity,
    0
  );
  const taxRateBps = settings?.tax_rate_bps ?? 1300;
  const taxLabel = settings?.tax_label ?? 'HST (13%)';
  const taxCents = calculateTaxCents(subtotalCents, taxRateBps);
  const totalCents = subtotalCents + taxCents;
  const isAccepting = settings?.is_accepting_orders !== false;

  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between border-b border-stone-100 pb-3.5">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-5 w-5 text-maple-600" />
          <h2 className="font-display text-lg font-bold text-ink">Your Order</h2>
        </div>
        {cartItems.length > 0 && (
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
            <p className="font-semibold">Orders Temporarily Paused</p>
            <p className="mt-0.5 text-amber-800">
              The restaurant owner has paused online orders on the counter tablet. Please check back shortly.
            </p>
          </div>
        </div>
      )}

      {/* Step 1: Order Type (Dine-In vs Takeaway) */}
      <div className="mt-4 space-y-2">
        <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
          1. Order Type
        </label>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onOrderTypeChange('dine_in')}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
              orderType === 'dine_in'
                ? 'border-maple-500 bg-maple-50 text-maple-700 ring-1 ring-maple-500/30'
                : 'border-stone-200 bg-cream/40 text-muted hover:border-stone-300 hover:text-ink'
            }`}
          >
            <UtensilsCrossed className="h-4 w-4" />
            Dine-In
          </button>
          <button
            type="button"
            onClick={() => onOrderTypeChange('takeaway')}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
              orderType === 'takeaway'
                ? 'border-maple-500 bg-maple-50 text-maple-700 ring-1 ring-maple-500/30'
                : 'border-stone-200 bg-cream/40 text-muted hover:border-stone-300 hover:text-ink'
            }`}
          >
            <Package className="h-4 w-4" />
            Takeaway
          </button>
        </div>

        {orderType === 'dine_in' && (
          <div className="pt-1">
            <input
              type="text"
              maxLength={20}
              value={tableNumber}
              onChange={(e) => onTableNumberChange(e.target.value)}
              placeholder="Table number (optional, e.g. 4 or Patio 2)"
              className="w-full rounded-xl border border-stone-200 bg-cream/50 px-3 py-2 text-sm text-ink placeholder:text-stone-400 focus:border-maple-500 focus:bg-white focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* Step 2: Payment Option (Cash on Counter / Card on Counter) */}
      <div className="mt-4 space-y-2">
        <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
          2. Payment at Counter
        </label>
        <div className="grid grid-cols-1 gap-2">
          <button
            type="button"
            onClick={() => onPaymentMethodChange('cash_on_counter')}
            className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${
              paymentMethod === 'cash_on_counter'
                ? 'border-pine-600 bg-pine-50/70 text-ink ring-1 ring-pine-600/30'
                : 'border-stone-200 bg-cream/40 text-muted hover:border-stone-300 hover:text-ink'
            }`}
          >
            <Banknote
              className={`h-4 w-4 shrink-0 ${
                paymentMethod === 'cash_on_counter' ? 'text-pine-700' : 'text-stone-400'
              }`}
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink">Cash on Counter</p>
              <p className="text-[11px] text-muted">Pay in CAD cash when you arrive at counter</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onPaymentMethodChange('card_on_counter')}
            className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${
              paymentMethod === 'card_on_counter'
                ? 'border-pine-600 bg-pine-50/70 text-ink ring-1 ring-pine-600/30'
                : 'border-stone-200 bg-cream/40 text-muted hover:border-stone-300 hover:text-ink'
            }`}
          >
            <CreditCard
              className={`h-4 w-4 shrink-0 ${
                paymentMethod === 'card_on_counter' ? 'text-pine-700' : 'text-stone-400'
              }`}
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink">Card on Counter</p>
              <p className="text-[11px] text-muted">Interac Debit, Visa or Mastercard tap at counter</p>
            </div>
          </button>
        </div>
      </div>

      {/* Cart Items */}
      <div className="mt-5 border-t border-stone-100 pt-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted">
            3. Items ({cartItems.reduce((s, e) => s + e.quantity, 0)})
          </span>
        </div>

        {cartItems.length === 0 ? (
          <div className="mt-3 rounded-xl bg-cream/70 px-4 py-6 text-center text-sm text-muted">
            Add dishes from the menu to start your order.
          </div>
        ) : (
          <ul className="mt-3 max-h-60 space-y-2.5 overflow-y-auto pr-1">
            {cartItems.map(({ item, quantity, notes }) => (
              <li
                key={item.id}
                className="flex items-start justify-between gap-2 rounded-xl bg-cream/55 p-2.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink leading-snug">{item.name}</p>
                  {notes && <p className="mt-0.5 text-xs text-maple-700 italic">“{notes}”</p>}
                  <p className="mt-1 text-xs font-medium tabular-nums text-muted">
                    {formatCAD(item.price_cents * quantity)}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1 rounded-lg border border-stone-200 bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() => onDecrement(item.id)}
                    className="flex h-6 w-6 items-center justify-center rounded text-ink hover:bg-stone-100"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="min-w-[20px] text-center text-xs font-bold tabular-nums">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => onIncrement(item)}
                    className="flex h-6 w-6 items-center justify-center rounded text-ink hover:bg-stone-100"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Customer Details */}
      <form onSubmit={onSubmitOrder} className="mt-4 space-y-3 border-t border-stone-100 pt-4">
        <label className="block text-xs font-semibold uppercase tracking-wider text-muted">
          4. Your Details
        </label>

        <input
          type="text"
          required
          maxLength={80}
          value={customerName}
          onChange={(e) => onCustomerNameChange(e.target.value)}
          placeholder="Your full name *"
          className="w-full rounded-xl border border-stone-200 bg-cream/50 px-3 py-2 text-sm text-ink placeholder:text-stone-400 focus:border-maple-500 focus:bg-white focus:outline-none"
        />

        <input
          type="tel"
          required
          maxLength={30}
          value={customerPhone}
          onChange={(e) => onCustomerPhoneChange(e.target.value)}
          placeholder="Canadian phone, e.g. (416) 555-0199 *"
          className="w-full rounded-xl border border-stone-200 bg-cream/50 px-3 py-2 text-sm text-ink placeholder:text-stone-400 focus:border-maple-500 focus:bg-white focus:outline-none"
        />

        <textarea
          rows={2}
          maxLength={300}
          value={specialInstructions}
          onChange={(e) => onSpecialInstructionsChange(e.target.value)}
          placeholder="Allergies or kitchen instructions (optional)"
          className="w-full resize-none rounded-xl border border-stone-200 bg-cream/50 px-3 py-2 text-sm text-ink placeholder:text-stone-400 focus:border-maple-500 focus:bg-white focus:outline-none"
        />

        {/* CAD Summary */}
        <div className="space-y-1.5 rounded-xl bg-cream p-3.5 text-sm">
          <div className="flex justify-between text-muted">
            <span>Subtotal</span>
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
          disabled={cartItems.length === 0 || submitting || !isAccepting}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-maple-500 px-4 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-maple-600 disabled:cursor-not-allowed disabled:bg-stone-300"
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
