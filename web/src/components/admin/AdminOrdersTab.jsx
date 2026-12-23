import React, { useEffect, useMemo, useState } from 'react';
import {
  ShoppingBag,
  UtensilsCrossed,
  Truck,
  MapPin,
  Check,
  CheckCheck,
  Phone,
  Mail,
  Star,
  Printer,
  Clock,
  X,
  ChevronDown,
  ChevronUp,
  Users,
} from 'lucide-react';
import {
  formatCAD,
  formatGloriaDateTime,
  formatGloriaOrderPill,
  formatGloriaPaymentPill,
  formatPlainAmount,
} from '../../lib/format';
import { printOrderReceipt } from '../../lib/printReceipt';

function formatCountdownMMSS(createdAtIso, totalMinutes = 4) {
  if (!createdAtIso) return '03:59';
  const elapsedSec = Math.floor((Date.now() - new Date(createdAtIso).getTime()) / 1000);
  const remaining = Math.max(0, totalMinutes * 60 - elapsedSec);
  const m = String(Math.floor(remaining / 60)).padStart(2, '0');
  const s = String(remaining % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export default function AdminOrdersTab({
  orders,
  settings,
  onAcceptOrder,
  onDeclineOrder,
  onMarkReady,
  onCompleteOrder,
  onMarkPrinted,
  autoRedirectToAll,
  onToggleAutoRedirect,
  actionBusyId,
}) {
  const [subTab, setSubTab] = useState('all'); // 'all' | 'in_progress' | 'ready'
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [prepMins, setPrepMins] = useState(settings?.estimated_prep_minutes || 20);
  const [declineModalOrder, setDeclineModalOrder] = useState(null);
  const [declineReason, setDeclineReason] = useState('Kitchen too busy right now');
  const [orderInfoOpen, setOrderInfoOpen] = useState(true);
  const [customerInfoOpen, setCustomerInfoOpen] = useState(true);
  const [, setTick] = useState(0);

  // Live 1s countdown ticker for GloriaFood-style 03:49 timer
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const filteredOrders = useMemo(() => {
    if (subTab === 'in_progress') {
      return orders.filter((o) => o.status === 'pending' || o.status === 'preparing');
    }
    if (subTab === 'ready') {
      return orders.filter((o) => o.status === 'ready');
    }
    return orders;
  }, [orders, subTab]);

  // Auto-select newest pending order or keep valid selection
  const selectedOrder = useMemo(() => {
    if (selectedOrderId) {
      const found = orders.find((o) => o.id === selectedOrderId);
      if (found) return found;
    }
    return filteredOrders[0] || orders[0] || null;
  }, [orders, filteredOrders, selectedOrderId]);

  const tz = settings?.timezone || 'America/Vancouver';
  const pendingCount = orders.filter((o) => o.status === 'pending').length;
  const inProgressCount = orders.filter(
    (o) => o.status === 'pending' || o.status === 'preparing'
  ).length;
  const readyCount = orders.filter((o) => o.status === 'ready').length;

  const handleAccept = async (order) => {
    await onAcceptOrder(order.id, prepMins);
    if (autoRedirectToAll) {
      setSubTab('all');
    }
  };

  const handlePrint = async (order) => {
    printOrderReceipt(order, settings);
    if (!order.is_printed) {
      await onMarkPrinted(order.id);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-ink">Orders Queue</span>
          {pendingCount > 0 && (
            <span className="inline-flex items-center rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-700 animate-pulse">
              {pendingCount} Incoming
            </span>
          )}
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-muted">
          <input
            type="checkbox"
            checked={autoRedirectToAll}
            onChange={(e) => onToggleAutoRedirect(e.target.checked)}
            className="h-4 w-4 rounded border-stone-300 text-gloria-500 focus:ring-gloria-500"
          />
          Auto-redirect to &ldquo;All&rdquo; after Accept
        </label>
      </div>

      {/* GloriaFood-familiar Split View: Left Compact Order List | Right Order Detail */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Compact Order List */}
        <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm lg:col-span-5">
          {/* 3 Tabs matching GloriaFood screenshots: All | In progress | Ready */}
          <div className="grid grid-cols-3 border-b border-stone-200 bg-white">
            {[
              { id: 'all', label: 'All', count: orders.length },
              { id: 'in_progress', label: 'In progress', count: inProgressCount },
              { id: 'ready', label: 'Ready', count: readyCount },
            ].map((t) => {
              const active = subTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubTab(t.id)}
                  className={`relative py-3.5 text-center text-sm font-semibold transition ${
                    active ? 'text-gloria-600' : 'text-stone-500 hover:text-ink'
                  }`}
                >
                  {t.label}
                  {t.count > 0 && (
                    <span className="ml-1.5 text-xs font-bold opacity-75">({t.count})</span>
                  )}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-[3px] bg-gloria-500" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="bg-stone-50/70 px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-600">
            Today &amp; Recent
          </div>

          {filteredOrders.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted">
              No orders in this view yet.
            </div>
          ) : (
            <ul className="max-h-[620px] divide-y divide-stone-100 overflow-y-auto">
              {filteredOrders.map((order) => {
                const isSelected = selectedOrder?.id === order.id;
                const isPending = order.status === 'pending';
                const isDineIn = order.order_type === 'dine_in';

                return (
                  <li key={order.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedOrderId(order.id)}
                      className={`flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition ${
                        isSelected
                          ? 'bg-gloria-50/70'
                          : isPending
                            ? 'bg-red-50/40 hover:bg-red-50/70'
                            : 'hover:bg-stone-50'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex flex-col items-center">
                          <div
                            className={`flex h-11 w-11 items-center justify-center rounded-full ${
                              isPending
                                ? 'bg-gloria-100 text-gloria-700'
                                : 'bg-stone-100 text-stone-700'
                            }`}
                          >
                            {isDineIn ? (
                              <UtensilsCrossed className="h-5 w-5" />
                            ) : order.order_type === 'delivery' ? (
                              <Truck className="h-5 w-5" />
                            ) : (
                              <ShoppingBag className="h-5 w-5" />
                            )}
                          </div>
                          {isPending && (
                            <span className="-mt-1.5 rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink shadow-sm ring-1 ring-stone-200">
                              {formatCountdownMMSS(order.created_at, 4)}
                            </span>
                          )}
                        </div>

                        <div>
                          <p className="text-[15px] font-semibold text-ink">
                            {order.customer_name}
                          </p>
                          <div className="mt-0.5 flex items-center gap-1 text-xs font-medium">
                            {order.status === 'pending' && (
                              <span className="font-bold text-gloria-600">
                                ! Incoming — Needs Accept
                              </span>
                            )}
                            {order.status === 'preparing' && (
                              <span className="inline-flex items-center gap-1 text-pine-500 font-semibold">
                                {order.is_printed ? (
                                  <CheckCheck className="h-3.5 w-3.5" />
                                ) : (
                                  <Check className="h-3.5 w-3.5" />
                                )}
                                {order.is_printed ? 'Accepted & printed' : 'Accepted'}
                              </span>
                            )}
                            {order.status === 'ready' && (
                              <span className="inline-flex items-center gap-1 text-pine-600 font-semibold">
                                <CheckCheck className="h-3.5 w-3.5" />
                                Ready at counter
                              </span>
                            )}
                            {order.status === 'completed' && (
                              <span className="inline-flex items-center gap-1 text-stone-500">
                                <CheckCheck className="h-3.5 w-3.5 text-pine-500" />
                                Completed · {order.payment_status === 'paid' ? 'Paid' : 'Unpaid'}
                              </span>
                            )}
                            {order.status === 'cancelled' && (
                              <span className="text-red-600">Declined</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="text-right">
                        <p className="text-[15px] font-semibold tabular-nums text-stone-600">
                          {formatCAD(order.total_cents)}
                        </p>
                        {order.party_size ? (
                          <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-stone-600">
                            {order.party_size}
                            <Users className="h-3 w-3" />
                          </p>
                        ) : (
                          <p className="text-[11px] font-mono font-medium text-stone-600">
                            #{order.order_code}
                          </p>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Right: Exact GloriaFood Order Detail View */}
        <div className="lg:col-span-7">
          {!selectedOrder ? (
            <div className="flex h-full min-h-[400px] items-center justify-center rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-muted">
              Select an order on the left to inspect items and manage fulfillment.
            </div>
          ) : (
            <div className="flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
              {/* Order Header */}
              <div className="border-b border-stone-100 px-6 py-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-2xl font-bold tabular-nums text-ink">
                    {formatCAD(selectedOrder.total_cents)}
                  </h3>
                  <button
                    type="button"
                    onClick={() => handlePrint(selectedOrder)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-semibold text-stone-600 hover:bg-stone-50 hover:text-ink"
                  >
                    <Printer className="h-4 w-4" />
                    Print Receipt
                  </button>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-stone-800 px-3 py-0.5 text-[11px] font-bold tracking-wide text-white">
                    {formatGloriaOrderPill(selectedOrder.order_type, selectedOrder.table_number)}
                  </span>
                  <span className="rounded-full border border-stone-300 px-3 py-0.5 text-[11px] font-semibold tracking-wide text-stone-700">
                    {formatGloriaPaymentPill(
                      selectedOrder.payment_method,
                      selectedOrder.order_type
                    )}
                  </span>
                  {selectedOrder.payment_status === 'paid' && (
                    <span className="rounded-full bg-pine-50 px-3 py-0.5 text-[11px] font-bold text-pine-700">
                      PAID
                    </span>
                  )}
                </div>
              </div>

              {/* Status Banner (like GloriaFood light green Accepted & printed strip) */}
              {selectedOrder.status !== 'pending' && (
                <div
                  className={`flex items-center justify-center gap-1.5 py-2 text-xs font-semibold ${
                    selectedOrder.status === 'cancelled'
                      ? 'bg-red-50 text-red-700'
                      : 'bg-pine-50 text-pine-500'
                  }`}
                >
                  {selectedOrder.status === 'preparing' && (
                    <>
                      {selectedOrder.is_printed ? (
                        <CheckCheck className="h-4 w-4" />
                      ) : (
                        <Check className="h-4 w-4" />
                      )}
                      {selectedOrder.is_printed ? 'Accepted & printed' : 'Accepted'}
                    </>
                  )}
                  {selectedOrder.status === 'ready' && (
                    <>
                      <CheckCheck className="h-4 w-4" />
                      {selectedOrder.order_type === 'delivery'
                        ? 'Ready / Out for delivery'
                        : 'Ready for counter pickup / table'}
                    </>
                  )}
                  {selectedOrder.status === 'completed' && (
                    <>
                      <CheckCheck className="h-4 w-4" />
                      Completed &amp; paid
                    </>
                  )}
                  {selectedOrder.status === 'cancelled' && (
                    <>
                      <X className="h-4 w-4" />
                      Declined{selectedOrder.cancel_reason ? `: ${selectedOrder.cancel_reason}` : ''}
                    </>
                  )}
                </div>
              )}

              {/* Order Metadata */}
              <div className="border-b border-stone-100 px-6 py-3.5">
                <button
                  type="button"
                  onClick={() => setOrderInfoOpen((v) => !v)}
                  className="flex w-full items-center justify-between text-xs font-semibold text-stone-600"
                >
                  <span>ORDER DETAILS</span>
                  {orderInfoOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </button>
                {orderInfoOpen && (
                  <dl className="mt-2 grid grid-cols-[110px_1fr] gap-y-1.5 text-sm">
                    <dt className="text-stone-500">ID</dt>
                    <dd className="font-mono font-medium text-ink">{selectedOrder.order_code}</dd>

                    <dt className="text-stone-500">Placed on:</dt>
                    <dd className="text-ink">
                      {formatGloriaDateTime(selectedOrder.created_at, tz)}
                    </dd>

                    {selectedOrder.accepted_at && (
                      <>
                        <dt className="text-stone-500">Accepted on:</dt>
                        <dd className="text-ink">
                          {formatGloriaDateTime(selectedOrder.accepted_at, tz)}
                        </dd>
                      </>
                    )}

                    <dt className="text-stone-500">Fulfillment:</dt>
                    <dd className="font-medium text-ink">
                      {selectedOrder.fulfillment_label || 'ASAP'}
                      {selectedOrder.estimated_minutes
                        ? ` · Est. ${selectedOrder.estimated_minutes} min`
                        : ''}
                    </dd>

                    {selectedOrder.order_type === 'delivery' && selectedOrder.delivery_address && (
                      <>
                        <dt className="text-stone-500">Delivery To:</dt>
                        <dd className="font-semibold text-ink">
                          <span className="inline-flex items-start gap-1">
                            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gloria-600" />
                            <span>
                              {selectedOrder.delivery_address}
                              {selectedOrder.delivery_instructions
                                ? ` (${selectedOrder.delivery_instructions})`
                                : ''}
                            </span>
                          </span>
                        </dd>
                      </>
                    )}
                  </dl>
                )}
              </div>

              {/* Customer Info + 1st Order Highlight */}
              <div className="border-b border-stone-100 px-6 py-3.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="text-base font-semibold text-ink">
                      {selectedOrder.customer_name}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600">
                      <Star className="h-3.5 w-3.5 fill-blue-500 text-blue-500" />
                      {selectedOrder.customer_order_number <= 1
                        ? '1st order'
                        : `Order #${selectedOrder.customer_order_number}`}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCustomerInfoOpen((v) => !v)}
                    className="text-stone-600"
                  >
                    {customerInfoOpen ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>
                </div>

                {customerInfoOpen && (
                  <div className="mt-2 space-y-1.5 text-sm">
                    <a
                      href={`tel:${selectedOrder.customer_phone}`}
                      className="flex items-center gap-2 text-ink hover:text-gloria-600"
                    >
                      <Phone className="h-3.5 w-3.5 text-stone-500" />
                      {selectedOrder.customer_phone}
                    </a>
                    {selectedOrder.customer_email && (
                      <div className="flex items-center gap-2 text-ink">
                        <Mail className="h-3.5 w-3.5 text-stone-500" />
                        {selectedOrder.customer_email}
                      </div>
                    )}
                    {selectedOrder.customer_order_number <= 1 && (
                      <p className="pt-1 text-xs text-blue-600">
                        First time order! You may want to confirm with this client by calling.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Order Items */}
              <div className="px-6 py-4">
                <h4 className="text-sm font-bold text-ink">Order items</h4>
                <div className="mt-3 space-y-3">
                  {(selectedOrder.items_json || []).map((line, idx) => (
                    <div key={idx} className="text-sm">
                      <div className="flex justify-between gap-4 font-medium text-ink">
                        <span>
                          <span className="mr-2 font-bold">{line.quantity} x</span>
                          {line.name}
                        </span>
                        <span className="tabular-nums">
                          {formatPlainAmount(line.unit_price_cents * line.quantity)}
                        </span>
                      </div>

                      {(line.addons || []).map((addon, aIdx) => (
                        <div
                          key={aIdx}
                          className="mt-0.5 flex justify-between gap-4 pl-7 text-xs text-stone-600"
                        >
                          <span>
                            {addon.group_name}: {addon.option_name}
                          </span>
                          {addon.price_cents > 0 && (
                            <span className="tabular-nums">
                              +{formatPlainAmount(addon.price_cents * line.quantity)}
                            </span>
                          )}
                        </div>
                      ))}

                      {line.notes && (
                        <p className="mt-0.5 pl-7 text-xs italic text-gloria-700">
                          Note: {line.notes}
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                {selectedOrder.special_instructions && (
                  <div className="mt-3 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                    <strong>Special Instructions:</strong> {selectedOrder.special_instructions}
                  </div>
                )}

                <div className="mt-5 space-y-1.5 border-t border-stone-100 pt-3.5 text-sm">
                  <div className="flex justify-between text-stone-600">
                    <span>Sub-Total:</span>
                    <span className="tabular-nums">{formatCAD(selectedOrder.subtotal_cents)}</span>
                  </div>
                  {Number(selectedOrder.discount_cents || 0) > 0 && (
                    <div className="flex justify-between font-semibold text-pine-600">
                      <span>{selectedOrder.applied_offer_title || 'Offer Discount'}:</span>
                      <span className="tabular-nums">-{formatCAD(selectedOrder.discount_cents)}</span>
                    </div>
                  )}
                  {selectedOrder.applied_offer_title && Number(selectedOrder.discount_cents || 0) === 0 && (
                    <div className="flex justify-between font-semibold text-pine-600">
                      <span>Reward Applied:</span>
                      <span>{selectedOrder.applied_offer_title}</span>
                    </div>
                  )}
                  {selectedOrder.order_type === 'delivery' && (
                    <div className="flex justify-between text-stone-600">
                      <span>Delivery Fee:</span>
                      <span className="tabular-nums">
                        {Number(selectedOrder.delivery_fee_cents || 0) > 0
                          ? formatCAD(selectedOrder.delivery_fee_cents)
                          : 'FREE'}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-stone-600">
                    <span>{selectedOrder.tax_label || 'GST (5%)'}:</span>
                    <span className="tabular-nums">{formatCAD(selectedOrder.tax_cents)}</span>
                  </div>
                  <div className="flex justify-between pt-1 text-base font-bold text-ink">
                    <span>Total</span>
                    <span className="tabular-nums">{formatCAD(selectedOrder.total_cents)}</span>
                  </div>
                </div>
              </div>

              {/* Sticky Bottom Action Bar matching GloriaFood screenshots */}
              <div className="border-t border-stone-200 bg-stone-50/70 px-6 py-3.5">
                {selectedOrder.status === 'pending' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-stone-500">
                        <Clock className="h-3.5 w-3.5" />
                        Prep ETA:
                      </span>
                      {[15, 20, 30, 45].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setPrepMins(m)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                            prepMins === m
                              ? 'bg-ink text-white'
                              : 'bg-white text-stone-600 ring-1 ring-stone-200 hover:bg-stone-100'
                          }`}
                        >
                          {m} min
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        disabled={actionBusyId === selectedOrder.id}
                        onClick={() => setDeclineModalOrder(selectedOrder)}
                        className="flex h-12 w-14 shrink-0 items-center justify-center rounded-xl bg-red-500 text-white shadow-sm transition hover:bg-red-600 disabled:opacity-60"
                        title="Decline Order"
                      >
                        <X className="h-5 w-5 stroke-[2.5]" />
                      </button>

                      <button
                        type="button"
                        disabled={actionBusyId === selectedOrder.id}
                        onClick={() => handleAccept(selectedOrder)}
                        className="flex h-12 flex-1 items-center justify-center rounded-xl bg-[#57C15D] px-6 text-sm font-bold tracking-wide text-white shadow-sm transition hover:bg-[#49B14F] disabled:opacity-60"
                      >
                        ACCEPT ({formatCountdownMMSS(selectedOrder.created_at, 4)})
                      </button>
                    </div>
                  </div>
                )}

                {selectedOrder.status === 'preparing' && (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setDeclineModalOrder(selectedOrder)}
                      className="rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                    >
                      Cancel Order
                    </button>

                    <button
                      type="button"
                      disabled={actionBusyId === selectedOrder.id}
                      onClick={() => onMarkReady(selectedOrder.id)}
                      className="flex-1 rounded-xl bg-gloria-500 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-gloria-600 disabled:opacity-60"
                    >
                      Mark Ready for Counter
                    </button>
                  </div>
                )}

                {selectedOrder.status === 'ready' && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-stone-500">
                      Customer pays {selectedOrder.payment_method === 'cash_on_counter' ? 'Cash' : 'Card'} at counter
                    </span>
                    <button
                      type="button"
                      disabled={actionBusyId === selectedOrder.id}
                      onClick={() => onCompleteOrder(selectedOrder.id)}
                      className="rounded-xl bg-ink px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-stone-800 disabled:opacity-60"
                    >
                      Complete &amp; Mark Paid
                    </button>
                  </div>
                )}

                {(selectedOrder.status === 'completed' ||
                  selectedOrder.status === 'cancelled') && (
                  <div className="flex items-center justify-between text-xs text-stone-500">
                    <span>
                      Status: <strong className="uppercase">{selectedOrder.status}</strong>
                    </span>
                    <span>
                      Payment:{' '}
                      <strong>
                        {selectedOrder.payment_status === 'paid' ? 'Paid' : 'Unpaid Counter'}
                      </strong>
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Decline Modal */}
      {declineModalOrder && (
        <div className="!mt-0 fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-ink">
              Decline Order #{declineModalOrder.order_code}?
            </h3>
            <p className="mt-1 text-xs text-muted">
              Select a reason shown to the customer on their live tracker:
            </p>
            <div className="mt-3 space-y-2">
              {['Kitchen too busy right now', 'Item sold out', 'Closing shortly'].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setDeclineReason(r)}
                  className={`block w-full rounded-xl border px-3 py-2 text-left text-xs font-medium ${
                    declineReason === r
                      ? 'border-gloria-500 bg-gloria-50 text-gloria-700'
                      : 'border-stone-200 text-ink hover:bg-stone-50'
                  }`}
                >
                  {r}
                </button>
              ))}
              <input
                type="text"
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value)}
                className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm text-ink focus:border-gloria-500 focus:outline-none"
                placeholder="Custom reason..."
              />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeclineModalOrder(null)}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-muted hover:bg-stone-100"
              >
                Keep Order
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = declineModalOrder.id;
                  setDeclineModalOrder(null);
                  await onDeclineOrder(id, declineReason || 'Unable to fulfill');
                }}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
              >
                Confirm Decline
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
