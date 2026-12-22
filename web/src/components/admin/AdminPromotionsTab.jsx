import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Send,
  Mail,
  Users,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Settings2,
  Copy,
  Check,
  ExternalLink,
  X,
  Tag,
  History,
  Crown,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatCAD, formatGloriaDateTime } from '../../lib/format';

const GOOGLE_APPS_SCRIPT_SNIPPET = `function doPost(e) {
  var data = JSON.parse(e.postData.contents);
  var emails = data.emails || [];
  var sent = 0;
  for (var i = 0; i < emails.length; i++) {
    var item = emails[i];
    MailApp.sendEmail({
      to: item.to,
      subject: item.subject,
      htmlBody: item.html,
      name: data.sender_name || 'Schnitzelz',
      replyTo: data.reply_to || ''
    });
    sent++;
  }
  return ContentService.createTextOutput(
    JSON.stringify({ ok: true, sent: sent })
  ).setMimeType(ContentService.MimeType.JSON);
}`;

export default function AdminPromotionsTab({ settings, defaultAudience = 'all' }) {
  const tz = settings?.timezone || 'America/Vancouver';
  const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://www.schnitzelz.ca';

  const [customers, setCustomers] = useState([]);
  const [offers, setOffers] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [integration, setIntegration] = useState({
    configured: false,
    provider: 'none',
    sender_name: settings?.name || 'Schnitzelz Abbotsford',
    sender_email: '',
    reply_to: '',
    key_preview: '',
  });
  const [loading, setLoading] = useState(true);

  // Segment selector: 'all' | 'top_20' | 'top_100' | 'first_time' | 'repeat'
  const [audienceSegment, setAudienceSegment] = useState(defaultAudience || 'all');
  const [excludedEmails, setExcludedEmails] = useState([]);
  const [showRecipientsList, setShowRecipientsList] = useState(false);

  // Composer state
  const [subject, setSubject] = useState('Fresh Bavarian Schnitzel Special — Direct From Schnitzelz!');
  const [headline, setHeadline] = useState('Weekend Bavarian Craving? Order Direct & Save!');
  const [bodyText, setBodyText] = useState(
    'Hi {{first_name}},\n\nThank you for dining with Schnitzelz in Abbotsford! This week, enjoy hand-pounded schnitzels, hunter gravy, and crispy fries made fresh to order.\n\nOrder direct on our website for Pickup or Dine-In — zero app fees, same great kitchen.'
  );
  const [promoCode, setPromoCode] = useState('');
  const [ctaLabel, setCtaLabel] = useState('Order Direct Now');
  const [testEmail, setTestEmail] = useState('');

  // Sending & Setup state
  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [setupForm, setSetupForm] = useState({
    provider: 'brevo',
    api_key_or_webhook: '',
    sender_name: settings?.name || 'Schnitzelz Abbotsford',
    sender_email: '',
    reply_to: '',
  });
  const [savingSetup, setSavingSetup] = useState(false);
  const [setupError, setSetupError] = useState('');
  const [copiedKey, setCopiedKey] = useState(null);

  useEffect(() => {
    if (defaultAudience) setAudienceSegment(defaultAudience);
  }, [defaultAudience]);

  const loadPromotionsData = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    const [custRes, offersRes, campRes, statusRes] = await Promise.all([
      supabase.rpc('get_admin_customers', { p_start_date: null, p_end_date: null }),
      supabase.from('offers').select('*').eq('is_active', true).order('priority', { ascending: true }),
      supabase.from('promotion_campaigns').select('*').order('created_at', { ascending: false }).limit(25),
      supabase.functions.invoke('send-promotion', {
        body: { action: 'get_integration_status' },
      }),
    ]);

    if (!custRes.error && custRes.data?.customers) setCustomers(custRes.data.customers);
    if (!offersRes.error && offersRes.data) setOffers(offersRes.data);
    if (!campRes.error && campRes.data) setCampaigns(campRes.data);
    if (!statusRes.error && statusRes.data) {
      setIntegration(statusRes.data);
      setSetupForm((prev) => ({
        ...prev,
        provider: statusRes.data.provider === 'none' ? 'brevo' : statusRes.data.provider,
        sender_name: statusRes.data.sender_name || settings?.name || 'Schnitzelz Abbotsford',
        sender_email: statusRes.data.sender_email || '',
        reply_to: statusRes.data.reply_to || '',
      }));
    }
    setLoading(false);
  }, [settings?.name]);

  useEffect(() => {
    loadPromotionsData();
  }, [loadPromotionsData]);

  // Opted-in customers with valid emails sorted by spend then order frequency (for Top 20 / Top 100)
  const emailableSorted = useMemo(() => {
    return customers
      .filter(
        (c) =>
          c.customer_email &&
          c.customer_email.includes('@') &&
          c.marketing_opt_in !== false
      )
      .sort(
        (a, b) =>
          Number(b.total_spent_cents || 0) - Number(a.total_spent_cents || 0) ||
          Number(b.order_count || 0) - Number(a.order_count || 0)
      );
  }, [customers]);

  const audienceCounts = useMemo(() => {
    return {
      all: emailableSorted.length,
      top_20: Math.min(20, emailableSorted.length),
      top_100: Math.min(100, emailableSorted.length),
      first_time: emailableSorted.filter((c) => c.is_first_time).length,
      repeat: emailableSorted.filter((c) => Number(c.order_count || 0) >= 2).length,
    };
  }, [emailableSorted]);

  const segmentCandidates = useMemo(() => {
    if (audienceSegment === 'top_20') return emailableSorted.slice(0, 20);
    if (audienceSegment === 'top_100') return emailableSorted.slice(0, 100);
    if (audienceSegment === 'first_time') return emailableSorted.filter((c) => c.is_first_time);
    if (audienceSegment === 'repeat')
      return emailableSorted.filter((c) => Number(c.order_count || 0) >= 2);
    return emailableSorted;
  }, [emailableSorted, audienceSegment]);

  const finalRecipients = useMemo(() => {
    return segmentCandidates.filter((c) => !excludedEmails.includes(c.customer_email));
  }, [segmentCandidates, excludedEmails]);

  const applyPreset = (key) => {
    if (key === 'weekend') {
      setSubject('This Weekend Only: Fresh Bavarian Schnitzels at Schnitzelz!');
      setHeadline('Craving Crispy Handmade Schnitzel?');
      setBodyText(
        'Hi {{first_name}},\n\nSkip delivery app markups this weekend! Order direct from Schnitzelz for hot Pickup or cozy Dine-In in Abbotsford.\n\nTap below to browse our full menu and customize your sides & gravies.'
      );
    } else if (key === 'loyalty') {
      setSubject('You Are Earning Free Rewards at Schnitzelz!');
      setHeadline('10 Orders = A Free Treat On Your 11th Visit');
      setBodyText(
        'Hi {{first_name}},\n\nJust a quick reminder: every direct order with your phone number earns a stamp toward your 10+1 Loyalty Reward!\n\nPlace your next order direct in seconds below.'
      );
    } else if (key === 'winback') {
      setSubject('We Miss You at Schnitzelz Abbotsford!');
      setHeadline('Come Back For Fresh Schnitzels & Crispy Fries');
      setBodyText(
        'Hi {{first_name}},\n\nIt has been a little while since your last order with us! Swing by 4-33324 South Fraser Way or place a quick direct pickup order online.'
      );
    }
  };

  const handleSaveIntegration = async (e) => {
    e.preventDefault();
    setSetupError('');
    setSavingSetup(true);
    const { data, error } = await supabase.functions.invoke('send-promotion', {
      body: {
        action: 'save_integration',
        ...setupForm,
      },
    });
    setSavingSetup(false);
    if (error || data?.error) {
      setSetupError(data?.error || error?.message || 'Failed to save provider');
      return;
    }
    setSetupOpen(false);
    loadPromotionsData();
  };

  const handleSendCampaign = async ({ isTest = false } = {}) => {
    setSendResult(null);
    if (isTest && !testEmail.includes('@')) {
      setSendResult({ ok: false, message: 'Enter a valid test email address first.' });
      return;
    }
    if (!isTest && finalRecipients.length === 0) {
      setSendResult({
        ok: false,
        message: 'No opted-in customer emails in this audience yet.',
      });
      return;
    }

    setSending(true);
    const recipientPayload = isTest
      ? [{ email: testEmail.trim(), name: 'Owner Test' }]
      : finalRecipients.map((c) => ({
          email: c.customer_email,
          name: c.customer_name || 'Guest',
        }));

    const { data, error } = await supabase.functions.invoke('send-promotion', {
      body: {
        action: 'send_campaign',
        is_test: isTest,
        audience_segment: audienceSegment,
        subject: subject.trim(),
        headline: headline.trim(),
        body_text: bodyText.trim(),
        promo_code: promoCode.trim() || null,
        cta_label: ctaLabel.trim() || 'Order Direct Now',
        cta_url: originUrl,
        recipients: recipientPayload,
      },
    });
    setSending(false);

    if (error || data?.needs_setup || (!data?.ok && data?.error)) {
      const errMsg = data?.error || error?.message || 'Email provider not configured.';
      setSendResult({
        ok: false,
        needsSetup: Boolean(data?.needs_setup),
        message: errMsg,
      });
      return;
    }

    setSendResult({
      ok: true,
      message: isTest
        ? `Test email sent to ${testEmail.trim()}!`
        : `Campaign sent! ${data.sent_count}/${data.recipient_count} emails delivered${
            data.failed_count > 0 ? ` (${data.failed_count} failed: ${data.first_error || ''})` : ''
          }.`,
    });
    loadPromotionsData();
  };

  const handleOpenMailtoFallback = async () => {
    const emails = finalRecipients.map((c) => c.customer_email).filter(Boolean);
    if (emails.length === 0) return;

    // Log mailto launch in campaign history for tracking
    await supabase.from('promotion_campaigns').insert({
      subject: subject.trim(),
      headline: headline.trim(),
      body_text: bodyText.trim(),
      promo_code: promoCode.trim() || null,
      audience_segment: audienceSegment,
      recipient_count: emails.length,
      sent_count: emails.length,
      failed_count: 0,
      delivery_mode: 'mailto_draft',
      status: 'opened_in_mail_app',
    });

    const plainBody = `${headline}\n\n${bodyText.replace(/\{\{\s*first_name\s*\}\}/gi, 'Friend').replace(/\{\{\s*name\s*\}\}/gi, 'Valued Guest')}${
      promoCode ? `\n\nPromo Code: ${promoCode}` : ''
    }\n\nOrder online: ${originUrl}\n${settings?.name || 'Schnitzelz'} · ${settings?.phone || '+1 604 758 2255'}`;

    const mailtoHref = `mailto:?bcc=${encodeURIComponent(emails.join(','))}&subject=${encodeURIComponent(
      subject
    )}&body=${encodeURIComponent(plainBody)}`;
    window.open(mailtoHref, '_blank');
    loadPromotionsData();
  };

  const copyText = (key, value) => {
    navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Zero-Cost Email Engine Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              integration.configured ? 'bg-pine-50 text-pine-700' : 'bg-amber-50 text-amber-700'
            }`}
          >
            <Mail className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-ink">1-Click Customer Email Promotions</h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                  integration.configured
                    ? 'bg-pine-50 text-pine-700'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {integration.configured
                  ? `Connected: ${integration.provider.toUpperCase()} ($0/mo)`
                  : 'Mailto Ready · Connect Free Sender for Auto-Send'}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-muted">
              Send rich HTML promotions in 1 click to <strong>All</strong>, <strong>Top 20</strong>,{' '}
              <strong>Top 100</strong>, or <strong>First-Time</strong> guests at{' '}
              <strong>$0 monthly cost</strong> (Brevo 300/day free, Resend 3,000/mo free, or Google Apps Script Gmail).
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setSetupOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-4 py-2 text-xs font-bold text-ink hover:bg-stone-50"
        >
          <Settings2 className="h-4 w-4 text-gloria-600" />
          {integration.configured ? 'Email Sender Settings' : 'Connect $0 Email Sender'}
        </button>
      </div>

      {/* Step 1: 1-Click Audience Selector */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-ink">1. Choose Customer Segment (1-Click)</h3>
          <button
            type="button"
            onClick={() => setShowRecipientsList((v) => !v)}
            className="text-xs font-semibold text-gloria-600 hover:underline"
          >
            {showRecipientsList ? 'Hide Recipient Preview' : `Preview ${finalRecipients.length} Recipients`}
          </button>
        </div>

        <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {[
            { id: 'all', title: 'All Customers', sub: 'Full opted-in list', count: audienceCounts.all, icon: Users },
            { id: 'top_20', title: 'Top 20 Customers', sub: 'Highest spend VIPs', count: audienceCounts.top_20, icon: Crown },
            { id: 'top_100', title: 'Top 100 Customers', sub: 'Top 100 by spend', count: audienceCounts.top_100, icon: Sparkles },
            { id: 'first_time', title: 'First-Time Guests', sub: 'Convert to 2nd order', count: audienceCounts.first_time, icon: Mail },
            { id: 'repeat', title: 'Repeat Regulars', sub: '2+ order regulars', count: audienceCounts.repeat, icon: CheckCircle2 },
          ].map((seg) => {
            const Icon = seg.icon;
            const active = audienceSegment === seg.id;
            return (
              <button
                key={seg.id}
                type="button"
                onClick={() => {
                  setAudienceSegment(seg.id);
                  setExcludedEmails([]);
                }}
                className={`flex flex-col justify-between rounded-2xl border p-3.5 text-left transition ${
                  active
                    ? 'border-gloria-500 bg-gloria-50 ring-1 ring-gloria-500/30'
                    : 'border-stone-200 bg-stone-50/60 hover:border-stone-300'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <Icon className={`h-4 w-4 ${active ? 'text-gloria-600' : 'text-stone-400'}`} />
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                      active ? 'bg-gloria-500 text-white' : 'bg-white text-ink ring-1 ring-stone-200'
                    }`}
                  >
                    {seg.count}
                  </span>
                </div>
                <div className="mt-2.5">
                  <p className="text-xs font-bold text-ink">{seg.title}</p>
                  <p className="text-[11px] text-muted">{seg.sub}</p>
                </div>
              </button>
            );
          })}
        </div>

        {showRecipientsList && (
          <div className="mt-4 max-h-52 overflow-y-auto rounded-xl border border-stone-200 bg-stone-50 p-3">
            {segmentCandidates.length === 0 ? (
              <p className="text-xs text-muted">
                No customers with email addresses in this segment yet. Collect emails via checkout or the Loyalty QR flyer in Customers tab!
              </p>
            ) : (
              <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {segmentCandidates.map((c) => {
                  const checked = !excludedEmails.includes(c.customer_email);
                  return (
                    <label
                      key={c.phone_key}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setExcludedEmails((prev) =>
                              checked
                                ? [...prev, c.customer_email]
                                : prev.filter((e) => e !== c.customer_email)
                            )
                          }
                          className="h-3.5 w-3.5 rounded text-gloria-500"
                        />
                        <span className="truncate font-medium text-ink">
                          {c.customer_name} ({c.customer_email})
                        </span>
                      </span>
                      <span className="shrink-0 font-bold tabular-nums text-muted">
                        {formatCAD(c.total_spent_cents)}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Step 2: Composer + Live Branded Email Preview */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-ink">2. Compose Email Promotion</h3>
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'weekend', label: 'Weekend Special' },
                { id: 'loyalty', label: 'Loyalty Reminder' },
                { id: 'winback', label: 'Win-Back' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className="rounded-lg border border-stone-200 px-2.5 py-1 text-[11px] font-semibold text-stone-600 hover:bg-stone-50"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-muted">Email Subject *</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm font-semibold text-ink focus:border-gloria-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-muted">Banner Headline *</label>
            <input
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm text-ink focus:border-gloria-500 focus:outline-none"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-muted">
                Attach Offer Promo Code (Optional)
              </label>
              <select
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-xs font-semibold"
              >
                <option value="">-- No Code / Mention Auto Deals --</option>
                {offers
                  .filter((o) => o.promo_code)
                  .map((o) => (
                    <option key={o.id} value={o.promo_code}>
                      {o.promo_code} — {o.title}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-muted">Or Custom Promo Code</label>
              <input
                type="text"
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                placeholder="e.g. BAVARIA10"
                className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 font-mono text-xs uppercase"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-muted">
              Message Body (supports {'{{first_name}}'} personalization) *
            </label>
            <textarea
              rows={5}
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-200 p-3 text-sm text-ink focus:border-gloria-500 focus:outline-none"
            />
          </div>

          {/* Test Send + Primary 1-Click Blast + Fallback */}
          <div className="space-y-3 border-t border-stone-100 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="email"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                placeholder="Optional: your@email.com for test"
                className="flex-1 rounded-xl border border-stone-200 px-3 py-2 text-xs"
              />
              <button
                type="button"
                disabled={sending || !testEmail}
                onClick={() => handleSendCampaign({ isTest: true })}
                className="rounded-xl border border-stone-200 px-3.5 py-2 text-xs font-semibold text-ink hover:bg-stone-50 disabled:opacity-40"
              >
                Send Test Email
              </button>
            </div>

            {sendResult && (
              <div
                className={`flex items-start gap-2 rounded-xl p-3 text-xs ${
                  sendResult.ok ? 'bg-pine-50 text-pine-700' : 'bg-red-50 text-red-700'
                }`}
              >
                {sendResult.ok ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <div className="flex-1">
                  <p className="font-semibold">{sendResult.message}</p>
                  {sendResult.needsSetup && (
                    <button
                      type="button"
                      onClick={() => setSetupOpen(true)}
                      className="mt-1 font-bold underline"
                    >
                      Configure Free Brevo / Resend / Apps Script Sender &rarr;
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={sending || loading || finalRecipients.length === 0}
                onClick={() => handleSendCampaign({ isTest: false })}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gloria-500 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-gloria-600 disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                {sending
                  ? 'Sending Emails...'
                  : `Send Promotion to ${finalRecipients.length} ${
                      audienceSegment === 'top_20'
                        ? 'Top 20'
                        : audienceSegment === 'top_100'
                          ? 'Top 100'
                          : ''
                    } Customer${finalRecipients.length === 1 ? '' : 's'}`}
              </button>

              <button
                type="button"
                disabled={finalRecipients.length === 0}
                onClick={handleOpenMailtoFallback}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 px-4 py-3 text-xs font-bold text-ink hover:bg-stone-50 disabled:opacity-40"
                title="Open your default Gmail/Mail app with BCC prefilled"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Mail App (BCC)
              </button>

              <button
                type="button"
                disabled={finalRecipients.length === 0}
                onClick={() =>
                  copyText(
                    'bcc',
                    finalRecipients.map((c) => c.customer_email).join(', ')
                  )
                }
                className="inline-flex items-center gap-1 rounded-xl border border-stone-200 px-3 py-3 text-xs font-semibold text-stone-600 hover:bg-stone-50 disabled:opacity-40"
              >
                {copiedKey === 'bcc' ? (
                  <Check className="h-3.5 w-3.5 text-pine-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                Copy Emails
              </button>
            </div>
          </div>
        </div>

        {/* Live Branded Email Preview */}
        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm lg:col-span-5">
          <h3 className="text-sm font-bold text-ink">Live Customer Email Preview</h3>
          <p className="mt-0.5 text-xs text-muted">How it looks in Gmail / Apple Mail</p>

          <div className="mt-3 overflow-hidden rounded-2xl border border-stone-300 bg-[#120C09] text-[#F6EFE6] shadow-lg">
            <div className="border-b-2 border-[#DB9423] bg-[#120C09] px-5 py-4 text-center">
              <p className="font-display text-lg font-bold">{settings?.name || 'Schnitzelz'}</p>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-[#DB9423]">
                Bavarian Kitchen · Direct Special
              </p>
            </div>
            <div className="space-y-3 bg-[#1C130E] p-5">
              <p className="text-xs text-[#C5B5A5]">Hi Sarah,</p>
              <h4 className="font-display text-lg font-bold leading-snug text-[#E8A83E]">
                {headline || 'Promotion Headline'}
              </h4>
              <p className="whitespace-pre-line text-xs leading-relaxed text-[#F6EFE6]/90">
                {bodyText.replace(/\{\{\s*first_name\s*\}\}/gi, 'Sarah').replace(/\{\{\s*name\s*\}\}/gi, 'Sarah')}
              </p>
              {promoCode && (
                <div className="rounded-xl border border-dashed border-[#DB9423] bg-[#120C09] p-3 text-center">
                  <p className="text-[10px] uppercase tracking-wider text-[#C5B5A5]">
                    Use Promo Code
                  </p>
                  <p className="mt-0.5 font-mono text-base font-bold text-[#E8A83E]">
                    {promoCode}
                  </p>
                </div>
              )}
              <div className="pt-2 text-center">
                <span className="inline-block rounded-xl bg-[#DB9423] px-5 py-2 text-xs font-bold text-[#120C09]">
                  {ctaLabel || 'Order Direct Now'}
                </span>
              </div>
            </div>
            <div className="border-t border-[#36261E] bg-[#120C09] px-4 py-3 text-center text-[10px] text-[#C5B5A5]">
              {settings?.address || '4-33324 South Fraser Way, Abbotsford, BC'} · {settings?.phone || '+1 604 758 2255'}
            </div>
          </div>
        </div>
      </div>

      {/* Campaign History */}
      <div className="rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-stone-100 px-5 py-4">
          <History className="h-4 w-4 text-gloria-600" />
          <h3 className="text-sm font-bold text-ink">Sent Promotion Campaigns</h3>
        </div>
        {campaigns.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted">
            No promotion blasts logged yet. Compose your first campaign above!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-stone-200 bg-stone-50 font-bold uppercase text-stone-500">
                <tr>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3">Subject</th>
                  <th className="px-5 py-3">Segment</th>
                  <th className="px-5 py-3">Delivered</th>
                  <th className="px-5 py-3">Method</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {campaigns.map((camp) => (
                  <tr key={camp.id}>
                    <td className="px-5 py-3 text-muted">
                      {formatGloriaDateTime(camp.created_at, tz)}
                    </td>
                    <td className="px-5 py-3 font-semibold text-ink">
                      {camp.subject}
                      {camp.promo_code && (
                        <span className="ml-2 inline-flex items-center gap-0.5 rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[10px]">
                          <Tag className="h-2.5 w-2.5" />
                          {camp.promo_code}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3 font-semibold uppercase text-gloria-700">
                      {camp.audience_segment.replace('_', ' ')}
                    </td>
                    <td className="px-5 py-3 tabular-nums">
                      <strong>{camp.sent_count}</strong> / {camp.recipient_count}
                    </td>
                    <td className="px-5 py-3 text-muted">{camp.delivery_mode}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Zero-Cost Email Sender Setup Modal */}
      {setupOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-stone-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h3 className="text-lg font-bold text-ink">Configure $0 Free Email Sender</h3>
              <button
                type="button"
                onClick={() => setSetupOpen(false)}
                className="rounded-full p-1.5 text-muted hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveIntegration} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-ink">Choose Free Provider ($0/mo)</label>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  {[
                    { id: 'brevo', name: 'Brevo Free', sub: '300 emails/day · Gmail ok' },
                    { id: 'apps_script', name: 'Gmail Apps Script', sub: '$0 · Uses own Gmail' },
                    { id: 'resend', name: 'Resend Free', sub: '3,000/mo · Custom domain' },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSetupForm({ ...setupForm, provider: p.id })}
                      className={`rounded-xl border p-3 text-left ${
                        setupForm.provider === p.id
                          ? 'border-gloria-500 bg-gloria-50'
                          : 'border-stone-200 hover:bg-stone-50'
                      }`}
                    >
                      <p className="font-bold text-ink">{p.name}</p>
                      <p className="mt-0.5 text-[11px] text-muted">{p.sub}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-semibold text-muted">Sender Display Name</label>
                  <input
                    type="text"
                    required
                    value={setupForm.sender_name}
                    onChange={(e) => setSetupForm({ ...setupForm, sender_name: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-muted">
                    Sender Email {setupForm.provider !== 'apps_script' ? '*' : '(Optional)'}
                  </label>
                  <input
                    type="email"
                    required={setupForm.provider !== 'apps_script'}
                    value={setupForm.sender_email}
                    onChange={(e) => setSetupForm({ ...setupForm, sender_email: e.target.value })}
                    placeholder="orders@schnitzelz.ca or your@gmail.com"
                    className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-muted">
                  {setupForm.provider === 'apps_script'
                    ? 'Google Apps Script Web App URL *'
                    : `${setupForm.provider.toUpperCase()} API Key *`}
                </label>
                <input
                  type="password"
                  value={setupForm.api_key_or_webhook}
                  onChange={(e) =>
                    setSetupForm({ ...setupForm, api_key_or_webhook: e.target.value })
                  }
                  placeholder={
                    integration.key_preview
                      ? `Current saved (${integration.key_preview}) — paste to replace`
                      : setupForm.provider === 'apps_script'
                        ? 'https://script.google.com/macros/s/.../exec'
                        : 'Paste API key'
                  }
                  className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 font-mono text-xs"
                />
              </div>

              {setupForm.provider === 'apps_script' && (
                <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-ink">
                      Free Gmail Sender (script.google.com &rarr; Deploy as Web App):
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText('gas', GOOGLE_APPS_SCRIPT_SNIPPET)}
                      className="font-bold text-gloria-600 hover:underline"
                    >
                      {copiedKey === 'gas' ? 'Copied!' : 'Copy Code'}
                    </button>
                  </div>
                  <pre className="mt-2 max-h-32 overflow-auto rounded-lg bg-stone-900 p-2.5 font-mono text-[10px] text-stone-100">
                    {GOOGLE_APPS_SCRIPT_SNIPPET}
                  </pre>
                </div>
              )}

              {setupForm.provider === 'brevo' && (
                <p className="rounded-xl bg-blue-50 p-3 text-[11px] text-blue-800">
                  <strong>Quick 0-Cost Setup:</strong> Create a free account on <strong>brevo.com</strong>{' '}
                  (300 free emails/day), verify your restaurant Gmail under Senders, and paste your
                  SMTP &amp; API key above.
                </p>
              )}

              {setupError && <p className="text-xs text-red-600">{setupError}</p>}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSetupOpen(false)}
                  className="rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSetup}
                  className="rounded-xl bg-gloria-500 px-5 py-2 text-xs font-bold text-white hover:bg-gloria-600"
                >
                  {savingSetup ? 'Saving...' : 'Save Sender Config'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
