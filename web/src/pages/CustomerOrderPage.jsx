import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MapPin,
  Phone,
  Clock,
  ShoppingBag,
  X,
  ArrowDown,
  UtensilsCrossed,
  Gift,
  Sparkles,
  Tag,
  CheckCircle2,
  Info,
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

  const [cartLines, setCartLines] = useState([]);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [customizingItem, setCustomizingItem] = useState(null);

  const [orderType, setOrderType] = useState('takeaway');
  const [tableNumber, setTableNumber] = useState('');
  const [partySize, setPartySize] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [fulfillmentLabel, setFulfillmentLabel] = useState('ASAP (~20 min)');
  const [paymentMethod, setPaymentMethod] = useState('card_on_counter');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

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
  const trackerOpenRef = useRef(false);
  const [refreshingOrder, setRefreshingOrder] = useState(false);

  const [storefrontOffers, setStorefrontOffers] = useState([]);
  const [promoCode, setPromoCode] = useState('');
  const [offerStatus, setOfferStatus] = useState(null);

  const [loyaltyModalOpen, setLoyaltyModalOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('join') === 'vip';
  });
  const [loyaltyForm, setLoyaltyForm] = useState({
    name: '',
    phone: '',
    email: '',
    birthday: '',
  });
  const [loyaltyBusy, setLoyaltyBusy] = useState(false);
  const [loyaltyError, setLoyaltyError] = useState('');
  const [loyaltySuccess, setLoyaltySuccess] = useState(false);

  const loadStorefrontData = async () => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    const [settingsRes, menuRes, groupsRes, optionsRes, offersRes] = await Promise.all([
      supabase.from('restaurant_settings').select('*').eq('id', 1).single(),
      supabase
        .from('menu_items')
        .select('*')
        .eq('is_available', true)
        .order('sort_order', { ascending: true }),
      supabase.from('addon_groups').select('*').order('sort_order', { ascending: true }),
      supabase.from('addon_options').select('*').order('sort_order', { ascending: true }),
      supabase
        .from('offers')
        .select('*')
        .eq('is_active', true)
        .eq('show_on_storefront', true)
        .order('priority', { ascending: true }),
    ]);
    if (!settingsRes.error && settingsRes.data) setSettings(settingsRes.data);
    if (!menuRes.error && menuRes.data) setMenuItems(menuRes.data);
    if (!groupsRes.error && groupsRes.data) setAddonGroups(groupsRes.data);
    if (!optionsRes.error && optionsRes.data) setAddonOptions(optionsRes.data);
    if (!offersRes.error && offersRes.data) setStorefrontOffers(offersRes.data);
    setLoading(false);
  };

  useEffect(() => {
    if (orderType === 'delivery' && settings?.delivery_enabled === false) {
      setOrderType('takeaway');
    }
  }, [orderType, settings?.delivery_enabled]);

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

  const clearSavedOrder = useCallback(() => {
    try {
      localStorage.removeItem(SAVED_ORDER_KEY);
    } catch {
      // Ignore localStorage access errors
    }
    setTrackedOrder(null);
    setTrackingCredentials(null);
  }, []);

  const handleCloseTracker = useCallback(() => {
    trackerOpenRef.current = false;
    setTrackerOpen(false);
    if (trackedOrder?.status === 'completed' || trackedOrder?.status === 'cancelled') {
      clearSavedOrder();
    }
  }, [trackedOrder?.status, clearSavedOrder]);

  useEffect(() => {
    trackerOpenRef.current = trackerOpen;
    if (!trackerOpen && (trackedOrder?.status === 'completed' || trackedOrder?.status === 'cancelled')) {
      clearSavedOrder();
    }
  }, [trackerOpen, trackedOrder?.status, clearSavedOrder]);

  const fetchTrackedOrder = useCallback(async (creds) => {
    if (!supabase || !creds?.order_code || !creds?.tracking_token) return;
    setRefreshingOrder(true);
    const { data, error } = await supabase.rpc('get_order_status', {
      p_order_code: creds.order_code,
      p_tracking_token: creds.tracking_token,
    });
    setRefreshingOrder(false);
    if (error) return;

    if (!data) {
      trackerOpenRef.current = false;
      setTrackerOpen(false);
      clearSavedOrder();
      return;
    }

    const isTerminal = data.status === 'completed' || data.status === 'cancelled';
    if (isTerminal) {
      try {
        localStorage.removeItem(SAVED_ORDER_KEY);
      } catch {
        // Ignore localStorage access errors
      }
      if (!trackerOpenRef.current) {
        clearSavedOrder();
        return;
      }
    }

    setTrackedOrder(data);
  }, [clearSavedOrder]);

  useEffect(() => {
    if (trackingCredentials) fetchTrackedOrder(trackingCredentials);
  }, [trackingCredentials, fetchTrackedOrder]);

  useEffect(() => {
    if (!trackingCredentials) return;
    const isTerminal =
      trackedOrder?.status === 'completed' || trackedOrder?.status === 'cancelled';
    if (isTerminal) return;

    // Poll faster while modal is open, and keep polling in background so completed orders clear from header automatically
    const timer = setInterval(
      () => fetchTrackedOrder(trackingCredentials),
      trackerOpen ? 3500 : 5000
    );
    return () => clearInterval(timer);
  }, [trackerOpen, trackingCredentials, trackedOrder?.status, fetchTrackedOrder]);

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

  const featuredItems = useMemo(() => {
    const normalize = (s) => String(s || '').replace(/\*+$/, '').trim().toLowerCase();
    const names = [
      "Jack's (Fully Loaded)",
      "Hunter's Schnitzel",
      'Schnitzel Cordon Bleu',
      'Schnitzel Champignon',
    ];
    const picked = names
      .map((n) => menuItems.find((m) => normalize(m.name) === normalize(n)))
      .filter(Boolean);
    return picked.length >= 3 ? picked : menuItems.slice(0, 4);
  }, [menuItems]);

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
  const bestOfferDiscountCents = offerStatus?.best_offer
    ? Math.max(0, Math.min(subtotalCents, Number(offerStatus.best_offer.discount_cents || 0)))
    : 0;
  const deliveryFeeCents =
    orderType === 'delivery'
      ? settings?.free_delivery_above_cents != null &&
        subtotalCents >= settings.free_delivery_above_cents
        ? 0
        : settings?.delivery_fee_cents ?? 499
      : 0;
  const netSubtotalCents = Math.max(0, subtotalCents - bestOfferDiscountCents);
  const netTaxableCents = netSubtotalCents + deliveryFeeCents;
  const totalWithTaxCents =
    netTaxableCents + calculateTaxCents(netTaxableCents, settings?.tax_rate_bps ?? 500);

  useEffect(() => {
    if (!supabase) return undefined;
    const timer = setTimeout(async () => {
      const { data, error } = await supabase.rpc('check_customer_offers', {
        p_phone: customerPhone || null,
        p_email: customerEmail || null,
        p_subtotal_cents: subtotalCents,
        p_order_type: orderType,
        p_promo_code: promoCode || null,
      });
      if (!error && data) setOfferStatus(data);
    }, 300);
    return () => clearTimeout(timer);
  }, [customerPhone, customerEmail, subtotalCents, orderType, promoCode, trackedOrder?.status]);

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
        p_promo_code: promoCode || null,
        p_offer_id: offerStatus?.best_offer?.id || null,
        p_delivery_address: orderType === 'delivery' ? deliveryAddress : null,
        p_delivery_instructions: orderType === 'delivery' ? deliveryInstructions : null,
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
      trackerOpenRef.current = true;
      setTrackingCredentials(creds);
      setTrackedOrder(data);
      setTrackerOpen(true);
      setMobileCartOpen(false);
      setCartLines([]);
      setPromoCode('');
      setSpecialInstructions('');
    } catch (err) {
      setErrorMessage(err?.message || 'Unexpected error placing order.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinLoyalty = async (e) => {
    e.preventDefault();
    if (!supabase) return;
    setLoyaltyBusy(true);
    setLoyaltyError('');
    const { error } = await supabase.rpc('join_loyalty_club', {
      p_name: loyaltyForm.name,
      p_phone: loyaltyForm.phone,
      p_email: loyaltyForm.email,
      p_birthday: loyaltyForm.birthday || null,
    });
    setLoyaltyBusy(false);
    if (error) {
      setLoyaltyError(error.message || 'Please check your details and try again.');
      return;
    }
    setCustomerName((prev) => prev || loyaltyForm.name);
    setCustomerPhone((prev) => prev || loyaltyForm.phone);
    setCustomerEmail((prev) => prev || loyaltyForm.email);
    setLoyaltySuccess(true);
  };

  const isAccepting = settings?.is_accepting_orders !== false;
  const displayPhone = settings?.phone || '+1 604 758 2255';
  const telHref = `tel:${displayPhone.replace(/[^+\d]/g, '')}`;

  const customizingGroups = useMemo(() => {
    if (!customizingItem) return [];
    return (customizingItem.addon_group_ids || [])
      .map((gid) => addonGroupsById[gid])
      .filter((g) => g && g.is_available !== false);
  }, [customizingItem, addonGroupsById]);

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-cocoa-950 text-cream pb-24 lg:pb-0">
      {/* ALWAYS-VISIBLE STICKY HEADER WITH PHONE NUMBER AT ALL TIMES */}
      <header className="sticky top-0 z-40 border-b border-cocoa-700 bg-cocoa-950/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:h-16 sm:gap-3 sm:px-6">
          <a href="#top" className="flex min-w-0 shrink-0 items-center gap-2.5">
            <img
              src="/images/schnitzelz/favicon.png"
              alt="Schnitzelz"
              className="h-7 w-auto shrink-0 rounded-md object-contain sm:h-9"
            />
            <span className="hidden text-xs font-medium tracking-wide text-almond sm:inline">
              Abbotsford, BC
            </span>
          </a>

          <nav className="hidden items-center gap-6 text-xs font-semibold uppercase tracking-wider text-almond md:flex">
            <a href="#featured" className="whitespace-nowrap transition hover:text-amberbavaria-400">
              Featured
            </a>
            <a href="#menu" className="whitespace-nowrap transition hover:text-amberbavaria-400">
              Explore Menu
            </a>
            <a href="#story" className="whitespace-nowrap transition hover:text-amberbavaria-400">
              Our Story
            </a>
            <a href="#hours" className="whitespace-nowrap transition hover:text-amberbavaria-400">
              Hours &amp; Location
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            {trackedOrder &&
              trackedOrder.status !== 'completed' &&
              trackedOrder.status !== 'cancelled' && (() => {
                const statusBadge = {
                  pending: {
                    label: 'Order Sent',
                    dot: 'bg-amberbavaria-400 animate-pulse',
                    style: 'border-cocoa-700 bg-cocoa-900 hover:border-amberbavaria-500',
                  },
                  preparing: {
                    label: 'Preparing',
                    dot: 'bg-amberbavaria-400 animate-pulse',
                    style: 'border-amberbavaria-500/60 bg-cocoa-900 hover:border-amberbavaria-400',
                  },
                  ready: {
                    label: 'Ready!',
                    dot: 'bg-pine-500 animate-pulse',
                    style: 'border-pine-500/70 bg-pine-500/15 hover:border-pine-500',
                  },
                }[trackedOrder.status] || {
                  label: 'Order',
                  dot: 'bg-amberbavaria-400',
                  style: 'border-cocoa-700 bg-cocoa-900 hover:border-amberbavaria-500',
                };

                return (
                  <button
                    type="button"
                    onClick={() => {
                      trackerOpenRef.current = true;
                      setTrackerOpen(true);
                      fetchTrackedOrder(trackingCredentials);
                    }}
                    title="Track your active order status"
                    className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-semibold text-cream transition sm:gap-1.5 sm:px-2.5 sm:py-2 sm:text-xs ${statusBadge.style}`}
                  >
                    <span className={`h-2 w-2 shrink-0 rounded-full ${statusBadge.dot}`} />
                    <span className="hidden sm:inline">{statusBadge.label} ·</span>
                    <span className="tabular-nums">#{trackedOrder.order_code}</span>
                  </button>
                );
              })()}

            {/* Pinned Phone Number Pill — ALWAYS visible single-line across every section & viewport */}
            <a
              href={telHref}
              className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-xl border border-amberbavaria-500/50 bg-amberbavaria-500/15 px-2.5 py-1.5 text-[11px] font-bold tabular-nums text-amberbavaria-400 transition hover:bg-amberbavaria-500 hover:text-cocoa-950 sm:gap-1.5 sm:px-3 sm:py-2 sm:text-xs"
            >
              <Phone className="h-3.5 w-3.5 shrink-0" />
              <span>{displayPhone}</span>
            </a>
          </div>
        </div>
      </header>

      {/* ATMOSPHERIC BAVARIAN HERO */}
      <section id="top" className="relative overflow-hidden border-b border-cocoa-700">
        <div
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: "url('/images/schnitzelz/dining-bg.webp')" }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#120C09] via-[#120C09]/90 to-[#120C09]/65" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#120C09] via-transparent to-[#120C09]/40" />

        <div className="relative mx-auto grid max-w-7xl items-center gap-6 px-3.5 py-5 sm:gap-10 sm:px-6 sm:py-12 lg:grid-cols-12 lg:py-16">
          <div className="min-w-0 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-amberbavaria-500/35 bg-cocoa-900/90 px-3 py-1 text-[11px] font-semibold text-amberbavaria-400 sm:px-3.5 sm:py-1.5 sm:text-xs">
              <span
                className={`h-2 w-2 rounded-full ${
                  isAccepting ? 'bg-pine-500 animate-pulse' : 'bg-crimson'
                }`}
              />
              {isAccepting
                ? `Open · Ready in ~${settings?.estimated_prep_minutes || 20} min`
                : 'Online Orders Temporarily Paused'}
            </div>

            <h1 className="mt-3 font-display text-2xl font-bold leading-[1.12] tracking-tight text-cream sm:mt-5 sm:text-5xl lg:text-6xl">
              Handmade Bavarian Schnitzels,{' '}
              <span className="italic text-amberbavaria-400">Served Schnappy.</span>
            </h1>

            <p className="mt-2.5 max-w-xl text-xs leading-relaxed text-almond sm:mt-4 sm:text-base">
              Hand-pounded cutlets, house hunter gravies, and coated fries in Abbotsford. Order
              direct for <strong className="text-cream">Pickup</strong>,{' '}
              <strong className="text-cream">Dine-In</strong>, or{' '}
              <strong className="text-cream">Delivery</strong> — pay cash or card at counter or door.
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2.5 sm:mt-7 sm:gap-3.5">
              <a
                href="#menu"
                className="inline-flex items-center gap-1.5 rounded-xl bg-amberbavaria-500 px-4 py-2.5 text-xs font-bold text-cocoa-950 shadow-lg transition hover:bg-amberbavaria-400 sm:gap-2 sm:px-6 sm:py-3.5 sm:text-sm"
              >
                Explore Menu &amp; Order
                <ArrowDown className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </a>
              <button
                type="button"
                onClick={() => {
                  setLoyaltySuccess(false);
                  setLoyaltyError('');
                  setLoyaltyModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amberbavaria-500/45 bg-cocoa-900/90 px-4 py-2.5 text-xs font-bold text-amberbavaria-400 transition hover:bg-amberbavaria-500 hover:text-cocoa-950 sm:px-5 sm:py-3.5 sm:text-sm"
              >
                <Gift className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                Join Loyalty Rewards
              </button>
            </div>

            <div className="mt-4 hidden flex-wrap items-center gap-x-6 gap-y-2 text-xs text-almond sm:mt-7 sm:flex">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-amberbavaria-400" />
                {settings?.address || '4-33324 South Fraser Way, Abbotsford, BC V2S 2B4'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-amberbavaria-400" />
                {settings?.hours_label || 'Mon–Tue 11 AM–9 PM · Wed–Sun 8 AM–9 PM'}
              </span>
            </div>
          </div>

          {/* Right Editorial Card */}
          <div className="hidden lg:col-span-5 lg:block">
            <div className="overflow-hidden rounded-3xl border border-cocoa-700 bg-cocoa-900/90 shadow-2xl">
              <div className="relative aspect-[16/10] w-full overflow-hidden">
                <img
                  src="/images/schnitzelz/hero-grill.webp"
                  alt="Fresh from the grill at Schnitzelz"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-cocoa-900 via-transparent to-transparent" />
              </div>
              <div className="p-5">
                <p className="text-[11px] font-bold uppercase tracking-widest text-amberbavaria-400">
                  Fresh From The Kitchen
                </p>
                <p className="mt-1 font-display text-xl font-bold text-cream">
                  All Dishes Are Served With Our Love
                </p>
                <div className="mt-3 grid grid-cols-2 gap-3 border-t border-cocoa-700 pt-3 text-xs text-almond">
                  <div>
                    <p className="font-semibold text-cream">Mon – Tue</p>
                    <p>11:00 AM – 9:00 PM</p>
                  </div>
                  <div>
                    <p className="font-semibold text-cream">Wed – Sun (Incl. Breakfast)</p>
                    <p>8:00 AM – 9:00 PM</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="bavarian-divider h-1.5 w-full opacity-75" />

      {/* ACTIVE LOYALTY & OFFERS STRIP */}
      {storefrontOffers.length > 0 && (
        <section className="w-full overflow-x-clip border-b border-cocoa-700/80 bg-cocoa-900/70">
          <div className="no-scrollbar mx-auto flex max-w-7xl items-center gap-2 overflow-x-auto px-3.5 py-2.5 sm:gap-2.5 sm:px-6 sm:py-3">
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amberbavaria-500/20 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-amberbavaria-400">
              <Sparkles className="h-3 w-3" />
              Live Offers
            </span>
            {storefrontOffers.map((offer) => (
              <div
                key={offer.id}
                className="flex shrink-0 items-center gap-2 rounded-xl border border-cocoa-700 bg-cocoa-950/90 px-3 py-1.5 text-xs"
              >
                <Gift className="h-3.5 w-3.5 shrink-0 text-amberbavaria-400" />
                <span className="font-semibold text-cream">{offer.title}</span>
                {offer.activation_mode === 'code' && offer.promo_code ? (
                  <button
                    type="button"
                    onClick={() => {
                      setPromoCode(offer.promo_code);
                      if (window.innerWidth < 1024) setMobileCartOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-amberbavaria-500/40 bg-amberbavaria-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amberbavaria-400 hover:bg-amberbavaria-500 hover:text-cocoa-950"
                  >
                    <Tag className="h-2.5 w-2.5" />
                    {offer.promo_code}
                  </button>
                ) : (
                  <span className="rounded-md bg-pine-500/15 px-1.5 py-0.5 text-[10px] font-bold text-pine-500">
                    Auto
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* FEATURED BAVARIAN DELICACIES (Uber Eats 2-col tiles on mobile) */}
      {featuredItems.length > 0 && (
        <section id="featured" className="mx-auto w-full max-w-7xl px-3.5 py-5 sm:px-6 sm:py-10">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-amberbavaria-400 sm:text-xs">
                Guest Favourites
              </p>
              <h2 className="mt-0.5 font-display text-xl font-bold text-cream sm:mt-1 sm:text-3xl">
                Featured Bavarian Delicacies
              </h2>
            </div>
            <a
              href="#menu"
              className="text-xs font-bold uppercase tracking-wider text-amberbavaria-400 hover:underline"
            >
              Full Menu &rarr;
            </a>
          </div>

          <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:mt-6 sm:gap-4 lg:grid-cols-4">
            {featuredItems.map((item) => (
              <div
                key={item.id}
                className="group flex min-w-0 flex-col overflow-hidden rounded-xl border border-cocoa-700 bg-cocoa-900 transition hover:border-amberbavaria-500/60 sm:rounded-2xl"
              >
                {item.image_url && (
                  <button
                    type="button"
                    onClick={() => setCustomizingItem(item)}
                    className="relative aspect-[4/3] overflow-hidden bg-cocoa-950 text-left"
                  >
                    <img
                      src={item.image_url}
                      alt={item.name}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-cocoa-900 via-transparent to-transparent" />
                    <span className="absolute bottom-1.5 right-1.5 rounded-lg bg-cocoa-950/90 px-2 py-0.5 text-[11px] font-bold tabular-nums text-amberbavaria-400 ring-1 ring-amberbavaria-500/35 sm:hidden">
                      {formatCAD(item.price_cents)}
                    </span>
                  </button>
                )}
                <div className="flex flex-1 flex-col justify-between p-2.5 sm:p-4">
                  <div>
                    <div className="flex items-start justify-between gap-1.5 sm:gap-2">
                      <button
                        type="button"
                        onClick={() => setCustomizingItem(item)}
                        className="flex-1 text-left"
                      >
                        <h3 className="font-display text-[13px] font-bold leading-snug text-cream line-clamp-2 sm:text-base">
                          {item.name}
                        </h3>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCustomizingItem(item)}
                        aria-label={`Details for ${item.name}`}
                        className="mt-0.5 shrink-0 rounded-full p-0.5 text-almond/75 hover:text-amberbavaria-400 sm:hidden"
                      >
                        <Info className="h-3.5 w-3.5" />
                      </button>
                      <span className="hidden shrink-0 text-sm font-bold tabular-nums text-amberbavaria-400 sm:inline">
                        {formatCAD(item.price_cents)}
                      </span>
                    </div>
                    <p className="mt-1.5 hidden text-xs leading-relaxed text-almond line-clamp-2 sm:block">
                      {item.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleItemClick(item)}
                    className="mt-2.5 w-full rounded-lg border border-amberbavaria-500/40 bg-cocoa-950 py-1.5 text-[11px] font-bold text-amberbavaria-400 transition hover:bg-amberbavaria-500 hover:text-cocoa-950 sm:mt-4 sm:rounded-xl sm:py-2 sm:text-xs"
                  >
                    + Order Now
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* MAIN INTERACTIVE ORDERING MENU + STICKY ORDER BAG */}
      <main id="menu" className="mx-auto w-full max-w-7xl px-3.5 pt-3 pb-14 sm:px-6 sm:pt-4">
        {!isSupabaseConfigured ? (
          <div className="mx-auto max-w-xl rounded-2xl border border-amberbavaria-500/40 bg-cocoa-900 p-6 text-sm text-cream">
            <h3 className="font-display text-lg font-bold">Supabase Environment Variables Missing</h3>
            <p className="mt-2 text-almond">
              Add <code className="font-mono text-amberbavaria-400">VITE_SUPABASE_URL</code> and{' '}
              <code className="font-mono text-amberbavaria-400">VITE_SUPABASE_ANON_KEY</code> in{' '}
              <strong>Vercel Project Settings &rarr; Environment Variables</strong>, then redeploy.
            </p>
          </div>
        ) : loading ? (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="min-w-0 space-y-4 lg:col-span-8">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-36 animate-pulse rounded-2xl bg-cocoa-900" />
              ))}
            </div>
            <div className="hidden h-96 animate-pulse rounded-2xl bg-cocoa-900 lg:col-span-4 lg:block" />
          </div>
        ) : (
          <div className="grid items-start gap-8 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-8">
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
                onInspectItem={(item) => setCustomizingItem(item)}
              />
            </div>

            <aside className="hidden min-w-0 lg:sticky lg:top-[76px] lg:col-span-4 lg:block">
              <OrderPanel
                settings={settings}
                cartLines={cartLines}
                orderType={orderType}
                onOrderTypeChange={setOrderType}
                tableNumber={tableNumber}
                onTableNumberChange={setTableNumber}
                partySize={partySize}
                onPartySizeChange={setPartySize}
                deliveryAddress={deliveryAddress}
                onDeliveryAddressChange={setDeliveryAddress}
                deliveryInstructions={deliveryInstructions}
                onDeliveryInstructionsChange={setDeliveryInstructions}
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
                promoCode={promoCode}
                onApplyPromoCode={setPromoCode}
                offerStatus={offerStatus}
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

      {/* OUR BAVARIAN STORY & FOUNDER SECTION */}
      <section id="story" className="border-t border-cocoa-700 bg-cocoa-900/70">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-5">
            <div className="overflow-hidden rounded-3xl border border-cocoa-700 bg-cocoa-950 shadow-2xl">
              <img
                src="/images/schnitzelz/founder-jack.webp"
                alt="Founder Mr. Jack Niemann in Schnitzelz apron"
                className="aspect-[4/3] w-full object-cover object-top"
              />
              <div className="border-t border-cocoa-700 bg-cocoa-900 px-5 py-3 text-center">
                <p className="text-xs uppercase tracking-widest text-almond">
                  In Loving Memory of Founder
                </p>
                <p className="font-display text-lg font-bold text-amberbavaria-400">
                  Mr. Jack Niemann
                </p>
              </div>
            </div>
          </div>

          <div className="min-w-0 space-y-4 lg:col-span-7">
            <p className="text-xs font-bold uppercase tracking-widest text-amberbavaria-400">
              Bavarian Roots · Fraser Valley Tradition
            </p>
            <h2 className="font-display text-3xl font-bold text-cream sm:text-4xl">
              A Fraser Valley Food Favourite in Abbotsford
            </h2>
            <blockquote className="border-l-2 border-amberbavaria-500 pl-4 font-display text-lg italic text-cream/95">
              &ldquo;We pride ourselves in providing fresh, wholesome, quality meals at reasonable
              prices every day to our valued customers.&rdquo;
            </blockquote>
            <p className="text-sm leading-relaxed text-almond">
              Inspired by traditional Bavarian schnitzel houses, every cutlet is hand-pounded,
              breaded to crisp perfection, and paired with rich house-made Hunter, Madagascar
              Peppercorn, or Béarnaise sauces—plus classic 4-bean salad, coleslaw, and crunchy
              coated fries.
            </p>
            <div className="pt-2 flex flex-wrap gap-3">
              <a
                href="#menu"
                className="inline-flex items-center gap-2 rounded-xl bg-amberbavaria-500 px-5 py-2.5 text-xs font-bold text-cocoa-950 hover:bg-amberbavaria-400"
              >
                <UtensilsCrossed className="h-4 w-4" />
                Order Direct — No Third-Party Fees
              </a>
              <a
                href={telHref}
                className="inline-flex items-center gap-2 rounded-xl border border-cocoa-700 px-5 py-2.5 text-xs font-bold text-cream hover:border-amberbavaria-500"
              >
                <Phone className="h-4 w-4 text-amberbavaria-400" />
                {displayPhone}
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* HOURS, LOCATION & FOOTER */}
      <footer id="hours" className="border-t border-cocoa-700 bg-cocoa-950 py-12">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 md:grid-cols-3">
          <div>
            <img
              src="/images/schnitzelz/favicon.png"
              alt="Schnitzelz"
              className="h-9 w-auto rounded object-contain"
            />
            <p className="mt-3 text-xs leading-relaxed text-almond">
              4-33324 South Fraser Way, Abbotsford, BC V2S 2B4, Canada
            </p>
            <a
              href={telHref}
              className="mt-2 inline-flex items-center gap-1.5 text-sm font-bold text-amberbavaria-400 hover:underline"
            >
              <Phone className="h-4 w-4" />
              {displayPhone}
            </a>
          </div>

          <div className="text-xs text-almond">
            <h3 className="font-display text-base font-bold text-cream">Opening Hours</h3>
            <ul className="mt-2.5 space-y-1.5">
              <li className="flex justify-between border-b border-cocoa-800 pb-1">
                <span>Monday – Tuesday</span>
                <span className="font-semibold text-cream">11:00 AM – 9:00 PM</span>
              </li>
              <li className="flex justify-between border-b border-cocoa-800 pb-1">
                <span>Wednesday – Sunday</span>
                <span className="font-semibold text-cream">8:00 AM – 9:00 PM</span>
              </li>
            </ul>
          </div>

          <div className="flex flex-col justify-between text-xs text-almond">
            <div>
              <h3 className="font-display text-base font-bold text-cream">Direct Ordering</h3>
              <p className="mt-2">
                Pickup · Dine-In · Delivery · Cash or Card · {settings?.tax_label || 'GST (5%)'}
              </p>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-cocoa-800 pt-3">
              <span>&copy; {new Date().getFullYear()} Schnitzelz Abbotsford</span>
              <button
                type="button"
                onClick={onNavigateAdmin}
                className="text-xs font-semibold text-almond/80 underline-offset-4 hover:text-amberbavaria-400 hover:underline"
              >
                Staff / Owner Portal
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* Mobile Floating Cart Bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-cocoa-700 bg-cocoa-950/95 p-3 backdrop-blur-md lg:hidden">
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          className="flex w-full items-center justify-between rounded-2xl bg-amberbavaria-500 px-5 py-3.5 text-sm font-bold text-cocoa-950 shadow-lg"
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
        <div className="fixed inset-0 z-50 flex items-end bg-black/75 backdrop-blur-sm lg:hidden">
          <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-3xl border-t border-cocoa-700 bg-cocoa-950 p-4">
            <div className="mb-3 flex items-center justify-between px-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-almond">
                Checkout
              </span>
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                className="rounded-full bg-cocoa-900 p-1.5 text-cream"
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
              deliveryAddress={deliveryAddress}
              onDeliveryAddressChange={setDeliveryAddress}
              deliveryInstructions={deliveryInstructions}
              onDeliveryInstructionsChange={setDeliveryInstructions}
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
              promoCode={promoCode}
              onApplyPromoCode={setPromoCode}
              offerStatus={offerStatus}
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
          onClose={handleCloseTracker}
          onRefresh={() => fetchTrackedOrder(trackingCredentials)}
          refreshing={refreshingOrder}
        />
      )}

      {/* Loyalty / VIP Club Sign-Up Modal */}
      {loyaltyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-md rounded-3xl border border-cocoa-700 bg-cocoa-900 p-6 text-cream shadow-2xl">
            <button
              type="button"
              onClick={() => setLoyaltyModalOpen(false)}
              className="absolute right-4 top-4 rounded-full p-2 text-almond hover:bg-cocoa-800 hover:text-cream"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amberbavaria-500/20 text-amberbavaria-400">
                <Gift className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-xl font-bold text-cream">
                  Schnitzelz Loyalty &amp; VIP Club
                </h3>
                <p className="text-xs text-almond">
                  Collect stamps every order &amp; get direct member promos
                </p>
              </div>
            </div>

            {loyaltySuccess ? (
              <div className="mt-5 space-y-4 rounded-2xl border border-pine-500/40 bg-pine-500/15 p-5 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-pine-500" />
                <div>
                  <p className="font-bold text-cream">You&apos;re in the VIP Club!</p>
                  <p className="mt-1 text-xs text-almond">
                    Use the same phone number at checkout anytime to automatically track loyalty
                    rewards and receive special Bavarian deals.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setLoyaltyModalOpen(false)}
                  className="w-full rounded-xl bg-amberbavaria-500 py-2.5 text-xs font-bold text-cocoa-950 hover:bg-amberbavaria-400"
                >
                  Browse Menu &amp; Order
                </button>
              </div>
            ) : (
              <form onSubmit={handleJoinLoyalty} className="mt-5 space-y-3">
                <input
                  type="text"
                  required
                  value={loyaltyForm.name}
                  onChange={(e) => setLoyaltyForm({ ...loyaltyForm, name: e.target.value })}
                  placeholder="Full name *"
                  className="w-full rounded-xl border border-cocoa-700 bg-cocoa-950 px-3.5 py-2.5 text-sm text-cream placeholder:text-almond/45 focus:border-amberbavaria-500 focus:outline-none"
                />
                <input
                  type="tel"
                  required
                  value={loyaltyForm.phone}
                  onChange={(e) => setLoyaltyForm({ ...loyaltyForm, phone: e.target.value })}
                  placeholder="Mobile phone (for stamp tracking) *"
                  className="w-full rounded-xl border border-cocoa-700 bg-cocoa-950 px-3.5 py-2.5 text-sm text-cream placeholder:text-almond/45 focus:border-amberbavaria-500 focus:outline-none"
                />
                <input
                  type="email"
                  required
                  value={loyaltyForm.email}
                  onChange={(e) => setLoyaltyForm({ ...loyaltyForm, email: e.target.value })}
                  placeholder="Email address (for exclusive offers) *"
                  className="w-full rounded-xl border border-cocoa-700 bg-cocoa-950 px-3.5 py-2.5 text-sm text-cream placeholder:text-almond/45 focus:border-amberbavaria-500 focus:outline-none"
                />
                <input
                  type="text"
                  value={loyaltyForm.birthday}
                  onChange={(e) => setLoyaltyForm({ ...loyaltyForm, birthday: e.target.value })}
                  placeholder="Birthday month/day (optional, e.g. May 14)"
                  className="w-full rounded-xl border border-cocoa-700 bg-cocoa-950 px-3.5 py-2.5 text-sm text-cream placeholder:text-almond/45 focus:border-amberbavaria-500 focus:outline-none"
                />

                {loyaltyError && (
                  <p className="rounded-xl border border-crimson/40 bg-crimson/10 p-2.5 text-xs text-red-300">
                    {loyaltyError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loyaltyBusy}
                  className="w-full rounded-xl bg-amberbavaria-500 py-3 text-sm font-bold text-cocoa-950 hover:bg-amberbavaria-400 disabled:opacity-60"
                >
                  {loyaltyBusy ? 'Joining...' : 'Join Loyalty Club (Free)'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
