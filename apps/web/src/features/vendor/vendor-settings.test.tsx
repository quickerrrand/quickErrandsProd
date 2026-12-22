import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";

const workspace = vi.hoisted(() => ({
  vendor: { id: "v1", name: "Mama T", category: "FOOD_AND_DRINKS", bankCode: null, bankAccountLast4: null, bankAccountChangedAt: null } as Record<string, unknown>,
  membership: { role: "OWNER", permissions: [] as string[] },
  applyVendorUpdate: vi.fn(),
}));
vi.mock("./vendor-state", async (orig) => ({
  ...(await orig<typeof import("./vendor-state")>()),
  useVendorWorkspace: () => ({ ...workspace, can: () => true }),
}));
vi.mock("@/lib/api/vendor.api", () => ({
  vendorApi: {
    listMembers: vi.fn(),
    addMember: vi.fn(),
    updateMemberRole: vi.fn(),
    removeMember: vi.fn(),
    listBanks: vi.fn(),
    resolveBankAccount: vi.fn(),
    changeBankAccount: vi.fn(),
    listVendorPayouts: vi.fn(),
    addOptionGroup: vi.fn(),
    updateOptionGroup: vi.fn(),
    deleteOptionGroup: vi.fn(),
    addOption: vi.fn(),
    updateOption: vi.fn(),
    deleteOption: vi.fn(),
  },
}));

import { ApiError } from "@/lib/api/api-client";
import { vendorApi, type BackendCatalogItemDto } from "@/lib/api/vendor.api";
import { VendorStaffPanel } from "./vendor-staff";
import { BankAccountPanel, VendorPayoutsPanel, bankHoldActive } from "./vendor-settlement";
import { OptionGroupsDialog, parseDeltaToKobo, validateGroupRules } from "./vendor-option-groups";

const api = vi.mocked(vendorApi);
beforeEach(() => {
  vi.clearAllMocks();
  workspace.membership = { role: "OWNER", permissions: [] };
  api.listMembers.mockResolvedValue([
    { id: "m0", role: "OWNER", fullName: "Mama T" },
    { id: "m1", role: "STAFF", fullName: "Bayo", phone: "+2348011111111" },
  ]);
  api.listBanks.mockResolvedValue([{ code: "058", name: "GTBank" }]);
});
afterEach(() => cleanup());

