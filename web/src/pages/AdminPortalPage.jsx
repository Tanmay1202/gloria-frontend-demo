import React, { useEffect, useRef, useState } from 'react';
import {
  ClipboardList,
  BarChart3,
  Users,
  Gift,
  UtensilsCrossed,
  Settings,
  QrCode,
  Volume2,
  VolumeX,
  LogOut,
  ArrowLeft,
  Menu,
  X,
  BellRing,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { webOrderBell } from '../lib/webSound';
import { mergeOrders, syncSince } from '../lib/orders';
import AdminOrdersTab from '../components/admin/AdminOrdersTab';
import AdminReportsTab from '../components/admin/AdminReportsTab';
import AdminCustomersTab from '../components/admin/AdminCustomersTab';
import AdminOffersTab from '../components/admin/AdminOffersTab';
import AdminPromotionsTab from '../components/admin/AdminPromotionsTab';
import AdminMenuTab from '../components/admin/AdminMenuTab';
import AdminSettingsTab from '../components/admin/AdminSettingsTab';
import AdminWebsiteQrTab from '../components/admin/AdminWebsiteQrTab';

const NAV_ITEMS = [
  { id: 'orders', label: 'Live Orders', icon: ClipboardList },
  { id: 'reports', label: 'Reports & Charts', icon: BarChart3 },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'offers', label: 'Offers & Promotions', icon: Gift },
  { id: 'menu', label: 'Menu & Add-ons', icon: UtensilsCrossed },
  { id: 'settings', label: 'Settings & Hours', icon: Settings },
  { id: 'website', label: 'Website & QR', icon: QrCode },
];

