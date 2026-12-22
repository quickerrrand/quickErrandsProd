"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { TextInput } from "@/components/ui/form-field";
import { vendorApi, type BackendCatalogItemDto, type BackendOptionDto, type BackendOptionGroupDto } from "@/lib/api/vendor.api";
import { apiErrorText, parseNairaToKobo, VendorDialog } from "./vendor-commerce-tabs";

/** Option price deltas may be ₦0 (a free choice); anything else must be a valid naira amount. */
export function parseDeltaToKobo(input: string): number | null {
  return /^\s*0*(\.0{0,2})?\s*$/.test(input) ? 0 : parseNairaToKobo(input);
}

export interface GroupRules {
  name: string;
  isRequired: boolean;
  min: number;
  max: number;
}

/** Returns an error message, or null when the rules are consistent. */
export function validateGroupRules({ name, isRequired, min, max }: GroupRules): string | null {
  if (!name.trim()) return "Enter a group name.";
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max < 1) return "Min must be 0 or more and max 1 or more (whole numbers).";
  if (min > max) return "Min cannot be more than max.";
  if (isRequired && min < 1) return "A required group needs a minimum of at least 1.";
  return null;
}

const bySort = (a: BackendOptionGroupDto, b: BackendOptionGroupDto) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
const isRequired = (g: BackendOptionGroupDto) => g.isRequired ?? g.minSelectable > 0;

/** Variants / add-ons editor. Every change is saved on the server before it shows here. */
export function OptionGroupsDialog({
  vendorId,
  item,
  onChange,
  onClose,
}: {
  vendorId: string;
  item: BackendCatalogItemDto;
  onChange: (groups: BackendOptionGroupDto[]) => void;
  onClose: () => void;
}) {
  const [groups, setGroupsState] = useState<BackendOptionGroupDto[]>(() => [...(item.optionGroups ?? [])].sort(bySort));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setGroups = (next: BackendOptionGroupDto[]) => {
    setGroupsState(next);
    onChange(next);
  };
  const replaceGroup = (id: string, fn: (g: BackendOptionGroupDto) => BackendOptionGroupDto) => setGroups(groups.map((g) => (g.id === id ? fn(g) : g)));

  async function run(fn: () => Promise<void>, failure: string) {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (err) {
      setError(apiErrorText(err, failure));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const move = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= groups.length) return;
    const previous = groups;
    const next = [...groups];
    [next[index], next[target]] = [next[target], next[index]];
    const renumbered = next.map((g, i) => ({ ...g, sortOrder: i }));
    void run(async () => {
      try {
        for (const g of renumbered) {
          if (g.sortOrder !== previous.find((p) => p.id === g.id)?.sortOrder) await vendorApi.updateOptionGroup(vendorId, g.id, { sortOrder: g.sortOrder });
        }
        setGroups(renumbered);
      } catch (err) {
        setGroups(previous);
        throw err;
      }
    }, "The order was not saved.");
  };

  return (
    <VendorDialog title={`Options · ${item.name}`} onClose={onClose}>
      <div className="max-h-[70vh] space-y-3 overflow-y-auto pr-1">
        <p className="text-xs text-text-muted">Variants (e.g. size, required) and add-ons (optional extras). Prices are extra on top of the item price.</p>
        {error && <p role="alert" className="rounded-xl bg-danger-soft p-2 text-xs text-danger">{error}</p>}
        {groups.length === 0 && <p className="text-sm text-text-muted">No option groups yet.</p>}
        {groups.map((g, i) => (
          <GroupCard
            key={g.id}
            vendorId={vendorId}
            group={g}
            busy={busy}
            run={run}
            canUp={i > 0}
            canDown={i < groups.length - 1}
            onMove={(dir) => move(i, dir)}
            onSaved={(saved) => replaceGroup(g.id, (prev) => ({ ...prev, ...saved, options: saved.options ?? prev.options }))}
            onDeleted={() => setGroups(groups.filter((x) => x.id !== g.id))}
          />
        ))}
        <NewGroupForm
          busy={busy}
          onCreate={(rules) =>
            run(async () => {
              const created = await vendorApi.addOptionGroup(vendorId, item.id, { name: rules.name.trim(), minSelectable: rules.min, maxSelectable: rules.max });
              setGroups([...groups, { ...created, options: created.options ?? [], sortOrder: created.sortOrder ?? groups.length }]);
            }, "The group was not created.")
          }
        />
        <div className="flex justify-end">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>Done</Button>
        </div>
      </div>
    </VendorDialog>
  );
}

