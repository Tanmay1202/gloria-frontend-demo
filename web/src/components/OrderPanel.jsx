import React, { useState } from 'react';
import {
  ShoppingBag,
  UtensilsCrossed,
  Package,
  Truck,
  Banknote,
  CreditCard,
  Trash2,
  Plus,
  Minus,
  AlertCircle,
  Loader2,
  ArrowRight,
  Clock,
  Tag,
  Gift,
  CheckCircle2,
  Sparkles,
  MapPin,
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
  deliveryAddress,
  onDeliveryAddressChange,
  deliveryInstructions,
  onDeliveryInstructionsChange,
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
  promoCode,
  onApplyPromoCode,
  offerStatus,
  onIncrementLine,
  onDecrementLine,
  onClearCart,
  onSubmitOrder,
  submitting,
  errorMessage,
}) {
  const [promoDraft, setPromoDraft] = useState(promoCode || '');

  const subtotalCents = cartLines.reduce((sum, line) => {
    const addonsSum = (line.addons || []).reduce((a, o) => a + o.price_cents, 0);
    return sum + (line.item.price_cents + addonsSum) * line.quantity;
  }, 0);

  const bestOffer = offerStatus?.best_offer || null;
  const discountCents = bestOffer
    ? Math.max(0, Math.min(subtotalCents, Number(bestOffer.discount_cents || 0)))
    : 0;
  const discountedSubtotal = Math.max(0, subtotalCents - discountCents);

  const deliveryEnabled = settings?.delivery_enabled !== false;
  const deliveryMinCents = settings?.delivery_min_order_cents ?? 2000;
  const freeDeliveryAbove = settings?.free_delivery_above_cents ?? null;
  const baseDeliveryFee = settings?.delivery_fee_cents ?? 499;

  const isDelivery = orderType === 'delivery';
  const freeDeliveryUnlocked =
    isDelivery && freeDeliveryAbove != null && subtotalCents >= freeDeliveryAbove;
  const deliveryFeeCents = isDelivery ? (freeDeliveryUnlocked ? 0 : baseDeliveryFee) : 0;
  const belowDeliveryMin = isDelivery && subtotalCents > 0 && subtotalCents < deliveryMinCents;

  const taxRateBps = settings?.tax_rate_bps ?? 500;
  const taxLabel = settings?.tax_label ?? 'GST (5%)';
  const taxableCents = discountedSubtotal + deliveryFeeCents;
  const taxCents = calculateTaxCents(taxableCents, taxRateBps);
  const totalCents = taxableCents + taxCents;

  const isAccepting = settings?.is_accepting_orders !== false;
  const payTargetLabel = isDelivery
    ? 'on Delivery'
    : orderType === 'dine_in'
      ? 'at Counter'
      : 'at Pickup Counter';

  const loyaltyOffer = (offerStatus?.offers || []).find(
    (o) => o.rule_type === 'loyalty_milestone'
  );

  return (
    <div className="rounded-2xl border border-line bg-white p-5 text-bark-900 shadow-2xl">
      <div className="flex items-center justify-between border-b border-line pb-3.5">
        <div className="flex items-center gap-2.5">
          <ShoppingBag className="h-5 w-5 text-brand-600" />
          <h2 className="font-display text-xl font-bold text-bark-900">Your Order</h2>
        </div>
        {cartLines.length > 0 && (
          <button
            type="button"
            onClick={onClearCart}
            className="inline-flex items-center gap-1 text-xs font-medium text-bark-500 hover:text-crimson"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
        )}
      </div>

      {!isAccepting && (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-brand-500/40 bg-brand-50 p-3 text-xs text-brand-600">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Online Ordering Temporarily Paused</p>
            <p className="mt-0.5 text-bark-500">
              Please call {settings?.phone || '+1 604-758-2255'} or check back shortly.
            </p>
          </div>
        </div>
      )}

      {/* 1. Order Type: Pickup | Dine-In | Delivery */}
      <div className="mt-4 space-y-2">
        <label className="block text-[11px] font-bold uppercase tracking-wider text-bark-500">
          1. Order Type
        </label>
        <div className={`grid gap-2 ${deliveryEnabled ? 'grid-cols-3' : 'grid-cols-2'}`}>
          <button
            type="button"
            onClick={() => onOrderTypeChange('takeaway')}
            className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-xs font-bold transition sm:text-sm ${
              orderType === 'takeaway'
                ? 'border-brand-500 bg-brand-50 text-brand-600'
                : 'border-line bg-cream-50 text-bark-500 hover:border-honey-500 hover:text-bark-900'
            }`}
          >
            <Package className="h-4 w-4 shrink-0" />
            Pickup
          </button>

          <button
            type="button"
            onClick={() => onOrderTypeChange('dine_in')}
            className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-xs font-bold transition sm:text-sm ${
              orderType === 'dine_in'
                ? 'border-brand-500 bg-brand-50 text-brand-600'
                : 'border-line bg-cream-50 text-bark-500 hover:border-honey-500 hover:text-bark-900'
            }`}
          >
            <UtensilsCrossed className="h-4 w-4 shrink-0" />
            Dine-In
          </button>

          {deliveryEnabled && (
            <button
              type="button"
              onClick={() => onOrderTypeChange('delivery')}
              className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-xs font-bold transition sm:text-sm ${
                orderType === 'delivery'
                  ? 'border-brand-500 bg-brand-50 text-brand-600'
                  : 'border-line bg-cream-50 text-bark-500 hover:border-honey-500 hover:text-bark-900'
              }`}
            >
              <Truck className="h-4 w-4 shrink-0" />
              Delivery
            </button>
          )}
        </div>

        {orderType === 'dine_in' && (
          <div className="grid grid-cols-2 gap-2 pt-1">
            <input
              type="text"
              maxLength={20}
              value={tableNumber}
              onChange={(e) => onTableNumberChange(e.target.value)}
              placeholder="Table # (optional)"
              className="w-full rounded-xl border border-line bg-cream-50 px-3 py-2 text-sm text-bark-900 placeholder:text-bark-500/80 focus:border-brand-500 focus:outline-none"
            />
            <input
              type="number"
              min={1}
              max={40}
              value={partySize}
              onChange={(e) => onPartySizeChange(e.target.value)}
              placeholder="Guests (optional)"
              className="w-full rounded-xl border border-line bg-cream-50 px-3 py-2 text-sm text-bark-900 placeholder:text-bark-500/80 focus:border-brand-500 focus:outline-none"
            />
          </div>
        )}

        {isDelivery && (
          <div className="space-y-2 rounded-xl border border-line bg-cream-50 p-3 text-xs">
            <div className="flex items-center justify-between text-brand-600">
              <span className="inline-flex items-center gap-1 font-bold">
                <MapPin className="h-3.5 w-3.5" />
                Delivery Details (Abbotsford Area)
              </span>
              <span className="font-semibold">
                {deliveryMinCents > 0 ? `Min ${formatCAD(deliveryMinCents)}` : 'No Min'}
              </span>
            </div>

            {freeDeliveryAbove != null && (
              <p className="text-[11px] text-bark-500">
                {freeDeliveryUnlocked
                  ? 'Free delivery unlocked!'
                  : `Add ${formatCAD(Math.max(0, freeDeliveryAbove - subtotalCents))} more for FREE delivery (normally ${formatCAD(baseDeliveryFee)})`}
              </p>
            )}

            {belowDeliveryMin && (
              <p className="rounded-lg border border-brand-500/40 bg-brand-50 px-2.5 py-1.5 font-semibold text-brand-600">
                Add {formatCAD(deliveryMinCents - subtotalCents)} more to meet delivery minimum (
                {formatCAD(deliveryMinCents)}).
              </p>
            )}
          </div>
        )}
      </div>

      {/* 2. Fulfillment Time */}
      <div className="mt-4 space-y-1.5">
        <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-bark-500">
          <Clock className="h-3.5 w-3.5 text-brand-600" />
          2. {isDelivery ? 'Delivery Time' : orderType === 'dine_in' ? 'Seating Time' : 'Pickup Time'}
        </label>
        <select
          value={fulfillmentLabel}
          onChange={(e) => onFulfillmentChange(e.target.value)}
          className="w-full rounded-xl border border-line bg-cream-50 px-3 py-2 text-sm font-medium text-bark-900 focus:border-brand-500 focus:outline-none"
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
        <label className="block text-[11px] font-bold uppercase tracking-wider text-bark-500">
          3. Payment {payTargetLabel}
        </label>
        <div className="grid grid-cols-1 gap-2">
          <button
            type="button"
            onClick={() => onPaymentMethodChange('cash_on_counter')}
            className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${
              paymentMethod === 'cash_on_counter'
                ? 'border-brand-500 bg-brand-50 text-bark-900'
                : 'border-line bg-cream-50 text-bark-500 hover:border-honey-500'
            }`}
          >
            <Banknote
              className={`h-4 w-4 shrink-0 ${
                paymentMethod === 'cash_on_counter' ? 'text-brand-600' : 'text-bark-500'
              }`}
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-bark-900">Cash {payTargetLabel}</p>
              <p className="text-[11px] text-bark-500">
                {isDelivery
                  ? 'Pay CAD cash directly to the driver at your door'
                  : 'Pay in CAD cash upon pickup / dining'}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onPaymentMethodChange('card_on_counter')}
            className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${
              paymentMethod === 'card_on_counter'
                ? 'border-brand-500 bg-brand-50 text-bark-900'
                : 'border-line bg-cream-50 text-bark-500 hover:border-honey-500'
            }`}
          >
            <CreditCard
              className={`h-4 w-4 shrink-0 ${
                paymentMethod === 'card_on_counter' ? 'text-brand-600' : 'text-bark-500'
              }`}
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-bark-900">Card {payTargetLabel}</p>
              <p className="text-[11px] text-bark-500">
                {isDelivery
                  ? 'Driver brings portable Interac / Visa / Mastercard tap terminal'
                  : 'Interac Debit, Visa or Mastercard tap'}
              </p>
            </div>
          </button>
        </div>
      </div>

      {/* 4. Cart Lines */}
      <div className="mt-5 border-t border-line pt-4">
        <span className="text-[11px] font-bold uppercase tracking-wider text-bark-500">
          4. Items ({cartLines.reduce((s, e) => s + e.quantity, 0)})
        </span>

        {cartLines.length === 0 ? (
          <div className="mt-3 rounded-xl border border-line bg-cream-50 px-4 py-6 text-center text-sm text-bark-500">
            Select dishes from the menu to build your order.
          </div>
        ) : (
          <ul className="mt-3 max-h-60 space-y-2.5 overflow-y-auto pr-1">
            {cartLines.map((line) => {
              const unitAddons = (line.addons || []).reduce((a, o) => a + o.price_cents, 0);
              const lineTotal = (line.item.price_cents + unitAddons) * line.quantity;
              return (
                <li
                  key={line.key}
                  className="flex items-start justify-between gap-2 rounded-xl border border-line bg-cream-50 p-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold leading-snug text-bark-900">{line.item.name}</p>
                    {(line.addons || []).map((a, idx) => (
                      <p key={idx} className="mt-0.5 text-[11px] text-bark-500">
                        {a.group_name}: {a.name}
                        {a.price_cents > 0 ? ` (+${formatCAD(a.price_cents)})` : ''}
                      </p>
                    ))}
                    {line.notes && (
                      <p className="mt-0.5 text-xs italic text-brand-600">“{line.notes}”</p>
                    )}
                    <p className="mt-1 text-xs font-bold tabular-nums text-brand-600">
                      {formatCAD(lineTotal)}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1 rounded-lg border border-line bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => onDecrementLine(line.key)}
                      className="flex h-6 w-6 items-center justify-center rounded text-bark-900 hover:bg-honey-50"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="min-w-[20px] text-center text-xs font-bold tabular-nums text-bark-900">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => onIncrementLine(line.key)}
                      className="flex h-6 w-6 items-center justify-center rounded text-bark-900 hover:bg-honey-50"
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

      {/* 5. Contact, Delivery Address & Offers */}
      <form onSubmit={onSubmitOrder} className="mt-4 space-y-2.5 border-t border-line pt-4">
        <label className="block text-[11px] font-bold uppercase tracking-wider text-bark-500">
          5. Your Contact Info {isDelivery ? '& Delivery Address' : '& Rewards'}
        </label>

        <input
          type="text"
          required
          maxLength={80}
          value={customerName}
          onChange={(e) => onCustomerNameChange(e.target.value)}
          placeholder="Full name *"
          className="w-full rounded-xl border border-line bg-cream-50 px-3 py-2 text-sm text-bark-900 placeholder:text-bark-500/80 focus:border-brand-500 focus:outline-none"
        />

        <input
          type="tel"
          required
          maxLength={30}
          value={customerPhone}
          onChange={(e) => onCustomerPhoneChange(e.target.value)}
          placeholder="Phone number (tracks loyalty stamps) *"
          className="w-full rounded-xl border border-line bg-cream-50 px-3 py-2 text-sm text-bark-900 placeholder:text-bark-500/80 focus:border-brand-500 focus:outline-none"
        />

        <input
          type="email"
          maxLength={120}
          value={customerEmail}
          onChange={(e) => onCustomerEmailChange(e.target.value)}
          placeholder="Email for receipt & exclusive deals"
          className="w-full rounded-xl border border-line bg-cream-50 px-3 py-2 text-sm text-bark-900 placeholder:text-bark-500/80 focus:border-brand-500 focus:outline-none"
        />

        {isDelivery && (
          <div className="space-y-2 pt-0.5">
            <input
              type="text"
              required
              minLength={6}
              maxLength={240}
              value={deliveryAddress}
              onChange={(e) => onDeliveryAddressChange(e.target.value)}
              placeholder="Street Address, Unit/Apt & City (Abbotsford) *"
              className="w-full rounded-xl border border-brand-500/45 bg-cream-50 px-3 py-2 text-sm text-bark-900 placeholder:text-bark-500/80 focus:border-brand-500 focus:outline-none"
            />
            <input
              type="text"
              maxLength={240}
              value={deliveryInstructions}
              onChange={(e) => onDeliveryInstructionsChange(e.target.value)}
              placeholder="Driver notes (buzzer code, leave at door, gate...)"
              className="w-full rounded-xl border border-line bg-cream-50 px-3 py-2 text-xs text-bark-900 placeholder:text-bark-500/80 focus:border-brand-500 focus:outline-none"
            />
          </div>
        )}

        {/* Promo Code Apply Row */}
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Tag className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-brand-600" />
            <input
              type="text"
              maxLength={30}
              value={promoDraft}
              onChange={(e) => setPromoDraft(e.target.value.toUpperCase())}
              placeholder="Promo code (optional)"
              className="w-full rounded-xl border border-line bg-cream-50 py-2 pl-8 pr-2.5 text-xs font-mono uppercase text-bark-900 placeholder:font-sans placeholder:normal-case placeholder:text-bark-500/80 focus:border-brand-500 focus:outline-none"
            />
          </div>
          {promoCode ? (
            <button
              type="button"
              onClick={() => {
                setPromoDraft('');
                onApplyPromoCode?.('');
              }}
              className="rounded-xl border border-line bg-cream-50 px-3 py-2 text-xs font-semibold text-bark-500 hover:text-bark-900"
            >
              Clear
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onApplyPromoCode?.(promoDraft.trim())}
              disabled={!promoDraft.trim()}
              className="rounded-xl border border-brand-500/40 bg-cream-50 px-3 py-2 text-xs font-bold text-brand-600 hover:bg-brand-500 hover:text-white disabled:opacity-40"
            >
              Apply
            </button>
          )}
        </div>

        {offerStatus?.code_error && (
          <p className="text-xs font-medium text-red-700">{offerStatus.code_error}</p>
        )}

        {bestOffer && (
          <div className="flex items-start gap-2 rounded-xl border border-pine-500/40 bg-pine-50 p-2.5 text-xs text-bark-900">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-pine-600" />
            <div>
              <p className="font-bold text-pine-600">{bestOffer.title}</p>
              <p className="text-bark-500">
                {bestOffer.reward_type === 'free_item'
                  ? `Free reward included: ${bestOffer.reward_item_name || 'Complimentary item'}!`
                  : `Saving ${formatCAD(discountCents)} on this order`}
              </p>
            </div>
          </div>
        )}

        {loyaltyOffer && !loyaltyOffer.eligible && (
          <div className="rounded-xl border border-brand-500/30 bg-cream-50 p-2.5 text-xs">
            <div className="flex items-center justify-between gap-2 font-semibold text-brand-600">
              <span className="inline-flex items-center gap-1.5">
                <Gift className="h-3.5 w-3.5" />
                {loyaltyOffer.title}
              </span>
              <span className="tabular-nums">
                {(loyaltyOffer.qualifying_orders || 0) %
                  Math.max(1, loyaltyOffer.required_prior_orders || 10)}
                /{loyaltyOffer.required_prior_orders || 10}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-bark-500">{loyaltyOffer.reason}</p>
          </div>
        )}

        <textarea
          rows={2}
          maxLength={300}
          value={specialInstructions}
          onChange={(e) => onSpecialInstructionsChange(e.target.value)}
          placeholder="Allergies or kitchen notes (optional)"
          className="w-full resize-none rounded-xl border border-line bg-cream-50 px-3 py-2 text-sm text-bark-900 placeholder:text-bark-500/80 focus:border-brand-500 focus:outline-none"
        />

        <div className="space-y-1.5 rounded-xl border border-line bg-cream-50 p-3.5 text-sm">
          <div className="flex justify-between text-bark-500">
            <span>Sub-Total</span>
            <span className="tabular-nums">{formatCAD(subtotalCents)}</span>
          </div>
          {discountCents > 0 && (
            <div className="flex justify-between font-semibold text-pine-600">
              <span className="inline-flex items-center gap-1">
                <Sparkles className="h-3.5 w-3.5" />
                {bestOffer?.title || 'Offer Discount'}
              </span>
              <span className="tabular-nums">-{formatCAD(discountCents)}</span>
            </div>
          )}
          {isDelivery && (
            <div className="flex justify-between text-bark-500">
              <span>Delivery Fee</span>
              <span className={`tabular-nums ${freeDeliveryUnlocked ? 'font-bold text-pine-600' : ''}`}>
                {freeDeliveryUnlocked ? 'FREE' : formatCAD(deliveryFeeCents)}
              </span>
            </div>
          )}
          <div className="flex justify-between text-bark-500">
            <span>{taxLabel}</span>
            <span className="tabular-nums">{formatCAD(taxCents)}</span>
          </div>
          <div className="flex justify-between border-t border-line pt-2 text-base font-bold text-bark-900">
            <span>Total (CAD)</span>
            <span className="tabular-nums text-brand-600">{formatCAD(totalCents)}</span>
          </div>
        </div>

        {errorMessage && (
          <div className="flex items-start gap-2 rounded-xl border border-crimson/40 bg-crimson/10 p-3 text-xs text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={cartLines.length === 0 || submitting || !isAccepting || belowDeliveryMin}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-500 px-4 py-3.5 text-sm font-bold text-white shadow-lg transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-line disabled:text-bark-500/60"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Sending to Kitchen...
            </>
          ) : (
            <>
              Place {isDelivery ? 'Delivery ' : ''}Order · {formatCAD(totalCents)} CAD
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </form>
    </div>
  );
}
