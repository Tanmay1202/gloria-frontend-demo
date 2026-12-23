const time = (value) => new Date(value).getTime();

// Adds new or changed orders to the list without going back to an older copy.
export function mergeOrders(prev, rows) {
  const known = new Map(prev.map((o) => [o.id, o]));
  let changed = false;
  for (const row of rows) {
    const old = known.get(row.id);
    if (old && (old.updated_at === row.updated_at || time(old.updated_at) > time(row.updated_at))) continue;
    known.set(row.id, row);
    changed = true;
  }
  if (!changed) return prev;
  return [...known.values()].sort((a, b) => time(b.created_at) - time(a.created_at));
}

// Where the next check starts. It overlaps by a minute so two orders saved at the same instant
// can never slip past each other.
export function syncSince(orders) {
  if (orders.length === 0) return null;
  const newest = orders.reduce((max, o) => Math.max(max, time(o.updated_at)), 0);
  return new Date(newest - 60000).toISOString();
}

const PAGE = 1000;

// The server returns at most 1000 rows at a time, so long exports are read page by page.
// Throws on any failure: a partial export would look complete.
export async function fetchAllRows(getPage) {
  const rows = new Map();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await getPage(from, from + PAGE - 1);
    if (error) throw error;
    for (const row of data) rows.set(row.id, row);
    if (data.length < PAGE) return [...rows.values()];
  }
}