export default function AdminPortalPage({ onNavigateStorefront }) {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);

  // Login form
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  // Portal state
  const [activeNav, setActiveNav] = useState('orders');
  const [promoAudiencePreset, setPromoAudiencePreset] = useState('all');
  const [offersView, setOffersView] = useState('offers'); // 'offers' | 'email'
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [orders, setOrders] = useState([]);
  const [settings, setSettings] = useState(null);
  const [menuItems, setMenuItems] = useState([]);
  const [addonGroups, setAddonGroups] = useState([]);
  const [addonOptions, setAddonOptions] = useState([]);
  const [categorySchedules, setCategorySchedules] = useState([]);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [mutedOrderIds, setMutedOrderIds] = useState([]);
  const [autoRedirectToAll, setAutoRedirectToAll] = useState(true);
  const [actionBusyId, setActionBusyId] = useState(null);
  const [liveStatus, setLiveStatus] = useState('connecting');
  const [actionError, setActionError] = useState('');
  const [offline, setOffline] = useState(false);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const ordersRef = useRef([]);
  ordersRef.current = orders;

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data?.session || null);
      setAuthReady(true);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => subscription.unsubscribe();
  }, []);

  const loadAdminData = async () => {
    if (!supabase || !session) return;
    const [ordersRes, settingsRes, menuRes, groupsRes, optionsRes, schedulesRes] = await Promise.all([
      supabase.from('orders').select('*').order('created_at', { ascending: false }).limit(120),
      supabase.from('restaurant_settings').select('*').eq('id', 1).single(),
      supabase.from('menu_items').select('*').order('sort_order', { ascending: true }),
      supabase.from('addon_groups').select('*').order('sort_order', { ascending: true }),
      supabase.from('addon_options').select('*').order('sort_order', { ascending: true }),
      supabase.from('menu_category_schedules').select('category, available_days'),
    ]);
    setOffline(Boolean(ordersRes.error));
    if (!ordersRes.error && ordersRes.data) setOrders((prev) => mergeOrders(prev, ordersRes.data));
    if (!settingsRes.error && settingsRes.data) setSettings(settingsRes.data);
    if (!menuRes.error && menuRes.data) setMenuItems(menuRes.data);
    if (!groupsRes.error && groupsRes.data) setAddonGroups(groupsRes.data);
    if (!optionsRes.error && optionsRes.data) setAddonOptions(optionsRes.data);
    if (!schedulesRes.error && schedulesRes.data) setCategorySchedules(schedulesRes.data);
  };

  // Asks only for orders that changed since the last check, which keeps the free data allowance safe
  const failedSyncsRef = useRef(0);
  const syncOrders = async () => {
    const since = syncSince(ordersRef.current);
    let query = supabase.from('orders').select('*').order('updated_at', { ascending: true }).limit(200);
    if (since) query = query.gte('updated_at', since);
    const { data, error } = await query;
    failedSyncsRef.current = error ? failedSyncsRef.current + 1 : 0;
    setOffline(failedSyncsRef.current >= 2);
    if (!error && data) setOrders((prev) => mergeOrders(prev, data));
  };

  useEffect(() => {
    if (!supabase || !session) return;
    loadAdminData();

    const channel = supabase
      .channel('admin-portal-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        (payload) => {
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            setOrders((prev) => mergeOrders(prev, [payload.new]));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'restaurant_settings', filter: 'id=eq.1' },
        (payload) => {
          if (payload.new) setSettings(payload.new);
        }
      )
      .subscribe((status) => {
        setLiveStatus(status === 'SUBSCRIBED' ? 'live' : 'syncing');
      });

    // Safety net in case the live connection misses something
    let lastFullLoad = Date.now();
    const timer = setInterval(syncOrders, 20000);
    const onVisible = () => {
      if (document.hidden) return;
      if (Date.now() - lastFullLoad > 300000) {
        lastFullLoad = Date.now();
        loadAdminData();
      } else {
        syncOrders();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      supabase.removeChannel(channel);
    };
  }, [session?.user?.id]);

  // Web Audio ring when pending unmuted orders exist
  const pendingUnmutedCount = orders.filter(
    (o) => o.status === 'pending' && !mutedOrderIds.includes(o.id)
  ).length;

  useEffect(() => {
    if (session && soundEnabled && pendingUnmutedCount > 0) {
      webOrderBell.startLoop();
    } else {
      webOrderBell.stopLoop();
    }
    return () => webOrderBell.stopLoop();
  }, [session, soundEnabled, pendingUnmutedCount]);

  useEffect(() => {
    if (!session) return undefined;
    const check = () => setSoundBlocked(webOrderBell.isBlocked());
    check();
    const timer = setInterval(check, 3000);
    const unlock = () => {
      webOrderBell.ensureContext();
      setTimeout(check, 200);
    };
    document.addEventListener('pointerdown', unlock);
    return () => {
      clearInterval(timer);
      document.removeEventListener('pointerdown', unlock);
    };
  }, [session]);

  // Scrolling the page over a selected number box must not change a price
  useEffect(() => {
    const onWheel = () => {
      if (document.activeElement?.type === 'number') document.activeElement.blur();
    };
    document.addEventListener('wheel', onWheel, { passive: true });
    return () => document.removeEventListener('wheel', onWheel);
  }, []);

  const waitingCount = orders.filter((o) => o.status === 'pending').length;
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\) New order.*? · /, '');
    document.title = waitingCount > 0 ? `(${waitingCount}) New order${waitingCount > 1 ? 's' : ''} · ${base}` : base;
    return () => {
      document.title = base;
    };
  }, [waitingCount]);

  const handleSignIn = async (e) => {
    e.preventDefault();
    if (!supabase) return;
    setSigningIn(true);
    setAuthError('');
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setSigningIn(false);
    if (error) setAuthError(error.message);
  };

  const updateOrder = async (orderId, patch) => {
    setActionBusyId(orderId);
    const { data, error } = await supabase
      .from('orders')
      .update(patch)
      .eq('id', orderId)
      .select()
      .single();
    setActionBusyId(null);
    if (error || !data) {
      const code = ordersRef.current.find((o) => o.id === orderId)?.order_code;
      setActionError(`Order #${code || ''} was not updated. Check the internet connection and try again.`);
      return;
    }
    setActionError('');
    setOrders((prev) => mergeOrders(prev, [data]));
  };

  const toggleOpenPaused = async () => {
    if (!settings) return;
    const next = !settings.is_accepting_orders;
    setSettings((s) => ({ ...s, is_accepting_orders: next }));
    const { data, error } = await supabase
      .from('restaurant_settings')
      .update({ is_accepting_orders: next })
      .eq('id', 1)
      .select()
      .single();
    if (error || !data) {
      setSettings((s) => ({ ...s, is_accepting_orders: !next }));
      setActionError(`Online orders are still ${next ? 'paused' : 'open'}. The change was not saved, please try again.`);
      return;
    }
    setActionError('');
    setSettings(data);
  };

  if (!isSupabaseConfigured) {
    return (
      <div className="admin-portal flex min-h-screen items-center justify-center bg-stone-50 p-6 text-ink">
        <div className="max-w-md rounded-2xl border border-amber-200 bg-white p-6 text-sm shadow-sm">
          <h2 className="text-lg font-bold text-ink">Missing Supabase Environment Variables</h2>
          <p className="mt-2 text-muted">
            Configure <code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
            <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> in the hosting settings first.
          </p>
        </div>
      </div>
    );
  }

  if (!authReady) {
    return (
      <div className="admin-portal flex min-h-screen items-center justify-center bg-stone-50 text-sm font-medium text-muted">
        Loading Owner Portal...
      </div>
    );
  }

  if (!session) {
    return (
      <div className="admin-portal flex min-h-screen items-center justify-center bg-stone-100 p-4 text-ink">
        <div className="w-full max-w-md rounded-3xl border border-stone-200 bg-white p-7 shadow-xl">
          <button
            type="button"
            onClick={onNavigateStorefront}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Customer Ordering
          </button>

          <div className="mt-4 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gloria-500 text-white shadow-sm">
              <BellRing className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-ink">Restaurant Owner Portal</h1>
              <p className="text-xs text-muted">Live Orders, Charts, Menu &amp; Settings</p>
            </div>
          </div>

          <form onSubmit={handleSignIn} className="mt-6 space-y-3.5">
            <div>
              <label htmlFor="owner-email" className="block text-xs font-semibold text-muted">Owner Email</label>
              <input
                id="owner-email"
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm focus:border-gloria-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="owner-password" className="block text-xs font-semibold text-muted">Password</label>
              <input
                id="owner-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter owner password"
                className="mt-1 w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm focus:border-gloria-500 focus:outline-none"
              />
            </div>

            {authError && (
              <div role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-700">{authError}</div>
            )}

            <button
              type="submit"
              disabled={signingIn}
              className="w-full rounded-xl bg-gloria-500 py-3 text-sm font-bold text-white shadow-sm hover:bg-gloria-600 disabled:opacity-60"
            >
              {signingIn ? 'Signing in...' : 'Sign In to Owner Portal'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const pendingTotal = orders.filter((o) => o.status === 'pending').length;

  return (
    <div className="admin-portal flex min-h-screen bg-[#F7F8FA] text-ink">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-stone-200 bg-white lg:flex">
        <div className="flex items-center gap-3 border-b border-stone-100 px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gloria-500 font-display text-lg font-bold text-white">
            {(settings?.name || 'S').slice(0, 1)}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-ink">{settings?.name || 'Schnitzelz'}</p>
            <p className="text-[11px] text-muted">Admin &amp; Live Orders</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveNav(item.id)}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                  active
                    ? 'bg-gloria-50 text-gloria-600'
                    : 'text-stone-600 hover:bg-stone-50 hover:text-ink'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.id === 'orders' && pendingTotal > 0 && (
                  <span className="rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-bold text-white">
                    {pendingTotal}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-stone-100 p-3">
          <button
            type="button"
            onClick={onNavigateStorefront}
            className="flex w-full items-center gap-2 rounded-xl border border-stone-200 px-3 py-2 text-xs font-semibold text-ink hover:bg-stone-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            View Customer Menu
          </button>
          <button
            type="button"
            onClick={() => supabase.auth.signOut()}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-stone-200 bg-white px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="rounded-lg p-2.5 text-ink hover:bg-stone-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate text-base font-bold text-ink sm:text-lg">
              {NAV_ITEMS.find((n) => n.id === activeNav)?.label}
            </h1>
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-1.5 py-1 text-[11px] font-bold sm:px-2.5 sm:py-0.5 ${
                liveStatus === 'live'
                  ? 'bg-pine-50 text-pine-700'
                  : 'bg-amber-50 text-amber-700'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  liveStatus === 'live' ? 'bg-pine-500' : 'bg-amber-500'
                }`}
              />
              <span className="sr-only sm:not-sr-only">
                {liveStatus === 'live' ? 'LIVE' : 'SYNCING'}
              </span>
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
            {pendingUnmutedCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  setMutedOrderIds((prev) => [
                    ...new Set([...prev, ...orders.filter((o) => o.status === 'pending').map((o) => o.id)]),
                  ])
                }
                className="rounded-xl bg-red-600 px-3 py-1.5 text-xs font-bold text-white animate-pulse"
              >
                Mute<span className="hidden sm:inline"> Ring</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                webOrderBell.ensureContext();
                if (!soundEnabled) {
                  setSoundEnabled(true);
                  webOrderBell.playChimeOnce();
                } else {
                  setSoundEnabled(false);
                }
              }}
              title={soundEnabled ? 'Browser order sound ON' : 'Browser order sound OFF'}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                soundEnabled
                  ? 'border-stone-200 bg-white text-ink'
                  : 'border-stone-200 bg-stone-100 text-muted'
              }`}
            >
              {soundEnabled ? <Volume2 className="h-4 w-4 text-pine-600" /> : <VolumeX className="h-4 w-4" />}
              <span className="hidden sm:inline">{soundEnabled ? 'Sound On' : 'Muted'}</span>
            </button>

            <button
              type="button"
              title={settings?.is_accepting_orders !== false ? 'Pause online orders' : 'Start taking orders'}
              onClick={toggleOpenPaused}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                settings?.is_accepting_orders !== false
                  ? 'bg-pine-50 text-pine-700 ring-1 ring-pine-500/30'
                  : 'bg-amber-100 text-amber-900'
              }`}
            >
              <span className="sm:hidden">
                {settings?.is_accepting_orders !== false ? 'Open' : 'Paused'}
              </span>
              <span className="hidden sm:inline">
                {settings?.is_accepting_orders !== false ? 'Taking orders' : 'Orders paused'}
              </span>
            </button>
          </div>
        </header>

        {(offline || actionError || (soundEnabled && soundBlocked)) && (
          <div className="space-y-2 px-4 pt-4 sm:px-6">
            {offline && (
              <p role="alert" className="rounded-xl bg-red-600 px-4 py-3 text-sm font-bold text-white">
                No connection. New orders may not show here until the internet is back.
              </p>
            )}
            {actionError && (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700"
              >
                <span>{actionError}</span>
                <button type="button" aria-label="Dismiss" onClick={() => setActionError('')}>
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
            {soundEnabled && soundBlocked && (
              <button
                type="button"
                onClick={() => webOrderBell.playChimeOnce()}
                className="flex w-full items-center gap-2 rounded-xl bg-amber-100 px-4 py-3 text-left text-sm font-bold text-amber-900"
              >
                <Volume2 className="h-4 w-4 shrink-0" />
                Click here to turn on the new-order bell in this browser
              </button>
            )}
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6">
          {activeNav === 'orders' && (
            <AdminOrdersTab
              orders={orders}
              settings={settings}
              onAcceptOrder={(id, mins) =>
                updateOrder(id, { status: 'preparing', estimated_minutes: mins })
              }
              onDeclineOrder={(id, reason) =>
                updateOrder(id, { status: 'cancelled', cancel_reason: reason })
              }
              onMarkReady={(id) => updateOrder(id, { status: 'ready' })}
              onCompleteOrder={(id) =>
                updateOrder(id, { status: 'completed', payment_status: 'paid' })
              }
              onMarkPrinted={(id) => updateOrder(id, { is_printed: true })}
              autoRedirectToAll={autoRedirectToAll}
              onToggleAutoRedirect={setAutoRedirectToAll}
              actionBusyId={actionBusyId}
            />
          )}

          {activeNav === 'reports' && <AdminReportsTab orders={orders} settings={settings} />}

          {activeNav === 'customers' && (
            <AdminCustomersTab
              orders={orders}
              settings={settings}
              onNavigatePromotions={(preset) => {
                setPromoAudiencePreset(preset || 'all');
                setOffersView('email');
                setActiveNav('offers');
              }}
            />
          )}

          {activeNav === 'offers' && (
            <div className="space-y-5">
              <div className="inline-flex rounded-xl border border-stone-200 bg-white p-1">
                {[
                  { id: 'offers', label: 'Offers' },
                  { id: 'email', label: 'Email customers' },
                ].map((view) => (
                  <button
                    key={view.id}
                    type="button"
                    aria-pressed={offersView === view.id}
                    onClick={() => setOffersView(view.id)}
                    className={`rounded-lg px-4 py-2 text-sm font-bold ${
                      offersView === view.id ? 'bg-ink text-white' : 'text-stone-600 hover:text-ink'
                    }`}
                  >
                    {view.label}
                  </button>
                ))}
              </div>
              {offersView === 'offers' ? (
                <AdminOffersTab menuItems={menuItems} settings={settings} />
              ) : (
                <AdminPromotionsTab settings={settings} defaultAudience={promoAudiencePreset} />
              )}
            </div>
          )}

          {activeNav === 'menu' && (
            <AdminMenuTab
              menuItems={menuItems}
              addonGroups={addonGroups}
              addonOptions={addonOptions}
              categorySchedules={categorySchedules}
              timezone={settings?.timezone || 'America/Vancouver'}
              onReloadMenu={loadAdminData}
            />
          )}

          {activeNav === 'settings' && settings && (
            <AdminSettingsTab settings={settings} onSaved={(next) => setSettings(next)} />
          )}

          {activeNav === 'website' && <AdminWebsiteQrTab settings={settings} />}
        </main>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex bg-ink/50 backdrop-blur-sm lg:hidden">
          <div className="flex w-72 flex-col bg-white p-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <span className="font-bold text-ink">{settings?.name || 'Schnitzelz'} Admin</span>
              <button type="button" aria-label="Close menu" onClick={() => setMobileMenuOpen(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="mt-3 flex-1 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold ${
                      active ? 'bg-gloria-50 text-gloria-600' : 'text-stone-600'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <button
              type="button"
              onClick={onNavigateStorefront}
              className="mt-4 rounded-xl border border-stone-200 px-3 py-2 text-xs font-semibold text-ink"
            >
              View Customer Menu
            </button>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}
    </div>
  );
}
