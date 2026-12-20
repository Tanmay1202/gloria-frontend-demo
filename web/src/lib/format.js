export function formatCAD(cents) {
  const value = (cents || 0) / 100;
  return new Intl.NumberFormat('en-CA', {
    style: 'currency',
    currency: 'CAD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatPlainAmount(cents) {
  return ((cents || 0) / 100).toFixed(2);
}

export function calculateTaxCents(subtotalCents, taxRateBps = 500) {
  return Math.round((subtotalCents * taxRateBps) / 10000);
}

export function formatCanadianTime(isoString, timezone = 'America/Vancouver') {
  if (!isoString) return '';
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(isoString));
  } catch {
    return new Date(isoString).toLocaleTimeString();
  }
}

export function formatGloriaDateTime(isoString, timezone = 'America/Vancouver') {
  if (!isoString) return '';
  try {
    const d = new Date(isoString);
    const weekday = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, weekday: 'short' }).format(d);
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, day: '2-digit' }).format(d);
    const month = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, month: 'short' }).format(d);
    const time = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
      .format(d)
      .replace(/\s+/g, '')
      .toUpperCase();
    return `${weekday} ${day} ${month} - ${time}`;
  } catch {
    return new Date(isoString).toLocaleString();
  }
}

export function formatOrderTypeLabel(orderType, tableNumber, partySize) {
  if (orderType === 'dine_in') {
    const parts = ['Dine-In'];
    if (tableNumber) parts.push(`Table ${tableNumber}`);
    if (partySize) parts.push(`${partySize} guests`);
    return parts.join(' · ');
  }
  return 'Pickup (Takeaway)';
}

export function formatGloriaOrderPill(orderType, tableNumber) {
  if (orderType === 'dine_in') {
    return tableNumber ? `DINE-IN · TABLE ${tableNumber}`.toUpperCase() : 'DINE-IN';
  }
  return 'PICKUP';
}

export function formatPaymentMethodLabel(paymentMethod, orderType = 'takeaway') {
  const counterLabel = orderType === 'dine_in' ? 'Counter' : 'Pickup Counter';
  if (paymentMethod === 'cash_on_counter') return `Cash at ${counterLabel}`;
  if (paymentMethod === 'card_on_counter') return `Card at ${counterLabel}`;
  return paymentMethod;
}

export function formatGloriaPaymentPill(paymentMethod, orderType = 'takeaway') {
  const suffix = orderType === 'dine_in' ? 'AT COUNTER' : 'AT PICKUP COUNTER';
  if (paymentMethod === 'cash_on_counter') return `CASH ${suffix}`;
  if (paymentMethod === 'card_on_counter') return `CARD ${suffix}`;
  return (paymentMethod || '').toUpperCase();
}

export function buildTodayPickupSlots(timezone = 'America/Vancouver') {
  const slots = ['ASAP (~20 min)'];
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 12);
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
    let totalMins = Math.ceil((hour * 60 + minute + 30) / 15) * 15;
    const endMins = 21 * 60 + 30;
    while (totalMins <= endMins && slots.length < 18) {
      const h24 = Math.floor(totalMins / 60);
      const m = totalMins % 60;
      const suffix = h24 >= 12 ? 'PM' : 'AM';
      const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
      slots.push(`Today - ${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')}${suffix}`);
      totalMins += 15;
    }
  } catch {
    // Fallback slots only if Intl fails
  }
  return slots;
}

export function downloadCsv(filename, headers, rows) {
  const escapeCell = (val) => {
    const s = val == null ? '' : String(val);
    if (s.includes('"') || s.includes(',') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const lines = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
