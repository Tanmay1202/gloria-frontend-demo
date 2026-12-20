import React, { useEffect, useMemo, useState } from 'react';
import {
  MapPin,
  Phone,
  Clock,
  ShoppingBag,
  Receipt,
  Sparkles,
  X,
  LayoutDashboard,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  buildTodayPickupSlots,
  calculateTaxCents,
  formatCAD,
} from '../lib/format';
import MenuSection from '../components/MenuSection';
import OrderPanel from '../components/OrderPanel';
import OrderTrackerModal from '../components/OrderTrackerModal';
import ItemCustomizeModal from '../components/ItemCustomizeModal';

const SAVED_ORDER_KEY = 'schnitzelz_last_order';

function buildCartLineKey(itemId, addonOptionIds, notes) {
  const sortedIds = [...(addonOptionIds || [])].sort().join(',');
  return `${itemId}::${sortedIds}::${(notes || '').trim()}`;
}

export default function CustomerOrderPage({ onNavigateAdmin }) {
  const [settings, setSettings] = useState(null);
  const [menuItems, setMenuItems] = useState([]);
  const [addonGroups, setAddonGroups] = useState([]);
  const [addonOptions, setAddonOptions] = useState([]);
  const [loading, setLoading] = useState(true);

  const [activeCategory, setActiveCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [dietaryFilter, setDietaryFilter] = useState(null);

  // Cart lines array
  const [cartLines, setCartLines] = useState([]);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [customizingItem, setCustomizingItem] = useState(null);

  // Checkout state
  const [orderType, setOrderType] = useState('takeaway');
  const [tableNumber, setTableNumber] = useState('');
  const [partySize, setPartySize] = useState('');
  const [fulfillmentLabel, setFulfillmentLabel] = useState('ASAP (~20 min)');
  const [paymentMethod, setPaymentMethod] = useState('card_on_counter');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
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

  const loadStorefrontData = async () => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    const [settingsRes, menuRes, groupsRes, optionsRes] = await Promise.all([
      supabase.from('restaurant_settings').select('*').eq('id', 1).single(),
      supabase
        .from('menu_items')
        .select('*')
        .eq('is_available', true)
        .order('sort_order', { ascending: true }),
      supabase.from('addon_groups').select('*').order('sort_order', { ascending: true }),
      supabase.from('addon_options').select('*').order('sort_order', { ascending: true }),
    ]);
    if (!settingsRes.error && settingsRes.data) setSettings(settingsRes.data);
    if (!menuRes.error && menuRes.data) setMenuItems(menuRes.data);
    if (!groupsRes.error && groupsRes.data) setAddonGroups(groupsRes.data);
    if (!optionsRes.error && optionsRes.data) setAddonOptions(optionsRes.data);
    setLoading(false);
  };

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    loadStorefrontData();

    const channel = supabase
      .channel('public-storefront-live')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'restaurant_settings', filter: 'id=eq.1' },
        (payload) => {
          if (payload.new) setSettings(payload.new);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'menu_items' },
        () => {
          loadStorefrontData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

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
    if (trackingCredentials) fetchTrackedOrder(trackingCredentials);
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

  const addonGroupsById = useMemo(() => {
    const map = {};
    for (const g of addonGroups) map[g.id] = g;
    return map;
  }, [addonGroups]);

  const addonOptionsByGroup = useMemo(() => {
    const map = {};
    for (const opt of addonOptions) {
      if (!map[opt.group_id]) map[opt.group_id] = [];
      map[opt.group_id].push(opt);
    }
    return map;
  }, [addonOptions]);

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

  const cartQuantityByItemId = useMemo(() => {
    const map = {};
    for (const line of cartLines) {
      map[line.item.id] = (map[line.item.id] || 0) + line.quantity;
    }
    return map;
  }, [cartLines]);

  const totalCount = cartLines.reduce((sum, l) => sum + l.quantity, 0);
  const subtotalCents = cartLines.reduce((sum, l) => {
    const addonsSum = (l.addons || []).reduce((a, o) => a + o.price_cents, 0);
    return sum + (l.item.price_cents + addonsSum) * l.quantity;
  }, 0);
  const totalWithTaxCents =
    subtotalCents + calculateTaxCents(subtotalCents, settings?.tax_rate_bps ?? 500);

  const fulfillmentSlots = useMemo(
    () => buildTodayPickupSlots(settings?.timezone || 'America/Vancouver'),
    [settings?.timezone]
  );

  const addConfiguredLine = ({ item, quantity = 1, notes = '', addons = [] }) => {
    const addonIds = addons.map((a) => a.id);
    const key = buildCartLineKey(item.id, addonIds, notes);
    setCartLines((prev) => {
      const idx = prev.findIndex((l) => l.key === key);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + quantity };
        return next;
      }
      return [...prev, { key, item, quantity, notes, addons }];
    });
  };

  const handleItemClick = (item) => {
    const activeGroups = (item.addon_group_ids || [])
      .map((gid) => addonGroupsById[gid])
      .filter((g) => g && g.is_available !== false);

    if (activeGroups.length > 0) {
      setCustomizingItem(item);
    } else {
      addConfiguredLine({ item, quantity: 1, notes: '', addons: [] });
    }
  };

  const handleIncrementLine = (lineKey) => {
    setCartLines((prev) =>
      prev.map((l) => (l.key === lineKey ? { ...l, quantity: l.quantity + 1 } : l))
    );
  };

  const handleDecrementLine = (lineKey) => {
    setCartLines((prev) =>
      prev
        .map((l) => (l.key === lineKey ? { ...l, quantity: l.quantity - 1 } : l))
        .filter((l) => l.quantity > 0)
    );
  };

  const handleSubmitOrder = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    if (!supabase || cartLines.length === 0) return;

    setSubmitting(true);
    try {
      const payloadItems = cartLines.map((line) => ({
        menu_item_id: line.item.id,
        quantity: line.quantity,
        notes: line.notes || null,
        addon_option_ids: (line.addons || []).map((a) => a.id),
      }));

      const parsedParty =
        orderType === 'dine_in' && partySize ? Number.parseInt(partySize, 10) : null;

      const { data, error } = await supabase.rpc('place_order', {
        p_order_type: orderType,
        p_payment_method: paymentMethod,
        p_customer_name: customerName,
        p_customer_phone: customerPhone,
        p_table_number: orderType === 'dine_in' ? tableNumber : null,
        p_special_instructions: specialInstructions,
        p_items: payloadItems,
        p_customer_email: customerEmail || null,
        p_fulfillment_label: fulfillmentLabel,
        p_party_size: Number.isFinite(parsedParty) ? parsedParty : null,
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
      setCartLines([]);
      setSpecialInstructions('');
    } catch (err) {
      setErrorMessage(err?.message || 'Unexpected error placing order.');
    } finally {
      setSubmitting(false);
    }
  };

  const isAccepting = settings?.is_accepting_orders !== false;
  const customizingGroups = useMemo(() => {
    if (!customizingItem) return [];
    return (customizingItem.addon_group_ids || [])
      .map((gid) => addonGroupsById[gid])
      .filter((g) => g && g.is_available !== false);
  }, [customizingItem, addonGroupsById]);

  return (
    <div className="min-h-screen pb-24 lg:pb-12">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gloria-500 text-white shadow-sm">
              <span className="font-display text-lg font-bold">
                {(settings?.name || 'S').slice(0, 1)}
              </span>
            </div>
            <div>
              <h1 className="font-display text-lg font-bold leading-none text-ink sm:text-xl">
                {settings?.name || 'Schnitzelz'}
              </h1>
              <p className="mt-0.5 text-xs text-muted">
                Direct Ordering · Zero Commission · Canada (CAD)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div
              className={`hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold sm:inline-flex ${
                isAccepting ? 'bg-pine-50 text-pine-700' : 'bg-amber-50 text-amber-800'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  isAccepting ? 'bg-pine-500 animate-pulse' : 'bg-amber-500'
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
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-cream px-3 py-2 text-xs font-semibold text-ink hover:border-gloria-500/50 hover:bg-gloria-50"
              >
                <Receipt className="h-3.5 w-3.5 text-gloria-600" />
                Track #{trackedOrder.order_code}
              </button>
            )}

            <button
              type="button"
              onClick={onNavigateAdmin}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-ink transition hover:border-gloria-500 hover:text-gloria-600"
            >
              <LayoutDashboard className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Owner Portal</span>
            </button>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="border-b border-stone-200/70 bg-gradient-to-br from-white via-cream to-gloria-50/50">
        <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-9">
          <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-gloria-100/80 px-3 py-1 text-xs font-semibold text-gloria-700">
                <Sparkles className="h-3.5 w-3.5" />
                Order Direct — Cash or Card at Pickup Counter
              </div>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
                {settings?.tagline || 'Authentic Schnitzels, Burgers & Platters — Abbotsford, BC'}
              </h2>
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-muted sm:text-sm">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-gloria-500" />
                  {settings?.address || '4-33324 South Fraser Way, Abbotsford, BC V2S 2B4'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="h-4 w-4 text-gloria-500" />
                  {settings?.phone || '+1 604 758 2255'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-gloria-500" />
                  {settings?.hours_label || 'Daily 9:00 AM - 9:00 PM PST'}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2 rounded-2xl border border-stone-200/80 bg-white px-4 py-3 text-xs shadow-sm">
              <div className="text-right">
                <p className="font-semibold text-ink">Prices in CAD ($)</p>
                <p className="text-muted">
                  {settings?.tax_label || 'GST (5%)'} applied at checkout
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        {!isSupabaseConfigured ? (
          <div className="mx-auto max-w-xl rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-950">
            <h3 className="font-display text-lg font-bold">Supabase Environment Variables Missing</h3>
            <p className="mt-2 leading-relaxed">
              Add <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">VITE_SUPABASE_URL</code> and{' '}
              <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">VITE_SUPABASE_ANON_KEY</code> in{' '}
              <strong>Vercel Project Settings &rarr; Environment Variables</strong>, then redeploy.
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
                cartQuantityByItemId={cartQuantityByItemId}
                addonGroupsById={addonGroupsById}
                onItemClick={handleItemClick}
              />
            </div>

            <aside className="hidden lg:sticky lg:top-[84px] lg:col-span-4 lg:block">
              <OrderPanel
                settings={settings}
                cartLines={cartLines}
                orderType={orderType}
                onOrderTypeChange={setOrderType}
                tableNumber={tableNumber}
                onTableNumberChange={setTableNumber}
                partySize={partySize}
                onPartySizeChange={setPartySize}
                fulfillmentSlots={fulfillmentSlots}
                fulfillmentLabel={fulfillmentLabel}
                onFulfillmentChange={setFulfillmentLabel}
                paymentMethod={paymentMethod}
                onPaymentMethodChange={setPaymentMethod}
                customerName={customerName}
                onCustomerNameChange={setCustomerName}
                customerPhone={customerPhone}
                onCustomerPhoneChange={setCustomerPhone}
                customerEmail={customerEmail}
                onCustomerEmailChange={setCustomerEmail}
                specialInstructions={specialInstructions}
                onSpecialInstructionsChange={setSpecialInstructions}
                onIncrementLine={handleIncrementLine}
                onDecrementLine={handleDecrementLine}
                onClearCart={() => setCartLines([])}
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
          className="flex w-full items-center justify-between rounded-2xl bg-gloria-500 px-5 py-3.5 text-sm font-bold text-white shadow-lg"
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
              cartLines={cartLines}
              orderType={orderType}
              onOrderTypeChange={setOrderType}
              tableNumber={tableNumber}
              onTableNumberChange={setTableNumber}
              partySize={partySize}
              onPartySizeChange={setPartySize}
              fulfillmentSlots={fulfillmentSlots}
              fulfillmentLabel={fulfillmentLabel}
              onFulfillmentChange={setFulfillmentLabel}
              paymentMethod={paymentMethod}
              onPaymentMethodChange={setPaymentMethod}
              customerName={customerName}
              onCustomerNameChange={setCustomerName}
              customerPhone={customerPhone}
              onCustomerPhoneChange={setCustomerPhone}
              customerEmail={customerEmail}
              onCustomerEmailChange={setCustomerEmail}
              specialInstructions={specialInstructions}
              onSpecialInstructionsChange={setSpecialInstructions}
              onIncrementLine={handleIncrementLine}
              onDecrementLine={handleDecrementLine}
              onClearCart={() => setCartLines([])}
              onSubmitOrder={handleSubmitOrder}
              submitting={submitting}
              errorMessage={errorMessage}
            />
          </div>
        </div>
      )}

      {customizingItem && (
        <ItemCustomizeModal
          item={customizingItem}
          addonGroups={customizingGroups}
          addonOptionsByGroup={addonOptionsByGroup}
          onClose={() => setCustomizingItem(null)}
          onConfirm={(configured) => {
            addConfiguredLine(configured);
            setCustomizingItem(null);
          }}
        />
      )}

      {trackerOpen && (
        <OrderTrackerModal
          order={trackedOrder}
          timezone={settings?.timezone || 'America/Vancouver'}
          onClose={() => setTrackerOpen(false)}
          onRefresh={() => fetchTrackedOrder(trackingCredentials)}
          refreshing={refreshingOrder}
        />
      )}
    </div>
  );
}