type Run = (fn: () => Promise<void>, failure: string) => Promise<boolean>;

function RulesFields({ id, rules, setRules }: { id: string; rules: GroupRules; setRules: (r: GroupRules) => void }) {
  const num = (v: string) => (v === "" ? NaN : Number(v));
  return (
    <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
      <label htmlFor={`${id}-name`} className="col-span-2">Group name<TextInput id={`${id}-name`} value={rules.name} onChange={(e) => setRules({ ...rules, name: e.target.value })} /></label>
      <label htmlFor={`${id}-min`}>Min<TextInput id={`${id}-min`} inputMode="numeric" value={Number.isNaN(rules.min) ? "" : String(rules.min)} onChange={(e) => setRules({ ...rules, min: num(e.target.value) })} /></label>
      <label htmlFor={`${id}-max`}>Max<TextInput id={`${id}-max`} inputMode="numeric" value={Number.isNaN(rules.max) ? "" : String(rules.max)} onChange={(e) => setRules({ ...rules, max: num(e.target.value) })} /></label>
      <label className="col-span-2 flex items-center gap-2"><input type="checkbox" checked={rules.isRequired} onChange={(e) => setRules({ ...rules, isRequired: e.target.checked, min: e.target.checked && !(rules.min >= 1) ? 1 : rules.min })} />Required (variant)</label>
    </div>
  );
}

function NewGroupForm({ busy, onCreate }: { busy: boolean; onCreate: (r: GroupRules) => Promise<boolean> }) {
  const empty: GroupRules = { name: "", isRequired: false, min: 0, max: 1 };
  const [rules, setRules] = useState(empty);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const invalid = validateGroupRules(rules);
    setError(invalid);
    if (!invalid && (await onCreate(rules))) setRules(empty);
  }
  return (
    <form onSubmit={submit} className="space-y-2 rounded-xl border border-dashed border-border p-3" aria-label="New option group">
      <p className="text-sm font-medium">Add option group</p>
      <RulesFields id="new-group" rules={rules} setRules={setRules} />
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      <Button type="submit" variant="secondary" className="min-h-9 px-3 text-xs" disabled={busy}>Add group</Button>
    </form>
  );
}

