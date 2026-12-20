export function formatCAD(cents) {
  const value = (cents || 0) / 100;
  return new Intl.NumberFormat('en-CA', {
    style: 'currency',
    currency: 'CAD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function calculateTaxCents(subtotalCents, taxRateBps = 1300) {
  return Math.round((subtotalCents * taxRateBps) / 10000);
}

export function formatCanadianTime(isoString, timezone = 'America/Toronto') {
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

export function formatOrderTypeLabel(orderType, tableNumber) {
  if (orderType === 'dine_in') {
    return tableNumber ? `Dine-In · Table ${tableNumber}` : 'Dine-In';
  }
  return 'Takeaway (Counter Pickup)';
}

export function formatPaymentMethodLabel(paymentMethod) {
  if (paymentMethod === 'cash_on_counter') return 'Cash on Counter';
  if (paymentMethod === 'card_on_counter') return 'Card on Counter (Debit / Credit)';
  return paymentMethod;
}
