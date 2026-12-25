import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MapPin,
  Phone,
  Clock,
  ShoppingBag,
  X,
  UtensilsCrossed,
  Gift,
  Sparkles,
  Tag,
  CheckCircle2,
  EggFried,
  RotateCcw,
  Truck,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { calculateTaxCents, formatCAD } from '../lib/format';
import { buildTimeSlots, clock, formatHoursList, prepMinutes, storeStatus } from '../lib/storeHours';
import { cartLineKey, packCart, replaceLine, requestFor, restoreCart } from '../lib/cart';
import { useDialog } from '../lib/useDialog';
import { dishPhoto, morphDish, sendToOrder } from '../lib/motion';
import MenuSection, { goToCategory } from '../components/MenuSection';
import OrderPanel from '../components/OrderPanel';
import OrderTrackerModal from '../components/OrderTrackerModal';
import ItemCustomizeModal from '../components/ItemCustomizeModal';
import PlatePhoto from '../components/PlatePhoto';
import DishTable from '../components/DishTable';
import StampCard from '../components/StampCard';
import { packVisit, pairingsFor, readVisit, stampProgress } from '../lib/returning';
import { categoryDays, formatDays, isCategoryOpen, todayKey } from '../lib/categoryDays';

const SAVED_ORDER_KEY = 'schnitzelz_last_order';
const SAVED_CART_KEY = 'schnitzelz_cart';
const SAVED_REQUEST_KEY = 'schnitzelz_order_request';
const SAVED_VISIT_KEY = 'schnitzelz_guest';
const BREAKFAST_CATEGORY = 'Breakfast Platters';

const readStorage = (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const readJson = (key) => {
  try {
    return JSON.parse(readStorage(key));
  } catch {
    return null;
  }
};

const writeStorage = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private browsing: the order still works, it just is not remembered
  }
};

const FIELD =
  'mt-1 w-full rounded-xl border border-line bg-cream-50 px-3.5 py-2.5 text-sm text-bark-900 placeholder:text-bark-500/80 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30';

const newRequestId = () =>
  crypto.randomUUID?.() ??
  '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
    (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16)
  );

