import { describe, expect, it } from "vitest";
import { initialBuyerDemoState } from "@/lib/buyer/fixtures";
import { buyerDemoReducer } from "@/lib/buyer/reducer";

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
});
