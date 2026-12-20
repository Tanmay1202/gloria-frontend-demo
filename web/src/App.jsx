import React, { useEffect, useMemo, useState } from 'react';
import {
  MapPin,
  Phone,
  Clock,
  ShoppingBag,
  Receipt,
  Sparkles,
  X,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from './lib/supabase';
import { calculateTaxCents, formatCAD } from './lib/format';
import MenuSection from './components/MenuSection';
import OrderPanel from './components/OrderPanel';
import OrderTrackerModal from './components/OrderTrackerModal';

const SAVED_ORDER_KEY = 'maple_hearth_last_order';

export default function App() {
  const [settings, setSettings] = useState(null);
  const [menuItems, setMenuItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const [activeCategory, setActiveCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [dietaryFilter, setDietaryFilter] = useState(null);

  // Cart state: { [menuItemId]: { item, quantity, notes } }
  const [cartMap, setCartMap] = useState({});
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  // Checkout state
  const [orderType, setOrderType] = useState('takeaway');
  const [tableNumber, setTableNumber] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('card_on_counter');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Active tracked order
  const [trackedOrder, setTrackedOrder] = useState(null);
  const [trackingCredentials, setTrackingCredentials] = useState(() => {
    try {
      const raw = localStorage.getItem(SAVED_ORDER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [trackerOpen, setTrackerOpen] = useState(false);
  const [refreshingOrder, setRefreshingOrder] = useState(false);

  // Load settings & menu + subscribe to live restaurant_settings changes
  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    let mounted = true;

    async function loadInitial() {
      const [settingsRes, menuRes] = await Promise.all([
        supabase.from('restaurant_settings').select('*').eq('id', 1).single(),
        supabase
          .from('menu_items')
          .select('*')
          .eq('is_available', true)
          .order('sort_order', { ascending: true }),
      ]);

      if (!mounted) return;
      if (!settingsRes.error && settingsRes.data) setSettings(settingsRes.data);
      if (!menuRes.error && menuRes.data) setMenuItems(menuRes.data);
      setLoading(false);
    }

    loadInitial();

    const channel = supabase
      .channel('public-restaurant-settings')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'restaurant_settings', filter: 'id=eq.1' },
        (payload) => {
          if (payload.new) setSettings(payload.new);
        }
      )
      .subscribe();

    return () => {
      mounted = false;
      supabase.removeChannel(channel);
    };
  }, []);

  // Poll live status of tracked order while modal is open or active order isn't terminal
  const fetchTrackedOrder = async (creds) => {
    if (!supabase || !creds?.order_code || !creds?.tracking_token) return;
    setRefreshingOrder(true);
    const { data, error } = await supabase.rpc('get_order_status', {
      p_order_code: creds.order_code,
      p_tracking_token: creds.tracking_token,
    });
    setRefreshingOrder(false);
    if (!error && data) {
      setTrackedOrder(data);
    }
  };

  useEffect(() => {
    if (!trackingCredentials) return;
    fetchTrackedOrder(trackingCredentials);
  }, [trackingCredentials]);

  useEffect(() => {
    if (!trackerOpen || !trackingCredentials) return;
    const isTerminal =
      trackedOrder?.status === 'completed' || trackedOrder?.status === 'cancelled';
    if (isTerminal) return;

    const timer = setInterval(() => {
      fetchTrackedOrder(trackingCredentials);
    }, 3500);
    return () => clearInterval(timer);
  }, [trackerOpen, trackingCredentials, trackedOrder?.status]);

  const categories = useMemo(() => {
    const seen = [];
    for (const item of menuItems) {
      if (!seen.includes(item.category)) seen.push(item.category);
    }
    return seen;
  }, [menuItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (dietaryFilter && !(item.dietary_tags || []).includes(dietaryFilter)) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [menuItems, searchQuery, dietaryFilter]);

  const cartItems = useMemo(() => Object.values(cartMap), [cartMap]);
  const totalCount = cartItems.reduce((sum, e) => sum + e.quantity, 0);
  const subtotalCents = cartItems.reduce(
    (sum, e) => sum + e.item.price_cents * e.quantity,
    0
  );
  const totalWithTaxCents =
    subtotalCents + calculateTaxCents(subtotalCents, settings?.tax_rate_bps ?? 1300);

  const handleAddItem = (item) => {
    setCartMap((prev) => {
      const existing = prev[item.id];
      return {
        ...prev,
        [item.id]: {
          item,
          quantity: (existing?.quantity || 0) + 1,
          notes: existing?.notes || '',
        },
      };
    });
  };

  const handleDecrementItem = (itemId) => {
    setCartMap((prev) => {
      const existing = prev[itemId];
      if (!existing) return prev;
      if (existing.quantity <= 1) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      return {
        ...prev,
        [itemId]: { ...existing, quantity: existing.quantity - 1 },
      };
    });
  };

  const handleUpdateItemNote = (itemId, notes) => {
    setCartMap((prev) => {
      const existing = prev[itemId];
      if (!existing) return prev;
      return {
        ...prev,
        [itemId]: { ...existing, notes },
      };
    });
  };

  const handleSubmitOrder = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    if (!supabase || cartItems.length === 0) return;

    setSubmitting(true);
    try {
      const payloadItems = cartItems.map(({ item, quantity, notes }) => ({
        menu_item_id: item.id,
        quantity,
        notes: notes?.trim() || null,
      }));

      const { data, error } = await supabase.rpc('place_order', {
        p_order_type: orderType,
        p_payment_method: paymentMethod,
        p_customer_name: customerName,
        p_customer_phone: customerPhone,
        p_table_number: orderType === 'dine_in' ? tableNumber : null,
        p_special_instructions: specialInstructions,
        p_items: payloadItems,
      });

      if (error) {
        setErrorMessage(error.message || 'Could not place order. Please try again.');
        setSubmitting(false);
        return;
      }

      const creds = {
        order_code: data.order_code,
        tracking_token: data.tracking_token,
      };
      localStorage.setItem(SAVED_ORDER_KEY, JSON.stringify(creds));
      setTrackingCredentials(creds);
      setTrackedOrder(data);
      setTrackerOpen(true);
      setMobileCartOpen(false);
      setCartMap({});
      setSpecialInstructions('');
    } catch (err) {
      setErrorMessage(err?.message || 'Unexpected error placing order.');
    } finally {
      setSubmitting(false);
    }
  };

  const isAccepting = settings?.is_accepting_orders !== false;

  return (
    <div className="min-h-screen pb-24 lg:pb-12">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-maple-500 text-white shadow-sm">
              <span className="font-display text-lg font-bold">M</span>
            </div>
            <div>
              <h1 className="font-display text-lg font-bold leading-none text-ink sm:text-xl">
                {settings?.name || 'Maple & Hearth Bistro'}
              </h1>
              <p className="mt-0.5 text-xs text-muted">
                Direct Ordering · Zero Commission · Canada (CAD)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div
              className={`hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold sm:inline-flex ${
                isAccepting
                  ? 'bg-pine-50 text-pine-700'
                  : 'bg-amber-50 text-amber-800'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  isAccepting ? 'bg-pine-600 animate-pulse' : 'bg-amber-500'
                }`}
              />
              {isAccepting
                ? `Open · ~${settings?.estimated_prep_minutes || 20} min`
                : 'Orders Paused'}
            </div>

            {trackedOrder && (
              <button
                type="button"
                onClick={() => {
                  fetchTrackedOrder(trackingCredentials);
                  setTrackerOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-cream px-3 py-2 text-xs font-semibold text-ink hover:border-maple-500/50 hover:bg-maple-50"
              >
                <Receipt className="h-3.5 w-3.5 text-maple-600" />
                Track {trackedOrder.order_code}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Compact Bistro Hero */}
      <section className="border-b border-stone-200/70 bg-gradient-to-br from-white via-cream to-maple-50/40">
        <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-9">
          <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-maple-100/70 px-3 py-1 text-xs font-semibold text-maple-700">
                <Sparkles className="h-3.5 w-3.5" />
                Order Direct — Cash or Card at the Counter
              </div>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
                {settings?.tagline || 'Fresh Canadian Kitchen — Dine-In & Counter Pickup'}
              </h2>
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-muted sm:text-sm">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-maple-600" />
                  {settings?.address || '214 King St W, Toronto, ON M5H 1K4'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="h-4 w-4 text-maple-600" />
                  {settings?.phone || '+1 (416) 555-0194'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-maple-600" />
                  {settings?.hours_label || 'Daily 11:00 AM - 10:00 PM EST'}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2 rounded-2xl border border-stone-200/80 bg-white px-4 py-3 text-xs shadow-sm">
              <div className="text-right">
                <p className="font-semibold text-ink">Prices in CAD ($)</p>
                <p className="text-muted">Ontario {settings?.tax_label || 'HST (13%)'} applied at checkout</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content: Menu + Sticky Order Panel */}
      <main className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        {!isSupabaseConfigured ? (
          <div className="mx-auto max-w-xl rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-950">
            <h3 className="font-display text-lg font-bold">Supabase Environment Variables Missing</h3>
            <p className="mt-2 leading-relaxed">
              Add <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">VITE_SUPABASE_URL</code> and{' '}
              <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">VITE_SUPABASE_ANON_KEY</code> in{' '}
              <strong>Vercel Project Settings &rarr; Environment Variables</strong>, then trigger a redeploy.
            </p>
          </div>
        ) : loading ? (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-8">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-28 animate-pulse rounded-2xl bg-white/80" />
              ))}
            </div>
            <div className="h-96 animate-pulse rounded-2xl bg-white/80 lg:col-span-4" />
          </div>
        ) : (
          <div className="grid items-start gap-8 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <MenuSection
                items={filteredItems}
                categories={categories}
                activeCategory={activeCategory}
                onSelectCategory={setActiveCategory}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                dietaryFilter={dietaryFilter}
                onDietaryChange={setDietaryFilter}
                cartMap={cartMap}
                onAddItem={handleAddItem}
                onDecrementItem={handleDecrementItem}
                onUpdateItemNote={handleUpdateItemNote}
              />
            </div>

            <aside className="hidden lg:sticky lg:top-[84px] lg:col-span-4 lg:block">
              <OrderPanel
                settings={settings}
                cartItems={cartItems}
                orderType={orderType}
                onOrderTypeChange={setOrderType}
                tableNumber={tableNumber}
                onTableNumberChange={setTableNumber}
                paymentMethod={paymentMethod}
                onPaymentMethodChange={setPaymentMethod}
                customerName={customerName}
                onCustomerNameChange={setCustomerName}
                customerPhone={customerPhone}
                onCustomerPhoneChange={setCustomerPhone}
                specialInstructions={specialInstructions}
                onSpecialInstructionsChange={setSpecialInstructions}
                onIncrement={handleAddItem}
                onDecrement={handleDecrementItem}
                onClearCart={() => setCartMap({})}
                onSubmitOrder={handleSubmitOrder}
                submitting={submitting}
                errorMessage={errorMessage}
              />
            </aside>
          </div>
        )}
      </main>

      {/* Mobile Floating Cart Button */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white/95 p-3 backdrop-blur-md lg:hidden">
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          className="flex w-full items-center justify-between rounded-2xl bg-maple-500 px-5 py-3.5 text-sm font-bold text-white shadow-lg"
        >
          <span className="inline-flex items-center gap-2">
            <ShoppingBag className="h-4 w-4" />
            View Order ({totalCount})
          </span>
          <span className="tabular-nums">{formatCAD(totalWithTaxCents)} CAD</span>
        </button>
      </div>

      {/* Mobile Cart Drawer */}
      {mobileCartOpen && (
        <div className="fixed inset-0 z-40 flex items-end bg-ink/50 backdrop-blur-sm lg:hidden">
          <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl bg-cream p-4">
            <div className="mb-3 flex items-center justify-between px-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                Checkout
              </span>
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                className="rounded-full bg-white p-1.5 text-ink shadow-sm"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <OrderPanel
              settings={settings}
              cartItems={cartItems}
              orderType={orderType}
              onOrderTypeChange={setOrderType}
              tableNumber={tableNumber}
              onTableNumberChange={setTableNumber}
              paymentMethod={paymentMethod}
              onPaymentMethodChange={setPaymentMethod}
              customerName={customerName}
              onCustomerNameChange={setCustomerName}
              customerPhone={customerPhone}
              onCustomerPhoneChange={setCustomerPhone}
              specialInstructions={specialInstructions}
              onSpecialInstructionsChange={setSpecialInstructions}
              onIncrement={handleAddItem}
              onDecrement={handleDecrementItem}
              onClearCart={() => setCartMap({})}
              onSubmitOrder={handleSubmitOrder}
              submitting={submitting}
              errorMessage={errorMessage}
            />
          </div>
        </div>
      )}

      {/* Live Order Tracker Modal */}
      {trackerOpen && (
        <OrderTrackerModal
          order={trackedOrder}
          timezone={settings?.timezone || 'America/Toronto'}
          onClose={() => setTrackerOpen(false)}
          onRefresh={() => fetchTrackedOrder(trackingCredentials)}
          refreshing={refreshingOrder}
        />
      )}
    </div>
  );
}
