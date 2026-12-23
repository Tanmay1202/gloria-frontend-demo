import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Check, ExternalLink, Printer } from 'lucide-react';

export default function AdminWebsiteQrTab({ settings }) {
  const orderingUrl = typeof window !== 'undefined' ? `${window.location.origin}/` : '/';
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedKey, setCopiedKey] = useState(null);

  useEffect(() => {
    QRCode.toDataURL(orderingUrl, { width: 280, margin: 2 }).then(setQrDataUrl).catch(() => {});
  }, [orderingUrl]);

  const embedCode = `<a href="${orderingUrl}" target="_blank" rel="noopener" style="display:inline-block;background:#D81F26;color:#fff;font-weight:700;padding:12px 24px;border-radius:10px;text-decoration:none;font-family:sans-serif;">See MENU &amp; Order</a>`;

  const copyText = (key, text) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Direct Link & Website Button Embed */}
      <div className="min-w-0 space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-6">
        <h2 className="text-lg font-bold text-ink">Publish on Your Restaurant Website</h2>
        <p className="text-xs text-muted">
          Drop this button onto the client&apos;s existing WordPress / Wix / custom website to replace GloriaFood&apos;s ordering widget with zero monthly cost.
        </p>

        <div>
          <label className="block text-xs font-semibold text-muted">Direct Ordering URL</label>
          <div className="mt-1.5 flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={orderingUrl}
              className="min-w-0 flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-mono text-ink"
            />
            <button
              type="button"
              onClick={() => copyText('url', orderingUrl)}
              className="inline-flex items-center gap-1 rounded-xl border border-stone-200 px-3 py-2 text-xs font-semibold text-ink hover:bg-stone-50"
            >
              {copiedKey === 'url' ? <Check className="h-3.5 w-3.5 text-pine-600" /> : <Copy className="h-3.5 w-3.5" />}
              Copy
            </button>
            <a
              href={orderingUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-xl bg-gloria-500 px-3 py-2 text-xs font-bold text-white hover:bg-gloria-600"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open
            </a>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-muted">HTML &ldquo;See MENU &amp; Order&rdquo; Button Snippet</label>
          <textarea
            readOnly
            rows={4}
            value={embedCode}
            className="mt-1.5 w-full rounded-xl border border-stone-200 bg-stone-50 p-3 font-mono text-xs text-ink"
          />
          <button
            type="button"
            onClick={() => copyText('embed', embedCode)}
            className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-stone-800"
          >
            {copiedKey === 'embed' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedKey === 'embed' ? 'Copied HTML!' : 'Copy Button HTML'}
          </button>
        </div>
      </div>

      {/* Table / Counter QR Code */}
      <div className="flex flex-col items-center justify-between rounded-2xl border border-stone-200 bg-white p-6 text-center shadow-sm">
        <div>
          <h2 className="text-lg font-bold text-ink">Table &amp; Counter QR Code</h2>
          <p className="mt-1 text-xs text-muted">
            Customers scan to browse {settings?.name || 'Schnitzelz'}&apos;s menu and place Dine-In or Pickup orders directly.
          </p>
        </div>

        {qrDataUrl && (
          <div className="my-5 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <img src={qrDataUrl} alt="Ordering QR Code" className="h-52 w-52" />
            <p className="mt-2 text-xs font-bold text-ink">{settings?.name || 'Schnitzelz'}</p>
            <p className="text-[11px] text-muted">Scan to Order · Cash or Card at Counter</p>
          </div>
        )}

        <div className="flex gap-3">
          {qrDataUrl && (
            <a
              href={qrDataUrl}
              download="schnitzelz-order-qr.png"
              className="rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold text-ink hover:bg-stone-50"
            >
              Download PNG
            </a>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gloria-500 px-4 py-2 text-xs font-bold text-white hover:bg-gloria-600"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Poster
          </button>
        </div>
      </div>
    </div>
  );
}