function GroupCard({
  vendorId,
  group,
  busy,
  run,
  canUp,
  canDown,
  onMove,
  onSaved,
  onDeleted,
}: {
  vendorId: string;
  group: BackendOptionGroupDto;
  busy: boolean;
  run: Run;
  canUp: boolean;
  canDown: boolean;
  onMove: (dir: -1 | 1) => void;
  onSaved: (g: BackendOptionGroupDto) => void;
  onDeleted: () => void;
}) {
  const [rules, setRules] = useState<GroupRules>({ name: group.name, isRequired: isRequired(group), min: group.minSelectable, max: group.maxSelectable });
  const [error, setError] = useState<string | null>(null);
  const [newOption, setNewOption] = useState({ name: "", price: "0" });
  const options = group.options ?? [];
  const setOptions = (next: BackendOptionDto[]) => onSaved({ ...group, options: next });

  const save = () => {
    const invalid = validateGroupRules(rules);
    setError(invalid);
    if (invalid) return;
    void run(async () => {
      const saved = await vendorApi.updateOptionGroup(vendorId, group.id, { name: rules.name.trim(), isRequired: rules.isRequired, minSelections: rules.min, maxSelections: rules.max });
      onSaved({ ...group, ...saved, name: saved.name ?? rules.name.trim(), minSelectable: saved.minSelectable ?? rules.min, maxSelectable: saved.maxSelectable ?? rules.max, isRequired: saved.isRequired ?? rules.isRequired, options: saved.options ?? options });
    }, "The group was not saved.");
  };

  const remove = () => {
    if (!window.confirm(`Delete “${group.name}” and its ${options.length} options?`)) return;
    void run(async () => {
      await vendorApi.deleteOptionGroup(vendorId, group.id);
      onDeleted();
    }, "The group was not deleted.");
  };

  const addOption = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const priceDeltaKobo = parseDeltaToKobo(newOption.price);
    if (!newOption.name.trim() || priceDeltaKobo === null) return setError("Enter an option name and a valid extra price in naira (0 for free).");
    setError(null);
    void run(async () => {
      const created = await vendorApi.addOption(vendorId, group.id, { name: newOption.name.trim(), priceDeltaKobo, isAvailable: true });
      setOptions([...options, created]);
      setNewOption({ name: "", price: "0" });
    }, "The option was not added.");
  };

  const id = `group-${group.id}`;
  return (
    <section aria-label={`Option group ${group.name}`} className="space-y-2 rounded-xl border border-border p-3">
      <RulesFields id={id} rules={rules} setRules={setRules} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="min-h-9 px-3 text-xs" onClick={save} disabled={busy}>Save group</Button>
        <Button type="button" variant="secondary" className="min-h-9 px-3 text-xs" onClick={() => onMove(-1)} disabled={busy || !canUp} aria-label={`Move ${group.name} up`}>↑</Button>
        <Button type="button" variant="secondary" className="min-h-9 px-3 text-xs" onClick={() => onMove(1)} disabled={busy || !canDown} aria-label={`Move ${group.name} down`}>↓</Button>
        <Button type="button" variant="ghost" className="min-h-9 px-3 text-xs text-danger" onClick={remove} disabled={busy}>Delete group</Button>
      </div>
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      <ul className="space-y-2 border-t border-border pt-2">
        {options.map((o) => (
          <OptionRow key={o.id} vendorId={vendorId} option={o} busy={busy} run={run} onError={setError}
            onSaved={(saved) => setOptions(options.map((x) => (x.id === o.id ? { ...x, ...saved } : x)))}
            onDeleted={() => setOptions(options.filter((x) => x.id !== o.id))} />
        ))}
      </ul>
      <form onSubmit={addOption} className="flex flex-wrap items-end gap-2 text-xs" aria-label={`Add option to ${group.name}`}>
        <label htmlFor={`${id}-new-name`} className="flex-1">Option<TextInput id={`${id}-new-name`} value={newOption.name} onChange={(e) => setNewOption({ ...newOption, name: e.target.value })} /></label>
        <label htmlFor={`${id}-new-price`} className="w-24">Extra (₦)<TextInput id={`${id}-new-price`} inputMode="decimal" value={newOption.price} onChange={(e) => setNewOption({ ...newOption, price: e.target.value })} /></label>
        <Button type="submit" variant="secondary" className="min-h-9 px-3 text-xs" disabled={busy}>Add option</Button>
      </form>
    </section>
  );
}

function OptionRow({
  vendorId,
  option,
  busy,
  run,
  onError,
  onSaved,
  onDeleted,
}: {
  vendorId: string;
  option: BackendOptionDto;
  busy: boolean;
  run: Run;
  onError: (e: string | null) => void;
  onSaved: (o: BackendOptionDto) => void;
  onDeleted: () => void;
}) {
  const [name, setName] = useState(option.name);
  const [price, setPrice] = useState((option.priceDeltaKobo / 100).toFixed(2));
  const id = `option-${option.id}`;

  const save = (patch?: Partial<BackendOptionDto>) => {
    const priceDeltaKobo = parseDeltaToKobo(price);
    if (!name.trim() || priceDeltaKobo === null) return onError("Enter an option name and a valid extra price in naira (0 for free).");
    onError(null);
    const dto = patch ?? { name: name.trim(), priceDeltaKobo };
    void run(async () => {
      const saved = await vendorApi.updateOption(vendorId, option.id, dto);
      onSaved({ ...option, ...dto, ...saved });
    }, "The option was not saved.");
  };

  const remove = () => {
    if (!window.confirm(`Delete option “${option.name}”?`)) return;
    void run(async () => {
      await vendorApi.deleteOption(vendorId, option.id);
      onDeleted();
    }, "The option was not deleted.");
  };

  return (
    <li className="flex flex-wrap items-end gap-2 text-xs">
      <label htmlFor={`${id}-name`} className="flex-1">Option<TextInput id={`${id}-name`} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label htmlFor={`${id}-price`} className="w-24">Extra (₦)<TextInput id={`${id}-price`} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
      <label className="flex min-h-9 items-center gap-1"><input type="checkbox" checked={option.isAvailable} disabled={busy} onChange={() => save({ isAvailable: !option.isAvailable })} />Available</label>
      <Button type="button" variant="secondary" className="min-h-9 px-2 text-xs" onClick={() => save()} disabled={busy}>Save</Button>
      <Button type="button" variant="ghost" className="min-h-9 px-2 text-xs text-danger" onClick={remove} disabled={busy} aria-label={`Delete option ${option.name}`}>Delete</Button>
    </li>
  );
}
