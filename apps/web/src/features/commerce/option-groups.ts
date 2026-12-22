import type { Product, ProductOption } from "./catalog";

export interface ProductOptionGroup {
  id: string;
  name: string;
  /** Minimum picks; 0 means optional. */
  min: number;
  /** Maximum picks; 1 renders as radio buttons. */
  max: number;
  options: ProductOption[];
}

/** Stable key for an option: server id when known, name for local demo catalog items. */
export const optionKey = (option: ProductOption) => option.id ?? option.name;

/** Server groups when present; otherwise the demo catalog's variants (pick one) and add-ons (any). */
export function productOptionGroups(product: Product): ProductOptionGroup[] {
  if (product.optionGroups) return product.optionGroups;
  const groups: ProductOptionGroup[] = [];
  if (product.variants?.length) groups.push({ id: "variants", name: "Choose a size or serving", min: 1, max: 1, options: product.variants });
  const addOns = [...new Map((product.addOns ?? product.options ?? []).map((option) => [option.name, option])).values()];
  if (addOns.length) groups.push({ id: "add-ons", name: "Add-ons", min: 0, max: addOns.length, options: addOns });
  return groups;
}

export function groupRuleText(group: ProductOptionGroup): string {
  if (group.max === 1) return group.min >= 1 ? "Required · choose 1" : "Optional · choose up to 1";
  if (group.min >= 1) return group.min === group.max ? `Required · choose ${group.min}` : `Required · choose ${group.min}–${group.max}`;
  return `Optional · choose up to ${group.max}`;
}

/** Per-group error for the current picks, keyed by group id. Empty means the selection is valid. */
export function validateOptionSelection(groups: ProductOptionGroup[], picks: Record<string, string[]>): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const group of groups) {
    const count = (picks[group.id] ?? []).length;
    if (count < group.min) errors[group.id] = group.min === 1 ? `Choose an option for ${group.name}.` : `Choose at least ${group.min} for ${group.name}.`;
    else if (count > group.max) errors[group.id] = `Choose at most ${group.max} for ${group.name}.`;
  }
  return errors;
}

/** Selected options in group order (what is priced and sent as optionIds). */
export function selectedOptions(groups: ProductOptionGroup[], picks: Record<string, string[]>): ProductOption[] {
  return groups.flatMap((group) => group.options.filter((option) => (picks[group.id] ?? []).includes(optionKey(option))));
}
