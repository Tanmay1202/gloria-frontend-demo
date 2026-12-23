import React, { useState } from 'react';
import { X } from 'lucide-react';
import { callPromotions } from '../../lib/promotions';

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

const PROVIDERS = [
  { id: 'brevo', name: 'Brevo', sub: 'Easiest. Works with a Gmail address.' },
  { id: 'apps_script', name: 'Gmail script', sub: 'Sends from your own Gmail.' },
  { id: 'resend', name: 'Resend', sub: 'Needs your own web domain.' },
];

const inputClass =
  'mt-1 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm text-ink focus:border-gloria-500 focus:outline-none';

export default function AdminEmailSetupDialog({ integration, restaurantName, onClose, onSaved }) {
  const [form, setForm] = useState({
    provider: integration.provider === 'none' ? 'brevo' : integration.provider,
    api_key_or_webhook: '',
    sender_name: integration.sender_name || restaurantName,
    sender_email: integration.sender_email || '',
    reply_to: integration.reply_to || '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const isScript = form.provider === 'apps_script';
  const sameProvider = form.provider === integration.provider && integration.key_preview;

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    if (!sameProvider && !form.api_key_or_webhook.trim()) {
      setError(isScript ? 'Paste the web app link.' : 'Paste the API key.');
      return;
    }
    setSaving(true);
    const result = await callPromotions({ action: 'save_integration', ...form });
    setSaving(false);
    if (result.error) setError(result.error);
    else onSaved();
  };

  return (
    <div className="!mt-0 fixed inset-0 z-50 flex items-end justify-center bg-ink/55 backdrop-blur-sm sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Connect email sending"
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-ink">Connect email sending</h3>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded-full p-1.5 text-muted hover:bg-stone-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-1 text-sm text-muted">You only do this once. All three have a free plan.</p>

        <form onSubmit={handleSave} className="mt-4 space-y-4">
          <div className="grid gap-2 sm:grid-cols-3">
            {PROVIDERS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={form.provider === p.id}
                onClick={() => setForm({ ...form, provider: p.id })}
                className={`rounded-xl border p-3 text-left ${
                  form.provider === p.id
                    ? 'border-gloria-500 bg-gloria-50'
                    : 'border-stone-200 hover:bg-stone-50'
                }`}
              >
                <span className="block text-sm font-bold text-ink">{p.name}</span>
                <span className="mt-0.5 block text-xs text-muted">{p.sub}</span>
              </button>
            ))}
          </div>

          <ol className="list-decimal space-y-1 rounded-xl bg-stone-50 py-3 pl-8 pr-3 text-sm text-stone-700">
            {form.provider === 'brevo' && (
              <>
                <li>Make a free account at brevo.com.</li>
                <li>Add and verify the restaurant&rsquo;s email under Senders.</li>
                <li>Create an API key and paste it below.</li>
              </>
            )}
            {form.provider === 'resend' && (
              <>
                <li>Make a free account at resend.com and verify your domain.</li>
                <li>Create an API key and paste it below.</li>
              </>
            )}
            {isScript && (
              <>
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(GOOGLE_APPS_SCRIPT_SNIPPET);
                      setCopied(true);
                    }}
                    className="font-bold text-gloria-700 underline"
                  >
                    {copied ? 'Script copied' : 'Copy this script'}
                  </button>{' '}
                  into a new project at script.google.com.
                </li>
                <li>Deploy it as a web app and paste the link below.</li>
              </>
            )}
          </ol>

          <label className="block text-sm font-semibold text-ink">
            {isScript ? 'Web app link' : 'API key'}
            <input
              type="password"
              autoComplete="off"
              value={form.api_key_or_webhook}
              onChange={(e) => setForm({ ...form, api_key_or_webhook: e.target.value })}
              placeholder={sameProvider ? `Saved (${integration.key_preview}). Paste to replace.` : ''}
              className={inputClass}
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-ink">
              Sender name
              <input
                type="text"
                required
                value={form.sender_name}
                onChange={(e) => setForm({ ...form, sender_name: e.target.value })}
                className={inputClass}
              />
            </label>
            <label className="block text-sm font-semibold text-ink">
              Sender email{isScript ? ' (optional)' : ''}
              <input
                type="email"
                required={!isScript}
                value={form.sender_email}
                onChange={(e) => setForm({ ...form, sender_email: e.target.value })}
                className={inputClass}
              />
            </label>
          </div>

          {error && (
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-gloria-700 px-6 py-2.5 text-sm font-bold text-white hover:bg-ink disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
