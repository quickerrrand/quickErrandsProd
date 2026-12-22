import { describe, expect, it } from "vitest";
import { toBuyerProduct } from "@/lib/api/storefront.api";
import { groupRuleText, productOptionGroups, selectedOptions, validateOptionSelection } from "./option-groups";

const item = toBuyerProduct({
  id: "i1",
  vendorId: "v1",
  name: "Rice combo",
  priceKobo: 150000,
  isAvailable: true,
  optionGroups: [
    { id: "g2", catalogItemId: "i1", name: "Extras", minSelectable: 0, maxSelectable: 2, sortOrder: 2, options: [
      { id: "o3", name: "Plantain", priceDeltaKobo: 30000 },
      { id: "o4", name: "Egg", priceDeltaKobo: 20000 },
      { id: "o5", name: "Gone", priceDeltaKobo: 10000, isAvailable: false },
    ] },
    { id: "g1", catalogItemId: "i1", name: "Protein", minSelectable: 1, maxSelectable: 1, isRequired: true, sortOrder: 1, options: [
      { id: "o1", name: "Chicken", priceDeltaKobo: 50000 },
      { id: "o2", name: "Beef", priceDeltaKobo: 0 },
    ] },
    { id: "g3", catalogItemId: "i1", name: "Drink", minSelectable: 0, maxSelectable: 1, isRequired: true, sortOrder: 3, options: [
      { id: "o6", name: "Water", priceDeltaKobo: 10000 },
    ] },
  ],
} as never);

describe("option groups", () => {
  it("keeps every server group in sort order with its rules and only available options", () => {
    const groups = productOptionGroups(item);
    expect(groups.map((g) => [g.name, g.min, g.max])).toEqual([["Protein", 1, 1], ["Extras", 0, 2], ["Drink", 1, 1]]);
    expect(groups[1].options.map((o) => o.id)).toEqual(["o3", "o4"]);
    expect(groupRuleText(groups[0])).toBe("Required · choose 1");
    expect(groupRuleText(groups[1])).toBe("Optional · choose up to 2");
  });

  it("validates min/max per group and returns picked options for optionIds", () => {
    const groups = productOptionGroups(item);
    expect(Object.keys(validateOptionSelection(groups, {}))).toEqual(["g1", "g3"]);
    expect(validateOptionSelection(groups, { g1: ["o1"], g2: ["o3", "o4", "o5"], g3: ["o6"] })).toEqual({ g2: "Choose at most 2 for Extras." });
    const picks = { g1: ["o2"], g2: ["o4"], g3: ["o6"] };
    expect(validateOptionSelection(groups, picks)).toEqual({});
    expect(selectedOptions(groups, picks).map((o) => o.id)).toEqual(["o2", "o4", "o6"]);
  });

  it("derives groups for demo catalog items with variants and add-ons", () => {
    const groups = productOptionGroups({ id: "p", name: "P", description: "", category: "", image: "", priceMinor: 1, variants: [{ name: "Large", priceMinor: 0 }], addOns: [{ name: "Cheese", priceMinor: 5 }] });
    expect(groups.map((g) => [g.id, g.min, g.max])).toEqual([["variants", 1, 1], ["add-ons", 0, 1]]);
  });
});