export default function CustomerOrderPage({ onNavigateAdmin }) {
  const [settings, setSettings] = useState(null);
  const [allMenuItems, setAllMenuItems] = useState([]);
  const [categorySchedules, setCategorySchedules] = useState([]);
  const [now, setNow] = useState(() => new Date());
  const [addonGroups, setAddonGroups] = useState([]);
  const [addonOptions, setAddonOptions] = useState([]);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [dietaryFilter, setDietaryFilter] = useState(null);

  const [cartLines, setCartLines] = useState([]);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [customizingItem, setCustomizingItem] = useState(null);
  const [editingLine, setEditingLine] = useState(null);
  const [announcement, setAnnouncement] = useState('');

  const [orderType, setOrderType] = useState('takeaway');
  const [tableNumber, setTableNumber] = useState('');
  const [partySize, setPartySize] = useState('');
  // Kept only on this device, so a returning guest does not have to type everything again
  const [visit, setVisit] = useState(() => readVisit(readStorage(SAVED_VISIT_KEY)));
  const [rememberMe, setRememberMe] = useState(true);
  const [deliveryAddress, setDeliveryAddress] = useState(visit?.address || '');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [fulfillmentLabel, setFulfillmentLabel] = useState('ASAP');
  const [paymentMethod, setPaymentMethod] = useState('card_on_counter');
  const [customerName, setCustomerName] = useState(visit?.name || '');
  const [customerPhone, setCustomerPhone] = useState(visit?.phone || '');
  const [customerEmail, setCustomerEmail] = useState(visit?.email || '');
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
    const [settingsRes, menuRes, groupsRes, optionsRes, offersRes, schedulesRes] = await Promise.all([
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
      supabase.from('menu_category_schedules').select('category, available_days'),
    ]);
    if (!settingsRes.error && settingsRes.data) setSettings(settingsRes.data);
    if (!menuRes.error && menuRes.data) setAllMenuItems(menuRes.data);
    if (!schedulesRes.error && schedulesRes.data) setCategorySchedules(schedulesRes.data);
    if (!groupsRes.error && groupsRes.data) setAddonGroups(groupsRes.data);
    if (!optionsRes.error && optionsRes.data) setAddonOptions(optionsRes.data);
    if (!offersRes.error && offersRes.data) setStorefrontOffers(offersRes.data);
    setLoading(false);
  };

  // Dishes only served at the table make the whole order dine-in
  useEffect(() => {
    if (orderType !== 'dine_in' && cartLines.some((l) => l.item.dine_in_only)) setOrderType('dine_in');
  }, [orderType, cartLines]);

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

    // Separate channel so a problem here never stops live settings or stock updates
    const scheduleChannel = supabase
      .channel('public-category-days-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'menu_category_schedules' },
        () => {
          loadStorefrontData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
      supabase.removeChannel(scheduleChannel);
    };
  }, []);

  // Keeps the menu day, opening status and pickup times right in a tab that stays open
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const timezone = settings?.timezone || 'America/Vancouver';
  const today = todayKey(timezone, now);
  const store = storeStatus(settings?.opening_hours, timezone, now);

  const menuItems = useMemo(
    () => allMenuItems.filter((item) => isCategoryOpen(categorySchedules, item.category, today)),
    [allMenuItems, categorySchedules, today]
  );

  // Bring back an unfinished order once the menu is known, then keep it saved
  const cartRestoredRef = useRef(false);
  useEffect(() => {
    if (loading || allMenuItems.length === 0) return;
    if (!cartRestoredRef.current) {
      cartRestoredRef.current = true;
      const { lines, dropped } = restoreCart(readStorage(SAVED_CART_KEY), {
        menuItems: allMenuItems,
        groups: addonGroups,
        options: addonOptions,
      });
      if (dropped.length > 0) {
        setErrorMessage(`No longer available, so removed from your order: ${dropped.join(', ')}.`);
      }
      if (lines.length > 0) {
        setCartLines(lines);
        return;
      }
    }
    writeStorage(SAVED_CART_KEY, packCart(cartLines));
  }, [loading, allMenuItems, addonGroups, addonOptions, cartLines]);

  useEffect(() => {
    const closed = cartLines.filter(
      (l) =>
        !isCategoryOpen(categorySchedules, l.item.category, today) ||
        !allMenuItems.some((m) => m.id === l.item.id)
    );
    if (closed.length === 0) return;
    setCartLines((prev) => prev.filter((l) => !closed.includes(l)));
    setErrorMessage(
      `Removed from your order because it is not available right now: ${closed
        .map((l) => l.item.name)
        .join(', ')}.`
    );
  }, [cartLines, allMenuItems, categorySchedules, today]);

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

    // Check often while the customer is watching, rarely otherwise, and never in a hidden tab
    const check = () => {
      if (!document.hidden) fetchTrackedOrder(trackingCredentials);
    };
    const timer = setInterval(check, trackerOpen ? 8000 : 30000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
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

  const breakfastOpen = categories.includes(BREAKFAST_CATEGORY);
  const breakfastDaysLabel = formatDays(
    categoryDays(categorySchedules, BREAKFAST_CATEGORY)
  ).replace('Every', 'every');
  const seniorBreakfast = menuItems.find((m) => m.name === 'Senior Breakfast');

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
    () =>
      buildTimeSlots({
        hours: settings?.opening_hours,
        timezone,
        prep: prepMinutes(settings, orderType),
        now,
      }),
    [settings, timezone, orderType, now]
  );

  useEffect(() => {
    if (fulfillmentSlots.includes(fulfillmentLabel)) return;
    if (!fulfillmentLabel.startsWith('ASAP') && cartLines.length > 0) {
      setErrorMessage('The time you picked is no longer available, so your order is set to ASAP.');
    }
    setFulfillmentLabel(fulfillmentSlots[0]);
  }, [fulfillmentSlots, fulfillmentLabel, cartLines.length]);

  const addConfiguredLine = ({ item, quantity = 1, notes = '', addons = [] }) => {
    const addonIds = addons.map((a) => a.id);
    const key = cartLineKey(item.id, addonIds, notes);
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
      openDish(item);
    } else {
      const from = (dishPhoto(item.id) || document.activeElement)?.getBoundingClientRect();
      addConfiguredLine({ item, quantity: 1, notes: '', addons: [] });
      confirmAdded(item, from);
    }
  };

  const confirmAdded = (item, from) => {
    setAnnouncement(`${item.name} added to your order`);
    sendToOrder(item.image_url, from);
  };

  // The photo grows from its card into the dish page. Not from the checkout, which covers the cards.
  const openDish = (item, line = null) => {
    const show = () => {
      setEditingLine(line);
      setCustomizingItem(item);
    };
    if (line || mobileCartOpen) show();
    else morphDish(item.id, show);
  };

  const closeDish = () => {
    const hide = () => {
      setCustomizingItem(null);
      setEditingLine(null);
    };
    if (editingLine || mobileCartOpen) hide();
    else morphDish(customizingItem.id, hide, { closing: true });
  };

  const handleDishConfirm = (configured) => {
    const from = document.querySelector('.dish-photo-open, [role=dialog]')?.getBoundingClientRect();
    const old = editingLine;
    if (old) {
      setCartLines((prev) => replaceLine(prev, old.key, configured));
      setAnnouncement(`${configured.item.name} updated`);
    } else {
      addConfiguredLine(configured);
      confirmAdded(configured.item, from);
    }
    setCustomizingItem(null);
    setEditingLine(null);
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

  const lastOrder = useMemo(
    () =>
      restoreCart(JSON.stringify(visit?.lines || []), {
        menuItems,
        groups: addonGroups,
        options: addonOptions,
      }),
    [visit, menuItems, addonGroups, addonOptions]
  );
  const lastOrderCents = lastOrder.lines.reduce(
    (sum, l) =>
      sum + (l.item.price_cents + l.addons.reduce((a, o) => a + o.price_cents, 0)) * l.quantity,
    0
  );

  const handleOrderAgain = () => {
    lastOrder.lines.forEach(addConfiguredLine);
    if (window.innerWidth < 1024) setMobileCartOpen(true);
    else document.getElementById('menu')?.scrollIntoView();
  };

  const handleForgetMe = () => {
    writeStorage(SAVED_VISIT_KEY, '');
    setVisit(null);
    setCustomerName('');
    setCustomerPhone('');
    setCustomerEmail('');
    setDeliveryAddress('');
  };

  const offerOf = (rule) => (offerStatus?.offers || []).find((o) => o.rule_type === rule);
  const stamps = stampProgress(offerOf('loyalty_milestone'));
  const welcomeOffer = visit ? null : offerOf('first_order');
  // Welcome and loyalty have their own places on the page, so the strip only lists the rest
  const stripOffers = storefrontOffers.filter(
    (o) => !(o.rule_type === 'loyalty_milestone' && stamps) && o.rule_type !== 'first_order'
  );
  const pairings = useMemo(() => pairingsFor(cartLines, menuItems), [cartLines, menuItems]);

  const requestRef = useRef(null);

  const handleSubmitOrder = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    if (!supabase || cartLines.length === 0 || submitting) return;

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

      const order = {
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
      };

      // Saved on the device so even a page refresh cannot send the same order twice
      const saved = readJson(SAVED_REQUEST_KEY) || requestRef.current;
      const request = requestFor(order, saved, Date.now(), newRequestId);
      requestRef.current = request;
      writeStorage(SAVED_REQUEST_KEY, JSON.stringify(request));
      const { data, error } = await supabase.rpc('place_order', {
        ...order,
        p_client_request_id: request.id,
      });

      if (error) {
        setErrorMessage(
          /fetch|network|load failed/i.test(error.message || '')
            ? `We could not reach the restaurant. Check your connection and press the button again; your order will not be sent twice. You can also call ${displayPhone}.`
            : error.message || 'Could not place order. Please try again.'
        );
        return;
      }
      writeStorage(SAVED_REQUEST_KEY, '');
      requestRef.current = null;

      const remembered = rememberMe
        ? packVisit({
            name: customerName,
            phone: customerPhone,
            email: customerEmail,
            address: deliveryAddress,
            lines: cartLines,
          })
        : '';
      writeStorage(SAVED_VISIT_KEY, remembered);
      setVisit(readVisit(remembered));

      const creds = {
        order_code: data.order_code,
        tracking_token: data.tracking_token,
      };
      writeStorage(SAVED_ORDER_KEY, JSON.stringify(creds));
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

  const mobileCartRef = useDialog(() => setMobileCartOpen(false), mobileCartOpen && !trackerOpen && !customizingItem);
  const loyaltyRef = useDialog(() => setLoyaltyModalOpen(false), loyaltyModalOpen);

  const customizingGroups = useMemo(() => {
    if (!customizingItem) return [];
    return (customizingItem.addon_group_ids || [])
      .map((gid) => addonGroupsById[gid])
      .filter((g) => g && g.is_available !== false);
  }, [customizingItem, addonGroupsById]);

  const address = settings?.address || '4-33324 South Fraser Way, Abbotsford, BC V2S 2B4';
  const practicalInfo = (
    <>
      <li className="flex items-start gap-2">
        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
        <span>
          {address.replace(/, Canada$/, '')}{' '}
          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`Schnitzelz, ${address}`)}`}
            target="_blank"
            rel="noreferrer"
            className="whitespace-nowrap font-semibold text-brand-600 underline underline-offset-2"
          >
            Get directions
          </a>
        </span>
      </li>
      {settings?.delivery_enabled !== false && settings && (
        <li className="flex items-start gap-2">
          <Truck className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
          <span>
            {settings.delivery_fee_cents > 0
              ? `Delivery is ${formatCAD(settings.delivery_fee_cents)}`
              : 'Delivery is free'}
            {settings.delivery_min_order_cents > 0
              ? `, with a ${formatCAD(settings.delivery_min_order_cents)} minimum`
              : ''}
            . Pickup is free.
          </span>
        </li>
      )}
    </>
  );

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-cream-50 text-bark-900 pb-24 lg:pb-0">
      {/* ALWAYS-VISIBLE STICKY HEADER WITH PHONE NUMBER AT ALL TIMES */}
      <header className="sticky top-0 z-40 border-b border-line bg-cream-50 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:h-16 sm:gap-3 sm:px-6">
          <a href="#top" className="flex min-w-0 shrink-0 items-center gap-2">
            <img
              src="/images/schnitzelz/wordmark-bold.png"
              alt="Schnitzelz"
              className="h-8 w-auto shrink-0 object-contain sm:h-11"
            />
            <span className="hidden text-xs font-medium tracking-wide text-bark-500 sm:inline">
              Abbotsford, BC
            </span>
          </a>

          <nav
            className={`hidden items-center gap-6 whitespace-nowrap text-sm font-semibold text-bark-500 ${
              trackedOrder ? 'xl:flex' : 'lg:flex'
            }`}
          >
            <a href="#featured" className="whitespace-nowrap transition hover:text-brand-700">
              Favourites
            </a>
            <a href="#menu" className="whitespace-nowrap transition hover:text-brand-700">
              Menu
            </a>
            <a href="#story" className="whitespace-nowrap transition hover:text-brand-700">
              Our story
            </a>
            <a href="#hours" className="whitespace-nowrap transition hover:text-brand-700">
              Hours and location
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            {trackedOrder &&
              trackedOrder.status !== 'completed' &&
              trackedOrder.status !== 'cancelled' && (() => {
                const statusBadge = {
                  pending: {
                    label: 'Order Sent',
                    dot: 'bg-honey-500 animate-pulse',
                    style: 'border-line bg-white hover:border-brand-500',
                  },
                  preparing: {
                    label: 'Preparing',
                    dot: 'bg-honey-500 animate-pulse',
                    style: 'border-brand-500/60 bg-white hover:border-brand-500',
                  },
                  ready: {
                    label: 'Ready!',
                    dot: 'bg-pine-500 animate-pulse',
                    style: 'border-pine-500/70 bg-pine-50 hover:border-pine-500',
                  },
                }[trackedOrder.status] || {
                  label: 'Order',
                  dot: 'bg-honey-500',
                  style: 'border-line bg-white hover:border-brand-500',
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
                    aria-label={`Track order ${trackedOrder.order_code}: ${statusBadge.label}`}
                    className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-semibold text-bark-900 transition sm:gap-1.5 sm:px-2.5 sm:py-2 sm:text-xs ${statusBadge.style}`}
                  >
                    <span className={`h-2 w-2 shrink-0 rounded-full ${statusBadge.dot}`} />
                    <span className="hidden sm:inline">{statusBadge.label} ·</span>
                    <span className="sm:hidden">Order</span>
                    <span className="hidden tabular-nums sm:inline">#{trackedOrder.order_code}</span>
                  </button>
                );
              })()}

            {totalCount > 0 && (
              <a
                href="#menu"
                aria-label={`Your order: ${totalCount} ${totalCount === 1 ? 'item' : 'items'}`}
                className="hidden shrink-0 items-center gap-2 rounded-xl bg-brand-500 px-3 py-2 text-xs font-bold tabular-nums text-white transition hover:bg-brand-700 lg:inline-flex"
              >
                <span data-order-target className="inline-flex">
                  <ShoppingBag className="h-4 w-4" />
                </span>
                {totalCount} · {formatCAD(subtotalCents)}
              </a>
            )}

            {/* Pinned Phone Number Pill — ALWAYS visible single-line across every section & viewport */}
            <a
              href={telHref}
              aria-label={`Call ${displayPhone}`}
              className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-xl border border-brand-500/50 bg-brand-50 px-2.5 py-1.5 text-[11px] font-bold tabular-nums text-brand-600 transition hover:bg-brand-500 hover:text-white sm:gap-1.5 sm:px-3 sm:py-2 sm:text-xs"
            >
              <Phone className="h-3.5 w-3.5 shrink-0" />
              <span className={trackedOrder ? 'max-[359px]:hidden' : ''}>{displayPhone}</span>
            </a>
          </div>
        </div>
      </header>

      {/* BAVARIAN HERO */}
      <section id="top" className="relative overflow-hidden bg-gradient-to-b from-cream-50 to-honey-50">
        <div className="relative mx-auto grid max-w-7xl items-center gap-2 px-3.5 pb-7 pt-5 sm:px-6 sm:pb-12 lg:grid-cols-12 lg:gap-6 lg:pt-6">
          <div className="relative z-10 min-w-0 lg:col-span-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-3 py-1 text-[11px] font-bold text-bark-900 shadow-sm sm:text-xs">
                <span
                  className={`h-2 w-2 rounded-full ${
                    isAccepting && store.open ? 'bg-pine-500 animate-pulse' : 'bg-crimson'
                  }`}
                />
                {!settings
                  ? 'Checking hours…'
                  : !isAccepting
                  ? 'Online orders paused'
                  : !store.open
                  ? `Closed${store.opensLabel ? ` · Opens ${store.opensLabel}` : ''}`
                  : `Open until ${clock(store.closesAt)}`}
              </span>
              {breakfastOpen && (
                <a
                  href="#menu"
                  onClick={(e) => {
                    e.preventDefault();
                    goToCategory(BREAKFAST_CATEGORY);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-honey-300 px-3 py-1 text-[11px] font-bold text-bark-900 shadow-sm transition hover:bg-honey-500 sm:text-xs"
                >
                  <EggFried className="h-3.5 w-3.5" />
                  Breakfast is on today
                </a>
              )}
            </div>

            <h1 className="mt-3 max-w-[15ch] font-display text-[2.4rem] leading-[1.02] text-bark-900 sm:mt-5 sm:text-6xl lg:text-[3.6rem]">
              Handmade Bavarian schnitzels, served schnappy
            </h1>

            <p className="mt-3 max-w-md text-[15px] leading-relaxed text-bark-500 sm:mt-5 sm:text-base">
              Hand-pounded cutlets, house gravies and crunchy fries in Abbotsford. Order for pickup,
              dine-in or delivery, and pay when you get your food.
            </p>

            <a
              href="#menu"
              className="mt-5 inline-flex min-h-[48px] items-center rounded-xl bg-brand-500 px-6 text-sm font-bold text-white transition hover:bg-brand-700 sm:mt-7 sm:text-base"
            >
              See the full menu
            </a>

            {welcomeOffer && (
              <p className="mt-4 flex items-start gap-2 text-sm font-medium text-bark-900">
                <Gift className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                {welcomeOffer.description || welcomeOffer.title}
              </p>
            )}

            <ul className="mt-6 hidden space-y-1.5 text-sm text-bark-500 lg:block">
              {practicalInfo}
            </ul>
          </div>

          <div className="min-w-0 lg:col-span-7">
            <DishTable menuItems={menuItems} ready={!loading} onOrder={handleItemClick} />
          </div>
          <ul className="mt-5 space-y-1.5 text-sm text-bark-500 lg:hidden">{practicalInfo}</ul>
        </div>
      </section>

      <div className="gingham relative h-4 w-full" />

      {/* WELCOME BACK: last order in one tap, and the stamp card */}
      {visit && !loading && (
        <section
          aria-label="Welcome back"
          className="mx-auto grid w-full max-w-7xl gap-3 px-3.5 pt-5 sm:gap-4 sm:px-6 sm:pt-8 lg:grid-cols-12"
        >
          <div
            className={`flex min-w-0 flex-col justify-between gap-4 rounded-2xl border border-line bg-white p-4 sm:p-6 ${
              stamps ? 'lg:col-span-7' : 'lg:col-span-12'
            }`}
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <h2 className="min-w-0 break-words font-display text-xl leading-tight text-bark-900 sm:text-3xl">
                  Welcome back, {visit.name.split(' ')[0]}
                </h2>
                <button
                  type="button"
                  onClick={handleForgetMe}
                  className="shrink-0 py-1 text-xs font-medium text-bark-500 underline underline-offset-2 hover:text-bark-900"
                >
                  Not you? Forget me
                </button>
              </div>
              {lastOrder.lines.length > 0 && (
                <>
                  <p className="mt-2 text-xs font-semibold text-bark-500">Your last order</p>
                  <ul className="mt-1 space-y-1.5">
                    {lastOrder.lines.map((l) => (
                      <li key={l.key} className="text-sm text-bark-900">
                        <span className="font-semibold">
                          {l.quantity} × {l.item.name}
                        </span>
                        {l.addons.length > 0 && (
                          <span className="block text-xs text-bark-500">
                            {l.addons.map((a) => a.name).join(', ')}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {lastOrder.dropped.length > 0 && (
                <p className="mt-2 text-xs text-bark-500">
                  Not available right now: {lastOrder.dropped.join(', ')}
                </p>
              )}
            </div>
            {lastOrder.lines.length > 0 ? (
              <button
                type="button"
                onClick={handleOrderAgain}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 self-stretch rounded-xl bg-brand-500 px-5 text-sm font-bold text-white transition hover:bg-brand-700 sm:self-start"
              >
                <RotateCcw className="h-4 w-4" />
                Order again · {formatCAD(lastOrderCents)}
              </button>
            ) : (
              <a href="#menu" className="text-sm font-bold text-brand-600 hover:underline">
                See what&apos;s on today
              </a>
            )}
          </div>
          <StampCard
            stamps={stamps}
            note={
              stamps?.ready
                ? 'We add it to your next order automatically.'
                : 'Order with the same phone number and we add your stamps automatically.'
            }
            className="min-w-0 lg:col-span-5"
          />
        </section>
      )}

      {/* SENIOR BREAKFAST PROMO: only on days its category is sold */}
      {seniorBreakfast && (
        <section className="mx-auto w-full max-w-7xl px-3.5 pt-5 sm:px-6 sm:pt-8">
          <div className="overflow-hidden rounded-2xl bg-honey-300 sm:flex sm:items-center">
            <img
              src={seniorBreakfast.image_url || '/images/schnitzelz/senior-breakfast.webp'}
              alt="Senior Breakfast plate"
              className="h-auto w-full sm:w-1/2"
            />
            <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-3 p-4 sm:px-8">
              <div>
                <h2 className="font-display text-xl leading-tight text-bark-900 sm:text-4xl">
                  {seniorBreakfast.name}{' '}
                  <span className="text-brand-600">for {formatCAD(seniorBreakfast.price_cents)}</span>
                </h2>
                <p className="mt-1 text-xs font-medium text-bark-900 sm:text-sm">
                  {seniorBreakfast.dine_in_only ? 'Dine-in only. ' : ''}Served {breakfastDaysLabel}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleItemClick(seniorBreakfast)}
                className="rounded-xl bg-brand-500 px-4 py-2 text-xs font-bold text-white hover:bg-brand-700 sm:px-6 sm:py-3 sm:text-sm"
              >
                Order Now
              </button>
            </div>
          </div>
        </section>
      )}

      {/* ACTIVE LOYALTY & OFFERS STRIP */}
      {stripOffers.length > 0 && (
        <section className="w-full overflow-x-clip border-b border-line bg-white">
          <div className="no-scrollbar mx-auto flex max-w-7xl items-center gap-2 overflow-x-auto px-3.5 py-2.5 sm:gap-2.5 sm:px-6 sm:py-3">
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-honey-100 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-brand-600">
              <Sparkles className="h-3 w-3" />
              Live Offers
            </span>
            {stripOffers.map((offer) => (
              <div
                key={offer.id}
                className="flex shrink-0 items-center gap-2 rounded-xl border border-line bg-cream-50 px-3 py-1.5 text-xs"
              >
                <Gift className="h-3.5 w-3.5 shrink-0 text-brand-600" />
                <span className="font-semibold text-bark-900">{offer.title}</span>
                {offer.activation_mode === 'code' && offer.promo_code ? (
                  <button
                    type="button"
                    onClick={() => {
                      setPromoCode(offer.promo_code);
                      if (window.innerWidth < 1024) setMobileCartOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-brand-500/40 bg-brand-50 px-2 py-0.5 font-mono text-[10px] font-bold text-brand-600 hover:bg-brand-500 hover:text-white"
                  >
                    <Tag className="h-2.5 w-2.5" />
                    {offer.promo_code}
                  </button>
                ) : (
                  <span className="rounded-md bg-pine-50 px-1.5 py-0.5 text-[10px] font-bold text-pine-600">
                    Auto
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* FAVOURITES: one lead dish and a short list */}
      {featuredItems.length > 0 && (
        <section id="featured" className="mx-auto w-full max-w-7xl px-3.5 py-7 sm:px-6 sm:py-14">
          <h2 className="font-display text-2xl leading-tight text-bark-900 sm:text-4xl">
            House favourites
          </h2>
          <div className="mt-4 grid gap-5 sm:mt-6 lg:grid-cols-12 lg:gap-10">
            {featuredItems.slice(0, 1).map((item) => (
              <article key={item.id} data-dish-card className="min-w-0 lg:col-span-7">
                <button
                  type="button"
                  onClick={() => openDish(item)}
                  aria-label={`View photo of ${item.name}`}
                  className="block w-full"
                >
                  <PlatePhoto
                    src={item.image_url}
                    alt={item.name}
                    dishId={item.id}
                    className="aspect-[4/3] w-full rounded-3xl sm:aspect-[16/10]"
                  />
                </button>
                <div className="mt-3 flex items-start justify-between gap-4 sm:mt-4">
                  <div className="min-w-0">
                    <h3 className="font-display text-xl leading-tight text-bark-900 sm:text-2xl">
                      {item.name}
                    </h3>
                    <p className="mt-1 max-w-prose text-sm leading-relaxed text-bark-500">
                      {item.description}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-lg font-bold tabular-nums text-brand-600">
                      {formatCAD(item.price_cents)}
                    </p>
                    <button
                      type="button"
                      onClick={() => handleItemClick(item)}
                      aria-label={`Order Now: ${item.name}`}
                      className="mt-1.5 min-h-[44px] rounded-xl bg-brand-500 px-5 text-sm font-bold text-white transition hover:bg-brand-700 active:scale-[0.98]"
                    >
                      Order Now
                    </button>
                  </div>
                </div>
              </article>
            ))}
            <ul className="flex min-w-0 flex-col divide-y divide-line border-y border-line lg:col-span-5">
              {featuredItems.slice(1, 4).map((item) => (
                <li
                  key={item.id}
                  data-dish-card
                  className="grid flex-1 grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-4 py-4 sm:grid-cols-[10rem_minmax(0,1fr)]"
                >
                  <button
                    type="button"
                    onClick={() => openDish(item)}
                    aria-label={`View photo of ${item.name}`}
                  >
                    <PlatePhoto
                      src={item.image_url}
                      alt={item.name}
                      dishId={item.id}
                      className="aspect-[4/3] w-full rounded-2xl"
                    />
                  </button>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold leading-snug text-bark-900">{item.name}</h3>
                    <p className="mt-0.5 text-[13px] leading-snug text-bark-500">
                      {item.description}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <p className="font-bold tabular-nums text-brand-600">
                        {formatCAD(item.price_cents)}
                      </p>
                      <button
                        type="button"
                        onClick={() => handleItemClick(item)}
                        aria-label={`Order Now: ${item.name}`}
                        className="min-h-[40px] shrink-0 rounded-xl bg-brand-500 px-4 text-xs font-bold text-white transition hover:bg-brand-700 active:scale-[0.98]"
                      >
                        Order Now
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* LOYALTY, for guests who have not ordered from this device yet */}
      {!visit && stamps && (
        <section className="mx-auto grid w-full max-w-7xl items-center gap-4 px-3.5 pb-6 sm:px-6 sm:pb-10 lg:grid-cols-12 lg:gap-10">
          <div className="min-w-0 lg:col-span-6">
            <h2 className="font-display text-xl leading-tight text-bark-900 sm:text-3xl">
              Every order earns a stamp
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-bark-500">
              No app and no card to carry. Use the same phone number each time and we keep count for
              you.
            </p>
            <button
              type="button"
              onClick={() => {
                setLoyaltySuccess(false);
                setLoyaltyError('');
                setLoyaltyModalOpen(true);
              }}
              className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-brand-500/40 bg-white px-4 text-sm font-bold text-brand-600 transition hover:border-brand-500"
            >
              <Gift className="h-4 w-4" />
              Join for member offers
            </button>
          </div>
          <StampCard stamps={stamps} className="min-w-0 lg:col-span-6" />
        </section>
      )}

      {/* MAIN INTERACTIVE ORDERING MENU + STICKY ORDER BAG */}
      <main id="menu" className="mx-auto w-full max-w-7xl px-3.5 pt-3 pb-14 sm:px-6 sm:pt-4">
        {!isSupabaseConfigured ? (
          <div className="mx-auto max-w-xl rounded-2xl border border-brand-500/40 bg-white p-6 text-sm text-bark-900">
            <h3 className="font-display text-lg font-bold">Supabase Environment Variables Missing</h3>
            <p className="mt-2 text-bark-500">
              Add <code className="font-mono text-brand-600">VITE_SUPABASE_URL</code> and{' '}
              <code className="font-mono text-brand-600">VITE_SUPABASE_ANON_KEY</code> in{' '}
              the hosting settings, then redeploy.
            </p>
          </div>
        ) : loading ? (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="min-w-0 space-y-4 lg:col-span-8">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-36 animate-pulse rounded-2xl bg-white" />
              ))}
            </div>
            <div className="hidden h-96 animate-pulse rounded-2xl bg-white lg:col-span-4 lg:block" />
          </div>
        ) : (
          <div className="grid items-start gap-8 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-8">
              <MenuSection
                items={filteredItems}
                dietaryTags={['V', 'GF'].filter((tag) =>
                  menuItems.some((m) => (m.dietary_tags || []).includes(tag))
                )}
                categories={categories}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                dietaryFilter={dietaryFilter}
                onDietaryChange={setDietaryFilter}
                cartQuantityByItemId={cartQuantityByItemId}
                onItemClick={handleItemClick}
                onInspectItem={(item) => openDish(item)}
              />
            </div>

            <aside className="hidden min-w-0 lg:sticky lg:top-[76px] lg:col-span-4 lg:block">
              <OrderPanel
                settings={settings}
                store={store}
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
              pairings={pairings}
              onAddItem={handleItemClick}
              onEditLine={(line) => openDish(line.item, line)}
              rememberMe={rememberMe}
              onRememberMeChange={setRememberMe}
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
      <section id="story" className="border-t border-line bg-honey-50">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-5">
            <div className="overflow-hidden rounded-3xl border border-line bg-cream-50 shadow-2xl">
              <img
                src="/images/schnitzelz/founder-jack.webp"
                alt="Founder Mr. Jack Niemann in Schnitzelz apron"
                className="aspect-[4/3] w-full object-cover object-top"
              />
              <div className="border-t border-line bg-white px-5 py-3 text-center">
                <p className="text-sm text-bark-500">
                  In loving memory of our founder
                </p>
                <p className="font-display text-lg font-bold text-brand-600">
                  Mr. Jack Niemann
                </p>
              </div>
            </div>
          </div>

          <div className="min-w-0 space-y-4 lg:col-span-7">
            <h2 className="font-display text-3xl font-bold text-bark-900 sm:text-4xl">
              A Fraser Valley favourite, right here in Abbotsford
            </h2>
            <blockquote className="border-l-2 border-brand-500 pl-4 font-display text-lg italic text-bark-900">
              &ldquo;We pride ourselves in providing fresh, wholesome, quality meals at reasonable
              prices every day to our valued customers.&rdquo;
            </blockquote>
            <p className="text-sm leading-relaxed text-bark-500">
              Inspired by traditional Bavarian schnitzel houses, every cutlet is hand-pounded,
              breaded to crisp perfection, and paired with rich house-made Hunter, Madagascar
              Peppercorn, or Béarnaise sauces—plus classic 4-bean salad, coleslaw, and crunchy
              coated fries.
            </p>
            <div className="pt-2 flex flex-wrap gap-3">
              <a
                href="#menu"
                className="inline-flex items-center gap-2 rounded-xl bg-brand-500 px-5 py-2.5 text-xs font-bold text-white hover:bg-brand-700"
              >
                <UtensilsCrossed className="h-4 w-4" />
                Order direct, no third-party fees
              </a>
              <a
                href={telHref}
                className="inline-flex items-center gap-2 rounded-xl border border-line px-5 py-2.5 text-xs font-bold text-bark-900 hover:border-brand-500"
              >
                <Phone className="h-4 w-4 text-brand-600" />
                {displayPhone}
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* HOURS, LOCATION & FOOTER */}
      <div className="gingham h-4 w-full" />
      <footer id="hours" className="bg-brand-700 py-12">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 md:grid-cols-3">
          <div>
            <img
              src="/images/schnitzelz/wordmark-bold.png"
              alt="Schnitzelz"
              className="h-12 w-auto brightness-0 invert"
            />
            <p className="mt-3 text-xs leading-relaxed text-white/85">
              {settings?.address || '4-33324 South Fraser Way, Abbotsford, BC V2S 2B4'}
            </p>
            <a
              href={telHref}
              className="mt-2 inline-flex items-center gap-1.5 text-sm font-bold text-honey-300 hover:underline"
            >
              <Phone className="h-4 w-4" />
              {displayPhone}
            </a>
          </div>

          <div className="text-xs text-white/85">
            <h3 className="font-display text-base font-bold text-white">Opening Hours</h3>
            <ul className="mt-2.5 space-y-1.5">
              {formatHoursList(settings?.opening_hours).map((row) => (
                <li key={row.days} className="flex justify-between border-b border-white/20 pb-1">
                  <span>{row.days}</span>
                  <span className="font-semibold text-white">{row.hours}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2.5">
              Breakfast: {formatDays(categoryDays(categorySchedules, BREAKFAST_CATEGORY))}
            </p>
          </div>

          <div className="flex flex-col justify-between text-xs text-white/85">
            <div>
              <h3 className="font-display text-base font-bold text-white">Direct Ordering</h3>
              <p className="mt-2">
                Pickup · Dine-In · Delivery · Cash or Card · {settings?.tax_label || 'GST (5%)'}
              </p>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-white/20 pt-3">
              <span>&copy; {new Date().getFullYear()} Schnitzelz Abbotsford</span>
              <button
                type="button"
                onClick={onNavigateAdmin}
                className="text-xs font-semibold text-white/85 underline-offset-4 hover:text-honey-300 hover:underline"
              >
                Staff / Owner Portal
              </button>
            </div>
          </div>
        </div>
      </footer>

      <p className="sr-only" role="status">
        {announcement}
      </p>

      {/* Mobile Floating Cart Bar: appears once there is something to order */}
      <div className={`${totalCount === 0 ? 'hidden' : 'sheet-in'} fixed inset-x-0 bottom-0 z-30 border-t border-line bg-cream-50 p-3 backdrop-blur-md lg:hidden`}>
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          className="flex w-full items-center justify-between rounded-2xl bg-brand-500 px-5 py-3.5 text-sm font-bold text-white shadow-lg"
        >
          <span className="inline-flex items-center gap-2">
            <span data-order-target className="inline-flex">
              <ShoppingBag className="h-4 w-4" />
            </span>
            View Order ({totalCount})
          </span>
          <span className="tabular-nums">{formatCAD(totalWithTaxCents)} CAD</span>
        </button>
      </div>

      {/* Mobile Cart Drawer */}
      {mobileCartOpen && (
        <div className="fixed inset-0 z-50 flex items-end bg-bark-900/50 backdrop-blur-sm lg:hidden">
          <div
            ref={mobileCartRef}
            role="dialog"
            aria-modal="true"
            aria-label="Checkout"
            tabIndex={-1}
            className="max-h-[92dvh] w-full overflow-y-auto overscroll-contain rounded-t-3xl border-t border-line bg-cream-50 p-3 focus:outline-none sm:p-4"
          >
            <div className="mb-3 flex items-center justify-between px-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-bark-500">
                Checkout
              </span>
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                aria-label="Close checkout and keep browsing"
                className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-bark-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <OrderPanel
              settings={settings}
              store={store}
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
              pairings={pairings}
              onAddItem={handleItemClick}
              onEditLine={(line) => openDish(line.item, line)}
              rememberMe={rememberMe}
              onRememberMeChange={setRememberMe}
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
          editing={editingLine}
          onClose={closeDish}
          onConfirm={handleDishConfirm}
        />
      )}

      {trackerOpen && (
        <OrderTrackerModal
          order={trackedOrder}
          stamps={customerPhone ? stamps : null}
          timezone={timezone}
          phone={displayPhone}
          onClose={handleCloseTracker}
          onRefresh={() => fetchTrackedOrder(trackingCredentials)}
          refreshing={refreshingOrder}
        />
      )}

      {/* Loyalty / VIP Club Sign-Up Modal */}
      {loyaltyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-bark-900/50 p-4 backdrop-blur-sm">
          <div
            ref={loyaltyRef}
            role="dialog"
            aria-modal="true"
            aria-label="Join loyalty rewards"
            tabIndex={-1}
            className="relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-line bg-white p-6 text-bark-900 shadow-2xl focus:outline-none"
          >
            <button
              type="button"
              aria-label="Close"
              onClick={() => setLoyaltyModalOpen(false)}
              className="absolute right-4 top-4 rounded-full p-2 text-bark-500 hover:bg-honey-50 hover:text-bark-900"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-honey-100 text-brand-600">
                <Gift className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-xl font-bold text-bark-900">
                  Schnitzelz Loyalty &amp; VIP Club
                </h3>
                <p className="text-xs text-bark-500">
                  Collect stamps every order &amp; get direct member promos
                </p>
              </div>
            </div>

            {loyaltySuccess ? (
              <div className="mt-5 space-y-4 rounded-2xl border border-pine-500/40 bg-pine-50 p-5 text-center">
                <CheckCircle2 className="mx-auto h-10 w-10 text-pine-600" />
                <div>
                  <p className="font-bold text-bark-900">You&apos;re in the VIP Club!</p>
                  <p className="mt-1 text-xs text-bark-500">
                    Use the same phone number at checkout anytime to automatically track loyalty
                    rewards and receive special Bavarian deals.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setLoyaltyModalOpen(false)}
                  className="w-full rounded-xl bg-brand-500 py-2.5 text-xs font-bold text-white hover:bg-brand-700"
                >
                  Browse Menu &amp; Order
                </button>
              </div>
            ) : (
              <form onSubmit={handleJoinLoyalty} className="mt-5 space-y-3">
                <label className="block text-xs font-semibold text-bark-900">
                  Full name
                  <input
                    type="text"
                    required
                    autoComplete="name"
                    value={loyaltyForm.name}
                    onChange={(e) => setLoyaltyForm({ ...loyaltyForm, name: e.target.value })}
                    className={FIELD}
                  />
                </label>
                <label className="block text-xs font-semibold text-bark-900">
                  Mobile phone (tracks your stamps)
                  <input
                    type="tel"
                    required
                    autoComplete="tel"
                    value={loyaltyForm.phone}
                    onChange={(e) => setLoyaltyForm({ ...loyaltyForm, phone: e.target.value })}
                    className={FIELD}
                  />
                </label>
                <label className="block text-xs font-semibold text-bark-900">
                  Email (we send offers here)
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={loyaltyForm.email}
                    onChange={(e) => setLoyaltyForm({ ...loyaltyForm, email: e.target.value })}
                    className={FIELD}
                  />
                </label>
                <label className="block text-xs font-semibold text-bark-900">
                  Birthday (optional)
                  <input
                    type="text"
                    autoComplete="off"
                    value={loyaltyForm.birthday}
                    onChange={(e) => setLoyaltyForm({ ...loyaltyForm, birthday: e.target.value })}
                    placeholder="e.g. May 14"
                    className={FIELD}
                  />
                </label>

                {loyaltyError && (
                  <p className="rounded-xl border border-crimson/40 bg-crimson/10 p-2.5 text-xs text-red-700">
                    {loyaltyError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loyaltyBusy}
                  className="w-full rounded-xl bg-brand-500 py-3 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-60"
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
