import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, AlertCircle, Send } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatCAD, formatGloriaDateTime } from '../../lib/format';
import { callPromotions } from '../../lib/promotions';
import AdminEmailSetupDialog from './AdminEmailSetupDialog';

const AUDIENCES = [
  { id: 'all', label: 'Everyone', pick: (list) => list },
  { id: 'first_time', label: 'Ordered once', pick: (list) => list.filter((c) => c.is_first_time) },
  {
    id: 'repeat',
    label: 'Regulars (2+ orders)',
    pick: (list) => list.filter((c) => Number(c.order_count || 0) >= 2),
  },
  { id: 'top_20', label: 'Top 20 spenders', pick: (list) => list.slice(0, 20) },
  { id: 'top_100', label: 'Top 100 spenders', pick: (list) => list.slice(0, 100) },
];

// The email already opens with "Hi <first name>,", so messages start after the greeting.
const TEMPLATES = [
  {
    id: 'weekend',
    label: 'Weekend special',
    subject: 'Craving schnitzel this weekend?',
    body: 'Order direct from Schnitzelz for pickup, dine-in or delivery in Abbotsford, and skip the delivery app markups.\n\nBrowse the full menu and pick your sides and gravies below.',
  },
  {
    id: 'loyalty',
    label: 'Loyalty reminder',
    subject: 'You are earning free rewards at Schnitzelz',
    body: 'Every order you place with your phone number counts toward a free reward.\n\nYour next order takes less than a minute.',
  },
  {
    id: 'winback',
    label: 'We miss you',
    subject: 'We miss you at Schnitzelz!',
    body: 'It has been a little while since your last order.\n\nStop by 4-33324 South Fraser Way, or order online and we will have it ready for you.',
  },
];

const AUDIENCE_NAMES = {
  ...Object.fromEntries(AUDIENCES.map((a) => [a.id, a.label])),
  test: 'Test',
};

const card = 'rounded-2xl border border-stone-200 bg-white p-5 shadow-sm';
const inputClass =
  'mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm text-ink focus:border-gloria-500 focus:outline-none';
const people = (n) => `${n} customer${n === 1 ? '' : 's'}`;