describe("Vendor staff", () => {
  it("tells the owner to ask the person to sign up when no account has that phone", async () => {
    const user = userEvent.setup();
    api.addMember.mockRejectedValue(new ApiError(404, "ACCOUNT_NOT_FOUND", "Not found"));
    render(<VendorStaffPanel />);
    await user.type(await screen.findByLabelText(/^Phone number/), "+2348099999999");
    await user.click(screen.getByRole("button", { name: "Add staff" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Ask them to sign up first");
    expect(api.addMember).toHaveBeenCalledWith("v1", { phone: "+2348099999999", role: "STAFF" });
  });

  it("changes a role only after the server confirms and keeps the old role on failure", async () => {
    const user = userEvent.setup();
    api.updateMemberRole.mockRejectedValueOnce(new ApiError(403, "FORBIDDEN", "Owner only"));
    render(<VendorStaffPanel />);
    const select = await screen.findByLabelText("Role for Bayo");
    await user.selectOptions(select, "MANAGER");
    expect(await screen.findByRole("alert")).toHaveTextContent("Owner only");
    expect(select).toHaveValue("STAFF");
  });

  it("hides staff management from non-owners", async () => {
    workspace.membership = { role: "MANAGER", permissions: [] };
    render(<VendorStaffPanel />);
    expect(await screen.findByText("Bayo")).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Phone number/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Not available yet/)).not.toBeInTheDocument();
  });
});

describe("Vendor bank account", () => {
  it("shows the bank-resolved account name before asking for the password, then saves", async () => {
    const user = userEvent.setup();
    api.resolveBankAccount.mockResolvedValue({ accountName: "MAMA T KITCHEN" });
    api.changeBankAccount.mockResolvedValue({ bankCode: "058", bankAccountLast4: "6789", bankAccountChangedAt: "2026-12-22T10:00:00Z" });
    render(<BankAccountPanel />);
    await user.selectOptions(await screen.findByLabelText("Bank"), "058");
    await user.type(screen.getByLabelText("Account number"), "0123456789");
    expect(screen.queryByLabelText("Your password")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Verify account name" }));
    expect(await screen.findByText("MAMA T KITCHEN")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Your password"), "secret-pass");
    await user.click(screen.getByRole("button", { name: "Confirm bank account" }));
    await waitFor(() => expect(api.changeBankAccount).toHaveBeenCalledWith("v1", { bankCode: "058", accountNumber: "0123456789", password: "secret-pass", accountName: "MAMA T KITCHEN" }));
    expect(workspace.applyVendorUpdate).toHaveBeenCalled();
  });

  it("does not offer to save when the name check fails", async () => {
    const user = userEvent.setup();
    api.resolveBankAccount.mockRejectedValue(new ApiError(422, "INVALID_ACCOUNT", "Could not resolve account"));
    render(<BankAccountPanel />);
    await user.selectOptions(await screen.findByLabelText("Bank"), "058");
    await user.type(screen.getByLabelText("Account number"), "0123456789");
    await user.click(screen.getByRole("button", { name: "Verify account name" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not resolve account");
    expect(screen.queryByLabelText("Your password")).not.toBeInTheDocument();
  });

  it("applies the 48h hold only within 48 hours of the change", () => {
    const now = Date.parse("2026-12-22T12:00:00Z");
    expect(bankHoldActive("2026-12-21T12:00:01Z", now)).toBe(true);
    expect(bankHoldActive("2026-12-20T11:59:59Z", now)).toBe(false);
    expect(bankHoldActive(null, now)).toBe(false);
  });
});

describe("Vendor payouts", () => {
  it("says payouts are paused until launch approval when the server has not enabled them", async () => {
    api.listVendorPayouts.mockResolvedValue({ payouts: [{ id: "p1", amountKobo: 250000, status: "HELD" }], payoutsEnabled: false });
    render(<VendorPayoutsPanel />);
    expect(await screen.findByText(/Payouts paused until launch approval/)).toBeInTheDocument();
    expect(screen.getByText("HELD")).toBeInTheDocument();
  });
});

describe("Catalog option groups", () => {
  const item: BackendCatalogItemDto = {
    id: "i1", vendorId: "v1", name: "Jollof", priceKobo: 150000, isAvailable: true,
    optionGroups: [
      { id: "g1", catalogItemId: "i1", name: "Protein", minSelectable: 1, maxSelectable: 1, sortOrder: 0, options: [{ id: "o1", groupId: "g1", name: "Beef", priceDeltaKobo: 50000, isAvailable: true }] },
      { id: "g2", catalogItemId: "i1", name: "Extras", minSelectable: 0, maxSelectable: 3, sortOrder: 1, options: [] },
    ],
  };

  it("validates rules and naira deltas", () => {
    expect(validateGroupRules({ name: "Size", isRequired: true, min: 0, max: 1 })).toMatch(/required/i);
    expect(validateGroupRules({ name: "Size", isRequired: false, min: 2, max: 1 })).toMatch(/Min/);
    expect(validateGroupRules({ name: "Size", isRequired: true, min: 1, max: 1 })).toBeNull();
    expect(parseDeltaToKobo("0")).toBe(0);
    expect(parseDeltaToKobo("150.50")).toBe(15050);
    expect(parseDeltaToKobo("-5")).toBeNull();
  });

  it("saves group rules with the contract field names", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    api.updateOptionGroup.mockResolvedValue({ ...item.optionGroups![1], maxSelectable: 2 });
    render(<OptionGroupsDialog vendorId="v1" item={item} onChange={onChange} onClose={() => {}} />);
    const extras = screen.getByRole("region", { name: "Option group Extras" });
    await user.clear(within(extras).getByLabelText("Max"));
    await user.type(within(extras).getByLabelText("Max"), "2");
    await user.click(within(extras).getByRole("button", { name: "Save group" }));
    await waitFor(() => expect(api.updateOptionGroup).toHaveBeenCalledWith("v1", "g2", { name: "Extras", isRequired: false, minSelections: 0, maxSelections: 2 }));
    expect(onChange).toHaveBeenCalled();
  });

  it("reorders via sortOrder and rolls back when the server rejects", async () => {
    const user = userEvent.setup();
    api.updateOptionGroup.mockRejectedValue(new ApiError(500, "ERR", "Reorder failed"));
    render(<OptionGroupsDialog vendorId="v1" item={item} onChange={() => {}} onClose={() => {}} />);
    await user.click(screen.getByRole("button", { name: "Move Extras up" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Reorder failed");
    const names = screen.getAllByRole("region").map((r) => r.getAttribute("aria-label"));
    expect(names).toEqual(["Option group Protein", "Option group Extras"]);
  });

  it("adds an option with the price delta in kobo", async () => {
    const user = userEvent.setup();
    api.addOption.mockResolvedValue({ id: "o2", groupId: "g2", name: "Plantain", priceDeltaKobo: 20000, isAvailable: true });
    render(<OptionGroupsDialog vendorId="v1" item={item} onChange={() => {}} onClose={() => {}} />);
    const extras = screen.getByRole("region", { name: "Option group Extras" });
    await user.type(within(extras).getAllByLabelText("Option").at(-1)!, "Plantain");
    const price = within(extras).getAllByLabelText("Extra (₦)").at(-1)!;
    await user.clear(price);
    await user.type(price, "200");
    await user.click(within(extras).getByRole("button", { name: "Add option" }));
    await waitFor(() => expect(api.addOption).toHaveBeenCalledWith("v1", "g2", { name: "Plantain", priceDeltaKobo: 20000, isAvailable: true }));
    expect(await within(extras).findByDisplayValue("Plantain")).toBeInTheDocument();
  });

  it("keeps a group when delete fails", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    api.deleteOptionGroup.mockRejectedValue(new ApiError(409, "IN_USE", "Group is used by open orders"));
    render(<OptionGroupsDialog vendorId="v1" item={item} onChange={() => {}} onClose={() => {}} />);
    await user.click(within(screen.getByRole("region", { name: "Option group Protein" })).getByRole("button", { name: "Delete group" }));
    expect(await screen.findByText("Group is used by open orders")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Option group Protein" })).toBeInTheDocument();
  });
});
