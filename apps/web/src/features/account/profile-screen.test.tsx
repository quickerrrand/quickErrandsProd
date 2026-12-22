import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/api-client";
import { authApi } from "@/lib/api/auth.api";
import { campusApi } from "@/lib/api/campus.api";
import { runnerApi } from "@/lib/api/runner.api";
import { uploadsApi } from "@/lib/api/uploads.api";
import { ProfileScreen } from "./profile-screen";

const push = vi.fn();
const refresh = vi.fn().mockResolvedValue(undefined);
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/components/layout/buyer-page", () => ({
  BuyerPage: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/components/maps/location-picker", () => ({ LocationPicker: () => <p>picker</p> }));
vi.mock("@/features/session/session-provider", () => ({
  useSession: () => ({
    user: { id: "u1", fullName: "Amina Yusuf", email: "a@x.test", phone: "+2348031234567", roles: ["BUYER"], activeRole: "BUYER", phoneVerifiedAt: null },
    refresh,
  }),
}));

describe("ProfileScreen", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    push.mockClear();
    vi.spyOn(campusApi, "listCampuses").mockResolvedValue([{ id: "c1", name: "ABU Samaru", code: "ABU", isActive: true }]);
    vi.spyOn(campusApi, "listSavedAddresses").mockResolvedValue([
      { id: "a1", label: "Hostel", addressText: "Room 4", landmark: "Suleiman Hall", latitude: 11.1, longitude: 7.6, isDefault: true },
    ]);
  });

  it("shows API data, runner status from roles, and failed deletes", async () => {
    const user = userEvent.setup();
    vi.spyOn(campusApi, "deleteSavedAddress").mockRejectedValue(new ApiError(500, "INTERNAL", "boom"));
    render(<ProfileScreen />);
    expect(await screen.findByText("Hostel")).toBeInTheDocument();
    expect(screen.getByText("Not verified")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /apply to be a runner/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete Hostel" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn’t remove hostel/i);
  });

  it("refuses to save a place without picker coordinates", async () => {
    const user = userEvent.setup();
    const create = vi.spyOn(campusApi, "createSavedAddress");
    render(<ProfileScreen />);
    await user.click(screen.getByRole("button", { name: /add place/i }));
    await user.type(screen.getByRole("textbox", { name: "Label" }), "Library");
    await user.click(screen.getByRole("button", { name: "Save place" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/pick the location/i);
    expect(create).not.toHaveBeenCalled();
  });

  it("exports data and deletes the account with a password", async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, "exportMyData").mockResolvedValue({ email: "a@x.test" });
    const del = vi.spyOn(authApi, "deleteAccount").mockResolvedValue();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<ProfileScreen />);
    await user.click(screen.getByRole("button", { name: /privacy & security/i }));
    await user.click(screen.getByRole("button", { name: /export my data/i }));
    expect(await screen.findByLabelText("Exported data")).toHaveValue(JSON.stringify({ email: "a@x.test" }, null, 2));
    await user.type(screen.getByLabelText("Confirm with your password"), "secret-pass");
    await user.click(screen.getByRole("button", { name: "Delete my account" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/welcome"));
    expect(del).toHaveBeenCalledWith("secret-pass");
  });

  it("uploads the runner ID privately and sends only its key", async () => {
    const user = userEvent.setup();
    const upload = vi.spyOn(uploadsApi, "upload").mockResolvedValue("runner-identity/u1/abc");
    const onboard = vi.spyOn(runnerApi, "onboardRunner").mockResolvedValue({} as never);
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    render(<ProfileScreen />);
    await screen.findByText("ABU Samaru");
    await user.click(screen.getByRole("button", { name: /apply to be a runner/i }));
    await user.upload(screen.getByLabelText(/student id card/i), new File(["id"], "id.png", { type: "image/png" }));
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /submit application/i }));
    await waitFor(() => expect(onboard).toHaveBeenCalledWith({ campusId: "c1", vehicleType: "WALKER", studentIdUrl: "runner-identity/u1/abc" }));
    expect(upload.mock.calls[0][1]).toBe("RUNNER_IDENTITY");
    expect(setItem.mock.calls.some(([, value]) => String(value).includes("id.png"))).toBe(false);
  });

  it("logs out through the API", async () => {
    const user = userEvent.setup();
    const logout = vi.spyOn(authApi, "logout").mockResolvedValue();
    render(<ProfileScreen />);
    await user.click(screen.getByRole("button", { name: "Log out" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/login"));
    expect(logout).toHaveBeenCalled();
  });
  it("edits the name through the API and refreshes the session; shows server errors", async () => {
    const user = userEvent.setup();
    const update = vi
      .spyOn(authApi, "updateProfile")
      .mockRejectedValueOnce(new ApiError(400, "BAD_REQUEST", "nope"))
      .mockResolvedValueOnce({} as never);
    render(<ProfileScreen />);
    await user.click(screen.getByRole("button", { name: "Edit name" }));
    const input = screen.getByRole("textbox", { name: /full name/i });
    await user.clear(input);
    await user.type(input, "Amina B. Yusuf");
    await user.click(screen.getByRole("button", { name: "Save name" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Save name" }));
    expect(await screen.findByText("Name updated.")).toBeInTheDocument();
    expect(update).toHaveBeenLastCalledWith("Amina B. Yusuf");
    expect(refresh).toHaveBeenCalled();
  });

  it("edits a saved place without resending an unmoved pin, and sets a default", async () => {
    const user = userEvent.setup();
    vi.spyOn(campusApi, "listSavedAddresses").mockResolvedValue([
      { id: "a1", label: "Hostel", addressText: "Room 4", latitude: 11.1, longitude: 7.6, isDefault: true, accessNotes: "Gate B" },
      { id: "a2", label: "Library", addressText: "Kashim Ibrahim", latitude: 11.2, longitude: 7.7, isDefault: false },
    ]);
    const update = vi.spyOn(campusApi, "updateSavedAddress").mockResolvedValue({} as never);
    const setDefault = vi.spyOn(campusApi, "setDefaultSavedAddress").mockResolvedValue({} as never);
    render(<ProfileScreen />);
    await user.click(await screen.findByRole("button", { name: "Edit Hostel" }));
    expect(screen.getByRole("textbox", { name: /access notes/i })).toHaveValue("Gate B");
    const label = screen.getByRole("textbox", { name: "Label" });
    await user.clear(label);
    await user.type(label, "Home");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(update).toHaveBeenCalledWith("a1", { label: "Home", addressText: "Room 4", accessNotes: "Gate B" }));
    expect(await screen.findByText("Home updated.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Make Hostel default" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Make Library default" }));
    await waitFor(() => expect(setDefault).toHaveBeenCalledWith("a2"));
    expect(await screen.findByText(/library is now your default/i)).toBeInTheDocument();
  });
});
