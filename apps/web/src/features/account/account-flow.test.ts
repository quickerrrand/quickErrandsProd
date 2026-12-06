import { createElement } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BuyerDemoProvider } from "@/features/buyer-state/buyer-demo-provider";
import { initialBuyerDemoState } from "@/lib/buyer/fixtures";
import { buyerDemoReducer } from "@/lib/buyer/reducer";
import { authApi } from "@/lib/api";
import { ProfileScreen } from "./profile-screen";

const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/profile",
  useRouter: () => ({ push: pushMock }),
}));

afterEach(() => cleanup());

describe("buyer account demo flows", () => {
  it("signs in and updates the buyer profile", () => {
    const signedIn = buyerDemoReducer(initialBuyerDemoState, {
      type: "SIGN_IN",
    });
    const updated = buyerDemoReducer(signedIn, {
      type: "UPDATE_PROFILE",
      profile: {
        firstName: "Zainab",
        email: "zainab@example.test",
        phone: "+234 811 111 1111",
      },
    });
    expect(updated.isSignedIn).toBe(true);
    expect(updated.profile).toMatchObject({
      firstName: "Zainab",
      email: "zainab@example.test",
      phone: "+234 811 111 1111",
    });
  });

  it("approves a structured quote and adds it to the single-vendor cart", () => {
    const next = buyerDemoReducer(initialBuyerDemoState, {
      type: "APPROVE_QUOTE",
      conversationId: "conversation-store",
      cartItem: {
        id: "quote-golden-morn",
        productId: "quote-golden-morn",
        vendorId: "samaru",
        vendorName: "Samaru Provisions",
        name: "Golden Morn 900g",
        image: "/images/catalog/catalog-milk.webp",
        unitPriceMinor: 450000,
        quantity: 1,
        options: ["Vendor quote"],
      },
    });
    expect(next.cart[0]).toMatchObject({
      name: "Golden Morn 900g",
      quantity: 1,
    });
    expect(
      next.conversations.find((item) => item.id === "conversation-store")
        ?.quote?.status,
    ).toBe("approved");
  });

  it("keeps scheduled orders distinct when filtering account data", () => {
    const scheduled = initialBuyerDemoState.orders.filter(
      (order) => order.status === "scheduled",
    );
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0].scheduledWindow).toBeTruthy();
  });

  it("updates buyer campus and notifications without changing runner identity", () => {
    const campusUpdated = buyerDemoReducer(initialBuyerDemoState, {
      type: "UPDATE_PROFILE",
      profile: {
        campus: "Outside service zone (preview)",
        notificationsEnabled: false,
      },
    });

    expect(campusUpdated.profile).toMatchObject({
      campus: "Outside service zone (preview)",
      notificationsEnabled: false,
    });
    expect(campusUpdated.runnerProfile).toEqual(
      initialBuyerDemoState.runnerProfile,
    );
  });

  it("submits a runner application without granting runner access", () => {
    const next = buyerDemoReducer(initialBuyerDemoState, {
      type: "SUBMIT_RUNNER_APPLICATION",
      submittedAt: "2026-10-31T10:00:00.000Z",
      application: {
        studentId: "ABU/SCI/2024/0123",
        transport: "Bicycle",
        services: ["food", "package"],
        gasOptIn: true,
        safetyAcknowledged: true,
        ageConfirmed: true,
        termsAccepted: true,
        zones: ["Main Campus & Faculties"],
        profilePhoto: "data:image/png;base64,photo",
        identityDocument: {
          type: "Student ID Card",
          fileName: "student-id.png",
          preview: "data:image/png;base64,id",
        },
      },
    });

    expect(next.profile.isRunner).toBe(false);
    expect(next.profile.runnerApplication).toMatchObject({
      status: "submitted",
      studentId: "ABU/SCI/2024/0123",
      gasOptIn: true,
    });
    expect(next.runnerProfile.kyc.status).toBe("pending");
    expect(next.runnerProfile.work.gasStatus).toBe("pending");
  });

  it("activates runner access only after an admin approval action", () => {
    const submitted = buyerDemoReducer(initialBuyerDemoState, {
      type: "SUBMIT_RUNNER_APPLICATION",
      submittedAt: "2026-10-31T10:00:00.000Z",
      application: {
        studentId: "ABU/SCI/2024/0123",
        transport: "Bicycle",
        services: ["food"],
        gasOptIn: false,
        safetyAcknowledged: false,
        ageConfirmed: true,
        termsAccepted: true,
        zones: ["Main Campus & Faculties"],
        profilePhoto: "data:image/png;base64,photo",
        identityDocument: { type: "National ID", fileName: "national-id.png", preview: "data:image/png;base64,id" },
      },
    });
    const approved = buyerDemoReducer(submitted, {
      type: "REVIEW_RUNNER_APPLICATION",
      status: "approved",
    });

    expect(approved.profile.isRunner).toBe(true);
    expect(approved.profile.runnerApplication?.status).toBe("approved");
    expect(approved.runnerProfile.kyc.status).toBe("verified");
  });

  it("preserves saved-place add, edit, default and delete behavior", () => {
    const added = buyerDemoReducer(initialBuyerDemoState, {
      type: "ADD_PLACE",
      place: {
        id: "place-library",
        label: "Library",
        address: "Kashim Ibrahim Library",
      },
    });
    const edited = buyerDemoReducer(added, {
      type: "UPDATE_PLACE",
      place: {
        id: "place-library",
        label: "Main Library",
        address: "Kashim Ibrahim Library Complex",
      },
    });
    const defaulted = buyerDemoReducer(edited, {
      type: "SET_DEFAULT_PLACE",
      placeId: "place-library",
    });
    const removed = buyerDemoReducer(defaulted, {
      type: "REMOVE_PLACE",
      placeId: "place-department",
    });

    expect(
      defaulted.profile.places.find((place) => place.id === "place-library"),
    ).toMatchObject({
      label: "Main Library",
      address: "Kashim Ibrahim Library Complex",
      isDefault: true,
    });
    expect(removed.profile.places.some((place) => place.id === "place-department"))
      .toBe(false);
  });

  it("renders the merged profile groups and direct account destinations", () => {
    window.localStorage.clear();
    render(
      createElement(
        BuyerDemoProvider,
        null,
        createElement(ProfileScreen),
      ),
    );

    expect(screen.getByRole("heading", { name: "Account" })).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Activity & payments" }),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Help & support" }),
    ).toBeVisible();
    expect(
      screen
        .getAllByRole("link", { name: /Orders/ })
        .some((link) => link.getAttribute("href") === "/orders"),
    ).toBe(true);
    expect(
      screen
        .getAllByRole("link", { name: /Wallet/ })
        .some((link) => link.getAttribute("href") === "/wallet"),
    ).toBe(true);
    expect(
      screen
        .getAllByRole("link", { name: /Messages/ })
        .some((link) => link.getAttribute("href") === "/messages"),
    ).toBe(true);
  });

  it("updates campus and exposes notification toggle state", async () => {
    window.localStorage.clear();
    const user = userEvent.setup();
    render(
      createElement(
        BuyerDemoProvider,
        null,
        createElement(ProfileScreen),
      ),
    );

    await user.selectOptions(
      screen.getByLabelText("Campus location"),
      "Outside service zone (preview)",
    );
    expect(screen.getByLabelText("Campus location")).toHaveValue(
      "Outside service zone (preview)",
    );

    const notifications = screen.getByRole("button", {
      name: /Notifications/,
    });
    expect(notifications).toHaveAttribute("aria-pressed", "true");
    await user.click(notifications);
    expect(notifications).toHaveAttribute("aria-pressed", "false");
  });

  it("requires a new default before the current default place can be deleted", () => {
    window.localStorage.clear();
    render(
      createElement(
        BuyerDemoProvider,
        null,
        createElement(ProfileScreen),
      ),
    );

    const defaultPlace = screen.getByText("Hostel").closest("article");
    const otherPlace = screen.getByText("Department").closest("article");
    expect(defaultPlace).not.toBeNull();
    expect(otherPlace).not.toBeNull();
    expect(
      within(defaultPlace as HTMLElement).getByRole("button", {
        name: "Delete",
      }),
    ).toBeDisabled();
    expect(
      within(otherPlace as HTMLElement).getByRole("button", {
        name: "Delete",
      }),
    ).toBeEnabled();
  });

  it("opens the Report an Issue modal and submits an incident report", async () => {
    window.localStorage.clear();
    const user = userEvent.setup();
    render(
      createElement(
        BuyerDemoProvider,
        null,
        createElement(ProfileScreen),
      ),
    );

    const reportBtn = screen.getByRole("button", {
      name: /Report an Issue/,
    });
    await user.click(reportBtn);

    expect(
      screen.getByRole("heading", { name: "Report an Issue" }),
    ).toBeVisible();

    const descInput = screen.getByPlaceholderText(
      /Describe the incident clearly/,
    );
    await user.type(descInput, "Test incident details");

    const submitBtn = screen.getByRole("button", {
      name: "Submit report",
    });
    await user.click(submitBtn);

    expect(
      screen.getByText(/Your issue report has been submitted/),
    ).toBeVisible();
  });

  it("logs out the user, triggers auth cleanup, and navigates to the login screen", async () => {
    window.localStorage.clear();
    const logoutSpy = vi.spyOn(authApi, "logout").mockResolvedValue(undefined);
    pushMock.mockClear();

    const user = userEvent.setup();
    render(
      createElement(
        BuyerDemoProvider,
        null,
        createElement(ProfileScreen),
      ),
    );

    const logoutBtn = screen.getByRole("button", { name: /Log out/ });
    expect(logoutBtn).toBeVisible();
    await user.click(logoutBtn);

    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(pushMock).toHaveBeenCalledWith("/login");
  });
});

