import {
  formatCAD,
  formatGloriaDateTime,
  formatGloriaOrderPill,
  formatGloriaPaymentPill,
  formatPlainAmount,
} from './format';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function printOrderReceipt(order, settings) {
  if (!order) return;
  const tz = settings?.timezone || 'America/Vancouver';
  const linesHtml = (order.items_json || [])
    .map((item) => {
      const addonsHtml = (item.addons || [])
        .map(
          (a) =>
            `<div class="addon"><span>${esc(a.group_name)}: ${esc(a.option_name)}</span><span>${
              a.price_cents > 0 ? `+${formatPlainAmount(a.price_cents)}` : ''
            }</span></div>`
        )
        .join('');
      const noteHtml = item.notes
        ? `<div class="note">Note: ${esc(item.notes)}</div>`
        : '';
      return `
        <div class="item">
          <div class="item-row">
            <span><strong>${item.quantity} x</strong> ${esc(item.name)}</span>
            <span>${formatPlainAmount(item.line_total_cents)}</span>
          </div>
          ${addonsHtml}
          ${noteHtml}
        </div>
      `;
    })
    .join('');

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Order #${esc(order.order_code)}</title>
  <style>
    @page { margin: 8mm; size: 80mm auto; }
    body { font-family: 'Courier New', monospace; color: #111; margin: 0 auto; max-width: 310px; font-size: 13px; line-height: 1.4; }
    .center { text-align: center; }
    h1 { font-size: 18px; margin: 0 0 2px; }
    .muted { color: #555; font-size: 11px; }
    .hr { border-top: 1px dashed #444; margin: 10px 0; }
    .pill { display: inline-block; border: 1px solid #111; padding: 2px 6px; font-weight: bold; font-size: 11px; margin: 3px 2px; }
    .kv { display: flex; justify-content: space-between; font-size: 12px; }
    .item { margin-bottom: 8px; }
    .item-row { display: flex; justify-content: space-between; gap: 8px; }
    .addon { display: flex; justify-content: space-between; padding-left: 16px; font-size: 11px; color: #333; }
    .note { padding-left: 16px; font-size: 11px; font-style: italic; }
    .total { font-size: 16px; font-weight: bold; margin-top: 4px; }
  </style>
</head>
<body>
  <div class="center">
    <h1>${esc(settings?.name || 'Schnitzelz')}</h1>
    <div class="muted">${esc(settings?.address || '')}</div>
    <div class="muted">${esc(settings?.phone || '')}</div>
    <div style="margin-top:6px;">
      <span class="pill">${esc(formatGloriaOrderPill(order.order_type, order.table_number))}</span>
      <span class="pill">${esc(formatGloriaPaymentPill(order.payment_method, order.order_type))}</span>
    </div>
  </div>
  <div class="hr"></div>
  <div class="kv"><span>Order ID:</span><strong>#${esc(order.order_code)}</strong></div>
  <div class="kv"><span>Placed:</span><span>${esc(formatGloriaDateTime(order.created_at, tz))}</span></div>
  <div class="kv"><span>Fulfillment:</span><span>${esc(order.fulfillment_label || 'ASAP')}</span></div>
  ${order.table_number ? `<div class="kv"><span>Table:</span><span>${esc(order.table_number)}</span></div>` : ''}
  ${order.order_type === 'delivery' && order.delivery_address ? `<div style="margin-top:4px;"><strong>Delivery To:</strong> ${esc(order.delivery_address)}</div>` : ''}
  ${order.order_type === 'delivery' && order.delivery_instructions ? `<div class="muted">Driver Note: ${esc(order.delivery_instructions)}</div>` : ''}
  <div class="hr"></div>
  <div><strong>${esc(order.customer_name)}</strong> ${order.customer_order_number === 1 ? '(1st order)' : `(Order #${order.customer_order_number})`}</div>
  <div>${esc(order.customer_phone)}</div>
  ${order.customer_email ? `<div>${esc(order.customer_email)}</div>` : ''}
  ${order.special_instructions ? `<div style="margin-top:4px;"><strong>Instructions:</strong> ${esc(order.special_instructions)}</div>` : ''}
  <div class="hr"></div>
  ${linesHtml}
  <div class="hr"></div>
  <div class="kv"><span>Sub-Total:</span><span>${esc(formatCAD(order.subtotal_cents))}</span></div>
  ${
    Number(order.discount_cents || 0) > 0
      ? `<div class="kv"><span>${esc(order.applied_offer_title || 'Offer Discount')}:</span><span>-${esc(formatCAD(order.discount_cents))}</span></div>`
      : order.applied_offer_title
        ? `<div class="kv"><span>Reward Applied:</span><span>${esc(order.applied_offer_title)}</span></div>`
        : ''
  }
  ${
    order.order_type === 'delivery'
      ? `<div class="kv"><span>Delivery Fee:</span><span>${Number(order.delivery_fee_cents || 0) > 0 ? esc(formatCAD(order.delivery_fee_cents)) : 'FREE'}</span></div>`
      : ''
  }
  <div class="kv"><span>${esc(order.tax_label || 'GST (5%)')}:</span><span>${esc(formatCAD(order.tax_cents))}</span></div>
  <div class="kv total"><span>TOTAL (CAD):</span><span>${esc(formatCAD(order.total_cents))}</span></div>
  <div class="hr"></div>
  <div class="center muted">Thank you for ordering direct!</div>
</body>
</html>`;

  const w = window.open('', '_blank', 'width=400,height=650');
  if (!w) {
    window.alert('Your browser blocked the receipt window. Allow pop-ups for this site, then print again.');
    return;
  }
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => {
    w.print();
  }, 200);
}