export default function AdminPromotionsTab({ settings, defaultAudience = 'all' }) {
  const tz = settings?.timezone || 'America/Vancouver';
  const restaurantName = settings?.name || 'Schnitzelz';

  const [customers, setCustomers] = useState([]);
  const [offers, setOffers] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [integration, setIntegration] = useState({ configured: false, provider: 'none' });
  const [loading, setLoading] = useState(true);

  const [audience, setAudience] = useState(defaultAudience);
  const [excluded, setExcluded] = useState([]);
  const [subject, setSubject] = useState(TEMPLATES[0].subject);
  const [bodyText, setBodyText] = useState(TEMPLATES[0].body);
  const [promoCode, setPromoCode] = useState('');
  const [testEmail, setTestEmail] = useState('');

  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setAudience(defaultAudience);
    setExcluded([]);
  }, [defaultAudience]);

  const loadData = useCallback(async () => {
    if (!supabase) return;
    const [custRes, offersRes, campRes, status] = await Promise.all([
      supabase.rpc('get_admin_customers', { p_start_date: null, p_end_date: null }),
      supabase.from('offers').select('*').eq('is_active', true).order('priority', { ascending: true }),
      supabase
        .from('promotion_campaigns')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(25),
      callPromotions({ action: 'get_integration_status' }),
    ]);
    if (!custRes.error) setCustomers(custRes.data?.customers || []);
    if (!offersRes.error) setOffers(offersRes.data || []);
    if (!campRes.error) setCampaigns(campRes.data || []);
    if (!status.error) setIntegration(status);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Customers who can be emailed, biggest spenders first
  const reachable = useMemo(
    () =>
      customers
        .filter((c) => c.customer_email?.includes('@') && c.marketing_opt_in !== false)
        .sort(
          (a, b) =>
            Number(b.total_spent_cents || 0) - Number(a.total_spent_cents || 0) ||
            Number(b.order_count || 0) - Number(a.order_count || 0)
        ),
    [customers]
  );
  const candidates = (AUDIENCES.find((a) => a.id === audience) || AUDIENCES[0]).pick(reachable);
  const recipients = candidates.filter((c) => !excluded.includes(c.customer_email));
  const codeOffers = offers.filter((o) => o.activation_mode === 'code' && o.promo_code);
  const ready = subject.trim() && bodyText.trim() && recipients.length > 0;

  const send = async (isTest) => {
    setConfirming(false);
    setResult(null);
    if (isTest && !testEmail.includes('@')) {
      setResult({ ok: false, message: 'Type your email address first.' });
      return;
    }
    setSending(true);
    const reply = await callPromotions({
      action: 'send_campaign',
      is_test: isTest,
      audience_segment: audience,
      subject: subject.trim(),
      headline: subject.trim(),
      body_text: bodyText.trim(),
      promo_code: promoCode || null,
      cta_label: 'Order Now',
      cta_url: window.location.origin,
      recipients: isTest
        ? [{ email: testEmail.trim(), name: 'Owner Test' }]
        : recipients.map((c) => ({ email: c.customer_email, name: c.customer_name || 'Guest' })),
    });
    setSending(false);

    if (reply.error || !reply.ok) {
      setResult({ ok: false, message: reply.error || `Not sent. ${reply.first_error || ''}` });
    } else if (reply.failed_count > 0) {
      setResult({
        ok: false,
        message: `Sent to ${reply.sent_count} of ${reply.recipient_count}. ${reply.failed_count} failed: ${reply.first_error || 'unknown reason'}`,
      });
    } else {
      setResult({
        ok: true,
        message: isTest ? `Test sent to ${testEmail.trim()}.` : `Sent to ${people(reply.sent_count)}.`,
      });
    }
    loadData();
  };

  const openMailApp = async () => {
    const plainBody = `${bodyText.replace(/\{\{\s*(first_)?name\s*\}\}/gi, 'there')}${
      promoCode ? `\n\nPromo code: ${promoCode}` : ''
    }\n\nOrder online: ${window.location.origin}\n${restaurantName}`;
    const emails = recipients.map((c) => c.customer_email);
    window.open(
      `mailto:?bcc=${encodeURIComponent(emails.join(','))}&subject=${encodeURIComponent(
        subject
      )}&body=${encodeURIComponent(plainBody)}`,
      '_blank'
    );
    await supabase.from('promotion_campaigns').insert({
      subject: subject.trim(),
      headline: subject.trim(),
      body_text: bodyText.trim(),
      promo_code: promoCode || null,
      audience_segment: audience,
      recipient_count: emails.length,
      sent_count: 0,
      failed_count: 0,
      delivery_mode: 'mailto_draft',
      status: 'opened_in_mail_app',
    });
    loadData();
  };

  const primaryClass =
    'inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gloria-700 px-5 py-3 text-sm font-bold text-white hover:bg-ink disabled:opacity-50';

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          <section className={card}>
            <h2 className="font-bold text-ink">1. Who gets it?</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {AUDIENCES.map((a) => {
                const active = audience === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setAudience(a.id);
                      setExcluded([]);
                      setConfirming(false);
                    }}
                    className={`rounded-xl border px-3.5 py-2 text-sm font-semibold ${
                      active
                        ? 'border-gloria-500 bg-gloria-50 text-gloria-700'
                        : 'border-stone-200 text-stone-600 hover:border-stone-400'
                    }`}
                  >
                    {a.label} <span className="tabular-nums">({a.pick(reachable).length})</span>
                  </button>
                );
              })}
            </div>
            {!loading && candidates.length === 0 ? (
              <p className="mt-3 text-sm text-muted">
                No customers with an email address here yet. They appear when customers give their
                email at checkout or join the loyalty club.
              </p>
            ) : (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-semibold text-gloria-700">
                  See or change the {people(recipients.length)}
                </summary>
                <ul className="mt-2 max-h-56 divide-y divide-stone-100 overflow-y-auto rounded-xl border border-stone-200 px-3">
                  {candidates.map((c) => {
                    const included = !excluded.includes(c.customer_email);
                    return (
                      <li key={c.phone_key}>
                        <label className="flex cursor-pointer items-center gap-2.5 py-2 text-sm">
                          <input
                            type="checkbox"
                            checked={included}
                            onChange={() =>
                              setExcluded((prev) =>
                                included
                                  ? [...prev, c.customer_email]
                                  : prev.filter((x) => x !== c.customer_email)
                              )
                            }
                            className="h-4 w-4 rounded text-gloria-500"
                          />
                          <span className="min-w-0 flex-1 truncate text-ink">
                            {c.customer_name}{' '}
                            <span className="text-muted">{c.customer_email}</span>
                          </span>
                          <span className="tabular-nums text-muted">
                            {formatCAD(c.total_spent_cents)}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </details>
            )}
          </section>

          <section className={`${card} space-y-4`}>
            <div>
              <h2 className="font-bold text-ink">2. What does it say?</h2>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted">Start from:</span>
                {TEMPLATES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSubject(t.subject);
                      setBodyText(t.body);
                    }}
                    className="rounded-lg border border-stone-200 px-3 py-1.5 font-semibold text-stone-600 hover:border-stone-400"
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <label className="block text-sm font-semibold text-ink">
              Subject
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block text-sm font-semibold text-ink">
              Message
              <textarea
                rows={6}
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                className={`${inputClass} font-normal leading-relaxed`}
              />
            </label>
            {codeOffers.length > 0 && (
              <label className="block text-sm font-semibold text-ink">
                Include a promo code
                <select
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                  className={inputClass}
                >
                  <option value="">No code</option>
                  {codeOffers.map((o) => (
                    <option key={o.id} value={o.promo_code}>
                      {o.promo_code}: {o.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </section>

          <section className={`${card} space-y-4`}>
            <h2 className="font-bold text-ink">3. Send it</h2>

            {result && (
              <p
                role="status"
                className={`flex items-start gap-2 rounded-xl p-3 text-sm font-semibold ${
                  result.ok ? 'bg-pine-50 text-pine-700' : 'bg-red-50 text-red-700'
                }`}
              >
                {result.ok ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                {result.message}
              </p>
            )}

            {loading ? (
              <p className="text-sm text-muted">Loading...</p>
            ) : integration.configured ? (
              <>
                {confirming ? (
                  <div className="rounded-xl border border-gloria-500 bg-gloria-50 p-4">
                    <p className="text-sm font-semibold text-ink">
                      Send &ldquo;{subject.trim()}&rdquo; to {people(recipients.length)} now? You
                      cannot take it back.
                    </p>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => send(false)}
                        className="rounded-xl bg-gloria-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-ink"
                      >
                        Yes, send
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirming(false)}
                        className="rounded-xl border border-stone-300 bg-white px-5 py-2.5 text-sm font-semibold text-ink"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={sending || !ready}
                    onClick={() => {
                      setResult(null);
                      setConfirming(true);
                    }}
                    className={primaryClass}
                  >
                    <Send className="h-4 w-4" />
                    {sending ? 'Sending...' : `Send to ${people(recipients.length)}`}
                  </button>
                )}
                <div className="flex gap-2">
                  <input
                    type="email"
                    aria-label="Your email for a test"
                    value={testEmail}
                    onChange={(e) => setTestEmail(e.target.value)}
                    placeholder="Your email"
                    className="min-w-0 flex-1 rounded-xl border border-stone-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    disabled={sending || !subject.trim() || !bodyText.trim()}
                    onClick={() => send(true)}
                    className="shrink-0 rounded-xl border border-stone-300 px-4 py-2 text-sm font-semibold text-ink hover:bg-stone-50 disabled:opacity-50"
                  >
                    Send me a test
                  </button>
                </div>
              </>
            ) : (
              <>
                <button type="button" onClick={() => setSetupOpen(true)} className={primaryClass}>
                  Connect email sending
                </button>
                <p className="text-sm text-muted">
                  A one-time setup, then you can send from this page. Until then, use your own email
                  app below.
                </p>
              </>
            )}

            <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-stone-100 pt-3 text-sm font-semibold text-gloria-700">
              <button
                type="button"
                disabled={!ready}
                onClick={openMailApp}
                className="hover:underline disabled:opacity-50"
              >
                Open in my email app
              </button>
              <button
                type="button"
                disabled={recipients.length === 0}
                onClick={() => {
                  navigator.clipboard?.writeText(recipients.map((c) => c.customer_email).join(', '));
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="hover:underline disabled:opacity-50"
              >
                {copied ? 'Copied' : 'Copy email addresses'}
              </button>
              {integration.configured && (
                <button type="button" onClick={() => setSetupOpen(true)} className="hover:underline">
                  Email settings
                </button>
              )}
            </div>
          </section>
        </div>

        <aside className="lg:col-span-5">
          <div className="lg:sticky lg:top-20">
            <h2 className="mb-2 text-sm font-bold text-ink">What customers see</h2>
            {/* Keep in step with buildPromotionHtml in supabase/functions/send-promotion */}
            <div className="overflow-hidden rounded-2xl border border-line bg-white text-bark-900 shadow-sm">
              <div className="bg-brand-700 px-5 py-4 text-center text-white">
                <p className="text-lg font-extrabold">{restaurantName}</p>
                <p className="text-xs font-semibold text-honey-300">Bavarian Kitchen</p>
              </div>
              <div className="space-y-3 p-5">
                <p className="text-sm text-bark-500">Hi Sarah,</p>
                <p className="text-xl font-extrabold leading-snug text-brand-600">
                  {subject || 'Your subject'}
                </p>
                <p className="whitespace-pre-line text-sm leading-relaxed">
                  {bodyText.replace(/\{\{\s*(first_)?name\s*\}\}/gi, 'Sarah')}
                </p>
                {promoCode && (
                  <div className="rounded-xl border border-dashed border-brand-500 bg-honey-50 p-3 text-center">
                    <p className="text-xs text-bark-500">Use this code at checkout</p>
                    <p className="font-mono text-lg font-bold text-brand-600">{promoCode}</p>
                  </div>
                )}
                <p className="pt-2 text-center">
                  <span className="inline-block rounded-xl bg-brand-500 px-6 py-2.5 text-sm font-bold text-white">
                    Order Now
                  </span>
                </p>
              </div>
              <p className="border-t border-line bg-cream-50 px-4 py-3 text-center text-xs text-bark-500">
                {settings?.address} · {settings?.phone}
              </p>
            </div>
          </div>
        </aside>
      </div>

      {campaigns.length > 0 && (
        <details className={card}>
          <summary className="cursor-pointer text-sm font-bold text-ink">
            Emails sent before ({campaigns.length})
          </summary>
          <ul className="mt-3 divide-y divide-stone-100 text-sm">
            {campaigns.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span>
                  <span className="font-semibold text-ink">{c.subject}</span>{' '}
                  <span className="text-muted">
                    {formatGloriaDateTime(c.created_at, tz)} ·{' '}
                    {AUDIENCE_NAMES[c.audience_segment] || c.audience_segment}
                    {c.promo_code ? ` · ${c.promo_code}` : ''}
                  </span>
                </span>
                <span
                  className={c.failed_count > 0 ? 'font-semibold text-red-600' : 'text-stone-600'}
                >
                  {c.delivery_mode === 'mailto_draft'
                    ? `Opened in email app (${c.recipient_count})`
                    : `Sent to ${c.sent_count} of ${c.recipient_count}`}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {setupOpen && (
        <AdminEmailSetupDialog
          integration={integration}
          restaurantName={restaurantName}
          onClose={() => setSetupOpen(false)}
          onSaved={() => {
            setSetupOpen(false);
            loadData();
          }}
        />
      )}
    </div>
  );
}
