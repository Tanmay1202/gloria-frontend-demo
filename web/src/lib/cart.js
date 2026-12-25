// Cart lines are saved as ids only, then rebuilt from the live menu so prices are never stale.

export function cartLineKey(itemId, optionIds, notes) {
  return `${itemId}::${[...(optionIds || [])].sort().join(',')}::${(notes || '').trim()}`;
}

// How many options must be picked. If some are sold out, only as many as are left.
export function picksNeeded(group, offered) {
  return group.is_required ? Math.min(group.min_select || 1, offered) : 0;
}

/** Saves an edited line in its place, joining it with an identical line if there now is one. */
export function replaceLine(lines, oldKey, { item, quantity, notes, addons }) {
  const key = cartLineKey(
    item.id,
    addons.map((a) => a.id),
    notes
  );
  const twin = key !== oldKey && lines.find((l) => l.key === key);
  if (twin) {
    return lines
      .filter((l) => l.key !== oldKey)
      .map((l) => (l === twin ? { ...l, quantity: Math.min(50, l.quantity + quantity) } : l));
  }
  return lines.map((l) => (l.key === oldKey ? { key, item, quantity, notes, addons } : l));
}

export function packCart(lines) {
  return JSON.stringify(
    lines.map((l) => ({
      id: l.item.id,
      name: l.item.name,
      quantity: l.quantity,
      notes: l.notes || '',
      options: (l.addons || []).map((a) => a.id),
    }))
  );
}

export function restoreCart(raw, { menuItems, groups, options }) {
  const lines = [];
  const dropped = [];
  let saved;
  try {
    saved = JSON.parse(raw);
  } catch {
    return { lines, dropped };
  }
  if (!Array.isArray(saved)) return { lines, dropped };

  for (const entry of saved) {
    if (!entry?.id || !Array.isArray(entry.options)) continue;
    const item = menuItems.find((m) => m.id === entry.id);
    const itemGroups = (item?.addon_group_ids || [])
      .map((id) => groups.find((g) => g.id === id))
      .filter((g) => g && g.is_available !== false);
    const addons = entry.options.map((id) => {
      const option = options.find((o) => o.id === id && o.is_available);
      const group = option && itemGroups.find((g) => g.id === option.group_id);
      return group ? { ...option, group_name: group.name } : null;
    });
    const missingChoice = itemGroups.some(
      (g) =>
        addons.filter((a) => a?.group_id === g.id).length <
        picksNeeded(g, options.filter((o) => o.group_id === g.id && o.is_available).length)
    );
    if (!item || addons.includes(null) || missingChoice) {
      dropped.push(entry.name || 'An item');
      continue;
    }
    lines.push({
      key: cartLineKey(item.id, entry.options, entry.notes),
      item,
      quantity: Math.min(50, Math.max(1, Number(entry.quantity) || 1)),
      notes: entry.notes || '',
      addons,
    });
  }
  return { lines, dropped };
}

const RETRY_WINDOW_MS = 30 * 60 * 1000;

// Decides which id an order is sent with. Pressing the button again after a lost connection must
// reuse the first id, or the kitchen gets the food twice. Only a change to what is ordered or who
// ordered it counts as a new order: the discount, pickup time and payment can change on their own.
export function requestFor(order, saved, now, newId) {
  const signature = JSON.stringify([
    order.p_order_type,
    String(order.p_customer_phone || '').replace(/\D/g, ''),
    order.p_items,
  ]);
  if (saved?.signature === signature && now - saved.at < RETRY_WINDOW_MS) return saved;
  return { signature, id: newId(), at: now };
}
