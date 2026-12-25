import React, { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, X, Check } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatCAD, formatPlainAmount } from '../../lib/format';
import AdminCategoryDaysPanel from './AdminCategoryDaysPanel';

export default function AdminMenuTab({
  menuItems,
  addonGroups,
  addonOptions,
  categorySchedules,
  timezone,
  onReloadMenu,
}) {
  const [subView, setSubView] = useState('items'); // 'items' | 'addons' | 'days'
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [editingItem, setEditingItem] = useState(null); // null or item object (with id or null for new)
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupType, setNewGroupType] = useState('multiple');
  const [newOptionByGroup, setNewOptionByGroup] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Every change goes through here, so a failed save is always shown
  const save = async (query) => {
    setError('');
    const { error: saveError } = await query;
    if (saveError) {
      setError('Not saved. Check the internet connection and the details, then try again.');
      return false;
    }
    await onReloadMenu();
    return true;
  };

  const categories = useMemo(() => {
    const list = [];
    for (const m of menuItems) {
      if (!list.includes(m.category)) list.push(m.category);
    }
    return list;
  }, [menuItems]);

  const filteredItems = useMemo(() => {
    if (categoryFilter === 'All') return menuItems;
    return menuItems.filter((m) => m.category === categoryFilter);
  }, [menuItems, categoryFilter]);

  const optionsByGroup = useMemo(() => {
    const map = {};
    for (const o of addonOptions) {
      if (!map[o.group_id]) map[o.group_id] = [];
      map[o.group_id].push(o);
    }
    return map;
  }, [addonOptions]);

  const toggleItemAvailability = async (item) => {
    await save(
      supabase
        .from('menu_items')
        .update({ is_available: !item.is_available })
        .eq('id', item.id)
    );
  };

  const deleteItem = async (item) => {
    if (!window.confirm(`Delete "${item.name}" from the menu?`)) return;
    await save(supabase.from('menu_items').delete().eq('id', item.id));
  };

  const saveMenuItem = async (form) => {
    setSaving(true);
    const payload = {
      category: form.category.trim() || 'Mains',
      name: form.name.trim(),
      description: form.description.trim(),
      price_cents: Math.max(0, Math.round(Number.parseFloat(form.priceDollars || '0') * 100)),
      dietary_tags: form.dietaryTags,
      is_available: form.isAvailable,
      dine_in_only: form.dineInOnly,
      addon_group_ids: form.addonGroupIds,
      image_url: form.imageUrl?.trim() || null,
      sort_order: Number(form.sortOrder) || 100,
    };

    const table = supabase.from('menu_items');
    const ok = await save(form.id ? table.update(payload).eq('id', form.id) : table.insert(payload));
    setSaving(false);
    if (ok) setEditingItem(null);
  };

  const toggleGroupAvailability = async (group) => {
    await save(
      supabase
        .from('addon_groups')
        .update({ is_available: !group.is_available })
        .eq('id', group.id)
    );
  };

  const toggleOptionAvailability = async (opt) => {
    await save(
      supabase
        .from('addon_options')
        .update({ is_available: !opt.is_available })
        .eq('id', opt.id)
    );
  };

  const createAddonGroup = async (e) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    const ok = await save(
      supabase.from('addon_groups').insert({
        name: newGroupName.trim(),
        selection_type: newGroupType,
        is_required: false,
        sort_order: (addonGroups.length + 1) * 10,
      })
    );
    if (ok) setNewGroupName('');
  };

  const addOptionToGroup = async (groupId) => {
    const draft = newOptionByGroup[groupId] || {};
    if (!draft.name?.trim()) return;
    const cents = Math.max(0, Math.round(Number.parseFloat(draft.price || '0') * 100));
    const ok = await save(
      supabase.from('addon_options').insert({
        group_id: groupId,
        name: draft.name.trim(),
        price_cents: Number.isFinite(cents) ? cents : 0,
        sort_order: ((optionsByGroup[groupId]?.length || 0) + 1) * 10,
      })
    );
    if (ok) setNewOptionByGroup((prev) => ({ ...prev, [groupId]: { name: '', price: '' } }));
  };

  const toggleGroupRequired = (group) =>
    save(supabase.from('addon_groups').update({ is_required: !group.is_required }).eq('id', group.id));

  const saveOptionPrice = async (opt, input) => {
    const cents = Math.round(Number.parseFloat(input.value.replace(',', '.')) * 100);
    if (!Number.isFinite(cents) || cents < 0 || cents === opt.price_cents) {
      input.value = formatPlainAmount(opt.price_cents);
      return;
    }
    const ok = await save(supabase.from('addon_options').update({ price_cents: cents }).eq('id', opt.id));
    if (!ok) input.value = formatPlainAmount(opt.price_cents);
  };

  const deleteAddonOption = async (optId) => {
    if (!window.confirm('Delete this option?')) return;
    await save(supabase.from('addon_options').delete().eq('id', optId));
  };

  const deleteAddonGroup = async (group) => {
    if (!window.confirm(`Delete add-on group "${group.name}" and its options?`)) return;
    await save(supabase.from('addon_groups').delete().eq('id', group.id));
  };

  return (
    <div className="space-y-5">
      {error && (
        <p
          role="alert"
          className="fixed inset-x-4 bottom-4 z-[60] mx-auto max-w-md rounded-xl bg-red-600 px-4 py-3 text-sm font-bold text-white shadow-2xl"
        >
          {error}
        </p>
      )}
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white px-5 py-3.5 shadow-sm">
        <div className="inline-flex rounded-xl bg-stone-100 p-1">
          <button
            type="button"
            onClick={() => setSubView('items')}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition sm:px-4 ${
              subView === 'items' ? 'bg-white text-gloria-600 shadow-sm' : 'text-stone-600'
            }`}
          >
            Menu items ({menuItems.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('addons')}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition sm:px-4 ${
              subView === 'addons' ? 'bg-white text-gloria-600 shadow-sm' : 'text-stone-600'
            }`}
          >
            Choices &amp; Addons ({addonGroups.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('days')}
            className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition sm:px-4 ${
              subView === 'days' ? 'bg-white text-gloria-600 shadow-sm' : 'text-stone-600'
            }`}
          >
            Category days
          </button>
        </div>

        {subView === 'items' && (
          <button
            type="button"
            onClick={() =>
              setEditingItem({
                id: null,
                category: categories[0] || 'Burgers',
                name: '',
                description: '',
                priceDollars: '14.95',
                dietaryTags: [],
                isAvailable: true,
                dineInOnly: false,
                addonGroupIds: [],
                imageUrl: '',
                sortOrder: Math.max(0, ...menuItems.map((m) => m.sort_order || 0)) + 10,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-gloria-500 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-gloria-600"
          >
            <Plus className="h-4 w-4" />
            Add Menu Item
          </button>
        )}
      </div>

      {subView === 'days' && (
        <AdminCategoryDaysPanel
          categories={categories}
          schedules={categorySchedules}
          timezone={timezone}
          onReload={onReloadMenu}
        />
      )}

      {subView === 'items' && (
        <>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {['All', ...categories].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCategoryFilter(c)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  categoryFilter === c
                    ? 'bg-ink text-white'
                    : 'bg-white text-stone-600 ring-1 ring-stone-200 hover:bg-stone-50'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
            <div className="divide-y divide-stone-100">
              {filteredItems.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col gap-3 px-4 py-4 hover:bg-stone-50/50 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5"
                >
                  <div className="flex min-w-0 items-center gap-3 sm:flex-1">
                    {item.image_url && (
                      <img
                        src={item.image_url}
                        alt={item.name}
                        className="h-12 w-16 shrink-0 rounded-lg object-cover border border-stone-200"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="rounded bg-stone-100 px-2 py-0.5 text-[10px] font-bold uppercase text-stone-600">
                          {item.category}
                        </span>
                        <h4 className="order-last w-full font-semibold text-ink sm:order-none sm:w-auto">{item.name}</h4>
                        {!item.is_available && (
                          <span className="rounded bg-red-50 px-2 py-0.5 text-[10px] font-bold uppercase text-red-600">
                            Out of stock
                          </span>
                        )}
                      </div>
                      {item.description && (
                        <p className="mt-1 text-xs text-muted line-clamp-1">{item.description}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-3 sm:gap-4">
                    <span className="mr-auto font-bold tabular-nums text-ink sm:mr-0">
                      {formatCAD(item.price_cents)}
                    </span>

                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-stone-600">
                      <input
                        type="checkbox"
                        checked={item.is_available}
                        onChange={() => toggleItemAvailability(item)}
                        className="h-4 w-4 rounded border-stone-300 text-pine-500 focus:ring-pine-500"
                      />
                      In stock
                    </label>

                    <button
                      type="button"
                      onClick={() =>
                        setEditingItem({
                          id: item.id,
                          category: item.category,
                          name: item.name,
                          description: item.description || '',
                          priceDollars: formatPlainAmount(item.price_cents),
                          dietaryTags: item.dietary_tags || [],
                          isAvailable: item.is_available,
                          dineInOnly: item.dine_in_only === true,
                          addonGroupIds: item.addon_group_ids || [],
                          imageUrl: item.image_url || '',
                          sortOrder: item.sort_order || 100,
                        })
                      }
                      aria-label={`Edit ${item.name}`}
                      className="rounded-lg border border-stone-200 p-2 text-stone-600 hover:bg-stone-100 hover:text-ink"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => deleteItem(item)}
                      aria-label={`Delete ${item.name}`}
                      className="rounded-lg border border-stone-200 p-2 text-stone-600 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {subView === 'addons' && (
        <div className="space-y-4">
          <form
            onSubmit={createAddonGroup}
            className="flex flex-wrap items-center gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
          >
            <input
              type="text"
              required
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="New group name (e.g. Burger Toppings, Sauce Choice)"
              className="flex-1 min-w-[220px] rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-gloria-500 focus:outline-none"
            />
            <select
              value={newGroupType}
              onChange={(e) => setNewGroupType(e.target.value)}
              className="rounded-xl border border-stone-200 px-3 py-2 text-sm"
            >
              <option value="multiple">Multiple choices</option>
              <option value="single">Single choice (radio)</option>
            </select>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-gloria-500 px-4 py-2 text-xs font-bold text-white hover:bg-gloria-600"
            >
              <Plus className="h-4 w-4" />
              Create Group
            </button>
          </form>

          <div className="grid gap-4 md:grid-cols-2">
            {addonGroups.map((group) => {
              const opts = optionsByGroup[group.id] || [];
              const draft = newOptionByGroup[group.id] || { name: '', price: '' };
              return (
                <div
                  key={group.id}
                  className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                    <div>
                      <h4 className="font-bold text-ink">{group.name}</h4>
                      <p className="text-xs text-muted">
                        {group.selection_type === 'single' ? 'Single select' : 'Multi select'}
                        {group.min_select > 1 && group.min_select === group.max_select
                          ? ` · Pick exactly ${group.max_select}`
                          : group.max_select
                            ? ` · Max ${group.max_select}`
                            : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-stone-600">
                        <input
                          type="checkbox"
                          checked={group.is_required}
                          onChange={() => toggleGroupRequired(group)}
                          className="h-4 w-4 rounded border-stone-300 text-pine-500"
                        />
                        Must choose
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-stone-600">
                        <input
                          type="checkbox"
                          checked={group.is_available}
                          onChange={() => toggleGroupAvailability(group)}
                          className="h-4 w-4 rounded border-stone-300 text-pine-500"
                        />
                        Active
                      </label>
                      <button
                        type="button"
                        onClick={() => deleteAddonGroup(group)}
                        className="text-stone-600 hover:text-red-600"
                        title="Delete group"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <ul className="mt-3 space-y-2">
                    {opts.map((opt) => (
                      <li
                        key={opt.id}
                        className="flex items-center justify-between rounded-xl bg-stone-50 px-3 py-2 text-sm"
                      >
                        <label className="flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={opt.is_available}
                            onChange={() => toggleOptionAvailability(opt)}
                            className="h-4 w-4 rounded border-stone-300 text-pine-500"
                          />
                          <span className={opt.is_available ? 'text-ink' : 'line-through text-muted'}>
                            {opt.name}
                          </span>
                        </label>
                        <div className="flex items-center gap-2">
                          <label className="flex items-center gap-1 text-xs font-semibold text-stone-600">
                            +$
                            <input
                              key={opt.price_cents}
                              type="text"
                              inputMode="decimal"
                              onFocus={(e) => e.target.select()}
                              aria-label={`Extra price for ${opt.name}`}
                              defaultValue={formatPlainAmount(opt.price_cents)}
                              onBlur={(e) => saveOptionPrice(opt, e.target)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') e.target.blur();
                              }}
                              className="w-20 rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-right text-xs tabular-nums"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => deleteAddonOption(opt.id)}
                            aria-label={`Delete ${opt.name}`}
                            className="p-1.5 text-stone-600 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-3 flex gap-2 border-t border-stone-100 pt-3">
                    <input
                      type="text"
                      value={draft.name || ''}
                      onChange={(e) =>
                        setNewOptionByGroup((prev) => ({
                          ...prev,
                          [group.id]: { ...draft, name: e.target.value },
                        }))
                      }
                      placeholder="Option name"
                      className="flex-1 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs focus:border-gloria-500 focus:outline-none"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={draft.price || ''}
                      onChange={(e) =>
                        setNewOptionByGroup((prev) => ({
                          ...prev,
                          [group.id]: { ...draft, price: e.target.value },
                        }))
                      }
                      placeholder="+0.99"
                      className="w-20 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs focus:border-gloria-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => addOptionToGroup(group.id)}
                      className="rounded-lg bg-ink px-3 py-1.5 text-xs font-semibold text-white hover:bg-gloria-500"
                    >
                      Add
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {editingItem && (
        <MenuItemEditorModal
          initial={editingItem}
          addonGroups={addonGroups}
          saving={saving}
          onClose={() => setEditingItem(null)}
          onSave={saveMenuItem}
        />
      )}
    </div>
  );
}

function MenuItemEditorModal({ initial, addonGroups, saving, onClose, onSave }) {
  const [form, setForm] = useState(initial);

  const toggleDietary = (tag) => {
    setForm((prev) => ({
      ...prev,
      dietaryTags: prev.dietaryTags.includes(tag)
        ? prev.dietaryTags.filter((t) => t !== tag)
        : [...prev.dietaryTags, tag],
    }));
  };

  const toggleAddonGroup = (gid) => {
    setForm((prev) => ({
      ...prev,
      addonGroupIds: prev.addonGroupIds.includes(gid)
        ? prev.addonGroupIds.filter((id) => id !== gid)
        : [...prev.addonGroupIds, gid],
    }));
  };

  return (
    <div className="!mt-0 fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave(form);
        }}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
          <h3 className="text-lg font-bold text-ink">
            {form.id ? 'Edit Menu Item' : 'Add Menu Item'}
          </h3>
          <button type="button" onClick={onClose} className="rounded-full p-1 text-muted hover:bg-stone-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3.5 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-muted">Category *</label>
              <input
                type="text"
                required
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 focus:border-gloria-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-muted">Price (CAD $) *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={form.priceDollars}
                onChange={(e) => setForm({ ...form, priceDollars: e.target.value })}
                className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 focus:border-gloria-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-muted">Item Name *</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 focus:border-gloria-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-muted">Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 focus:border-gloria-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-muted">Photo URL (Optional)</label>
            <input
              type="text"
              value={form.imageUrl || ''}
              onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
              placeholder="/images/schnitzelz/vienna-schnitzel.webp or https://..."
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-xs focus:border-gloria-500 focus:outline-none"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 font-semibold text-ink">
            <input
              type="checkbox"
              checked={form.dineInOnly}
              onChange={(e) => setForm({ ...form, dineInOnly: e.target.checked })}
              className="h-4 w-4 rounded border-stone-300 text-pine-500"
            />
            Dine-in only (no pickup or delivery)
          </label>

          <div>
            <label className="block text-xs font-semibold text-muted">Dietary Tags</label>
            <div className="mt-1.5 flex gap-2">
              {['V', 'GF', 'Halal'].map((tag) => {
                const active = form.dietaryTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleDietary(tag)}
                    className={`rounded-lg px-3 py-1 text-xs font-bold ${
                      active ? 'bg-pine-600 text-white' : 'bg-stone-100 text-stone-600'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-muted">
              Linked Choices &amp; Add-ons
            </label>
            <div className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {addonGroups.map((g) => {
                const checked = form.addonGroupIds.includes(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => toggleAddonGroup(g.id)}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium ${
                      checked
                        ? 'border-gloria-500 bg-gloria-50 text-gloria-700'
                        : 'border-stone-200 text-stone-600'
                    }`}
                  >
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded border ${
                        checked ? 'border-gloria-500 bg-gloria-500 text-white' : 'border-stone-300'
                      }`}
                    >
                      {checked && <Check className="h-3 w-3" />}
                    </span>
                    <span className="truncate">{g.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-xs font-semibold text-muted hover:bg-stone-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-gloria-500 px-5 py-2.5 text-xs font-bold text-white hover:bg-gloria-600 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Item'}
          </button>
        </div>
      </form>
    </div>
  );
}
