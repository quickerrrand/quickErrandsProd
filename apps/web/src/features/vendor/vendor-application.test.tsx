import { createElement } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/vendor/apply", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/layout/buyer-page", () => ({
  BuyerPage: ({ title, children }: { title: string; children: React.ReactNode }) => createElement("main", null, createElement("h1", null, title), children),
}));
vi.mock("@/lib/api/api-client", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/api-client")>()),
  getStoredToken: () => "token",
  getStoredUser: () => ({ id: "u1", phone: "+2348011112222", fullName: "Amina", email: "a@x.test", roles: [], activeRole: "BUYER" }),
}));
vi.mock("@/lib/api/campus.api", () => ({ campusApi: { listCampuses: vi.fn().mockResolvedValue([{ id: "c1", name: "ABU Samaru", code: "SAM", isActive: true }]) } }));
vi.mock("@/lib/api/admin.api", () => ({ getServiceAvailability: vi.fn() }));
vi.mock("@/lib/api/private-upload.api", () => ({ uploadPrivateFile: vi.fn().mockResolvedValue("vendor-docs/u1/abc") }));
vi.mock("@/lib/api/vendor.api", () => ({ vendorApi: { createVendor: vi.fn(), setHours: vi.fn() } }));
vi.mock("@/components/maps/location-picker", () => ({
  LocationPicker: ({ onChange }: { onChange: (v: unknown) => void }) =>
    createElement("button", { type: "button", onClick: () => onChange({ address: "Main Gate", landmark: "Main Gate kiosk", coordinates: { lat: 11.15, lng: 7.65 } }) }, "Pick location"),
}));

import { getServiceAvailability } from "@/lib/api/admin.api";
import { vendorApi } from "@/lib/api/vendor.api";
import { VendorApplication } from "./vendor-application";

beforeEach(() => {
  vi.mocked(getServiceAvailability).mockResolvedValue([{ serviceType: "COOKING_GAS", enabled: false }]);
  vi.mocked(vendorApi.createVendor).mockReset();
  vi.mocked(vendorApi.setHours).mockReset().mockResolvedValue([]);
});
afterEach(() => cleanup());

const renderApplication = () => render(createElement(VendorApplication));

async function fillBusiness(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(screen.getByLabelText("Business type"), "Shawarma & quick bites");
  await user.type(screen.getByLabelText("Business name"), "Samaru Quick Bites");
  await user.click(screen.getByRole("button", { name: "Continue" }));
  await user.click(screen.getByLabelText("Quick Bites"));
  await user.click(screen.getByRole("button", { name: "Continue" }));
  await user.selectOptions(await screen.findByLabelText("Campus"), "c1");
  await user.click(screen.getByRole("button", { name: "Pick location" }));
  await user.type(screen.getByLabelText("Short business description"), "Fresh quick bites.");
  await user.click(screen.getByRole("button", { name: "Continue" }));
}

describe("vendor application", () => {
  it("requires core business details and uses the profile phone", async () => {
    const user = userEvent.setup();
    renderApplication();
    expect(await screen.findByDisplayValue("+2348011112222")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/business type/i);
  });

  it("offers no pharmacy or laundry, and hides gas unless the server enables it", async () => {
    renderApplication();
    await screen.findByDisplayValue("+2348011112222");
    const options = Array.from((screen.getByLabelText("Service type") as HTMLSelectElement).options).map((o) => o.value);
    expect(options).toEqual(["food", "grocery"]);
  });

  it("requires consent, submits with the chosen campus/location and shows accurate success copy", async () => {
    const user = userEvent.setup();
    vi.mocked(vendorApi.createVendor).mockResolvedValue({ id: "v1" } as never);
    renderApplication();
    await fillBusiness(user);
    await user.click(screen.getByRole("button", { name: "Submit application" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Terms/);
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Submit application" }));
    expect(await screen.findByRole("heading", { name: /awaiting review/i })).toBeVisible();
    expect(vendorApi.createVendor).toHaveBeenCalledWith(expect.objectContaining({ campusId: "c1", latitude: 11.15, longitude: 7.65, phone: "+2348011112222", category: "FOOD_AND_DRINKS" }));
  }, 30_000);

  it("shows the server error and stays on the form when submission fails", async () => {
    const user = userEvent.setup();
    vi.mocked(vendorApi.createVendor).mockRejectedValue(new Error("boom"));
    renderApplication();
    await fillBusiness(user);
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Submit application" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/not submitted/);
  }, 30_000);
});
