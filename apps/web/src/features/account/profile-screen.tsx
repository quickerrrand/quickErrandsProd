"use client";

import Image from "next/image";
import Link from "next/link";
import {
  AlertCircle,
  Bell,
  Building2,
  Camera,
  ChevronRight,
  ClipboardList,
  Clock3,
  CreditCard,
  Bike,
  Fuel,
  House,
  LockKeyhole,
  LogOut,
  MapPin,
  MessageCircle,
  Pencil,
  Plus,
  ShieldCheck,
  UserRound,
  WalletCards,
  X,
} from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { BuyerPage } from "@/components/layout/buyer-page";
import { Button, ButtonLink } from "@/components/ui/button";
import { FormField, SelectInput, TextArea, TextInput } from "@/components/ui/form-field";
import { useBuyerDemo } from "@/features/buyer-state/buyer-demo-provider";
import { useSession } from "@/features/session/session-provider";
import {
  authApi,
  campusApi,
  getStoredToken,
  runnerApi,
  toPrivateRunnerSubmissionRef,
} from "@/lib/api";
import { formatNaira } from "@/lib/buyer/format";
import { routes } from "@/lib/routes";
import { imageKitApi } from "@/lib/api/imagekit.api";
import type { RunnerApplication, RunnerService, SavedPlace } from "@/lib/buyer/types";

type Panel =
  | "payment"
  | "privacy"
  | "account"
  | "help"
  | "support"
  | "safety"
  | "feedback"
  | "runner"
  | "issue";

export function ProfileScreen() {
  const router = useRouter();
  const {
    state,
    dispatch,
    addPlace,
    updatePlace,
    removePlace,
    setDefaultPlace,
  } = useBuyerDemo();
  const { user: sessionUser } = useSession();
  const profile = sessionUser
    ? {
        ...state.profile,
        firstName: sessionUser.fullName.split(" ")[0] || "User",
        lastName: sessionUser.fullName.split(" ").slice(1).join(" "),
        email: sessionUser.email,
        phone: sessionUser.phone,
      }
    : state.profile;
  const [editing, setEditing] = useState(false);
  const [addingPlace, setAddingPlace] = useState(false);
  const [editingPlace, setEditingPlace] = useState<SavedPlace | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [notice, setNotice] = useState("");
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (sessionUser) {
      campusApi
        .listSavedAddresses()
        .then((remotePlaces) => {
          if (remotePlaces && remotePlaces.length > 0) {
            remotePlaces.forEach((rp: any) => {
              if (!profile.places.some((p) => p.id === rp.id || p.label === rp.label)) {
                addPlace({
                  id: rp.id,
                  label: rp.label,
                  address: rp.addressText,
                  landmark: rp.landmark || "",
                  instructions: rp.deliveryInstructions || rp.accessNotes || "",
                  isDefault: rp.isDefault,
                });
              }
            });
          }
        })
        .catch(() => {});
    }
  }, [sessionUser?.id]);

  async function handleLogout() {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await authApi.logout();
    } catch (err) {
      console.warn("Logout request failed, cleaning local session:", err);
    } finally {
      dispatch({ type: "SIGN_OUT" });
      if (typeof window !== "undefined") {
        window.localStorage.removeItem("quickerrand-buyer-demo-v1");
      }
      setIsLoggingOut(false);
      router.push(routes.login);
    }
  }
  const completedOrders = state.orders.filter(
    (order) => order.status === "completed",
  ).length;
  const activeOrders = state.orders.filter(
    (order) => order.status === "active" || order.status === "scheduled",
  ).length;
  const refundRecords = state.walletActivities.filter(
    (activity) => activity.kind === "refund",
  ).length;

  async function changeAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setNotice("Please choose a valid image file.");
      event.target.value = "";
      return;
    }
    if (file.size > 1_500_000) {
      setNotice("Please choose a profile image smaller than 1.5 MB.");
      event.target.value = "";
      return;
    }
    try {
      setNotice("Uploading profile photo...");
      const uploadRes = await imageKitApi.upload(file, { folder: "/quickerrand/avatars" });
      dispatch({ type: "UPDATE_PROFILE", profile: { avatar: uploadRes.url } });
      setNotice("Profile photo updated.");
    } catch {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result !== "string") return;
        dispatch({ type: "UPDATE_PROFILE", profile: { avatar: reader.result } });
        setNotice("Profile photo updated.");
      };
      reader.onerror = () => setNotice("The selected image could not be loaded.");
      reader.readAsDataURL(file);
    }
    event.target.value = "";
  }

  function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    dispatch({
      type: "UPDATE_PROFILE",
      profile: {
        firstName: String(data.get("firstName")),
        lastName: String(data.get("lastName")),
        email: String(data.get("email")),
        phone: String(data.get("phone")),
      },
    });
    setEditing(false);
    setNotice("Your profile details have been updated.");
  }
  async function savePlace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const place = {
      label: String(data.get("label")),
      address: String(data.get("address")),
      landmark: String(data.get("landmark")),
      instructions: String(data.get("instructions")),
    };
    if (editingPlace) {
      updatePlace({ ...editingPlace, ...place });
      setEditingPlace(null);
      setNotice("Saved place updated.");
    } else {
      let createdId: string | undefined;
      const token = getStoredToken();
      if (token && process.env.NODE_ENV !== "test") {
        try {
          const res = await campusApi.createSavedAddress({
            label: place.label,
            campusId: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01",
            addressText: place.address,
            latitude: 11.152,
            longitude: 7.649,
            accessNotes: [place.landmark, place.instructions].filter(Boolean).join(" · "),
            isDefault: profile.places.length === 0,
          });
          createdId = res.id;
        } catch (err) {
          console.warn("Backend saved address creation notice:", err);
        }
      }
      addPlace({ ...place, id: createdId, isDefault: profile.places.length === 0 });
      setAddingPlace(false);
      setNotice("Saved place added.");
    }
  }

  return (
    <BuyerPage
      eyebrow="Account"
      title="Profile"
      description="Manage your personal details, places, preferences and account settings."
    >
      {notice && (
        <div
          className="mb-5 flex items-center justify-between gap-4 rounded-xl border border-success/20 bg-success-soft px-4 py-3 text-sm text-success"
          role="status"
        >
          <span>{notice}</span>
          <button
            className="rounded p-1 hover:bg-surface"
            onClick={() => setNotice("")}
            aria-label="Dismiss message"
          >
            <X className="size-4" />
          </button>
        </div>
      )}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(330px,.95fr)]">
        <div className="space-y-5">
          <section className="rounded-card border border-border bg-surface p-5 sm:p-6">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <div className="relative shrink-0">
                <Image
                  className="size-22 rounded-full object-cover ring-4 ring-surface-brand-soft"
                  src={profile.avatar}
                  width={88}
                  height={88}
                  alt={`${profile.firstName} ${profile.lastName}`}
                  unoptimized={profile.avatar.startsWith("data:")}
                />
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={changeAvatar}
                />
                <button
                  type="button"
                  className="absolute -bottom-1 -right-1 grid size-11 place-items-center rounded-full border-2 border-surface bg-surface-brand-soft text-action hover:bg-surface-subtle"
                  onClick={() => avatarInputRef.current?.click()}
                  aria-label="Change profile photo"
                  title="Change profile photo"
                >
                  <Camera className="size-4" />
                </button>
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-xl font-semibold tracking-[-0.01em]">
                  {profile.firstName} {profile.lastName}
                </h2>
                <div className="mt-2 space-y-1.5 text-sm text-text-muted">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>{profile.email}</span>
                  </p>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>{profile.phone}</span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    <MapPin className="size-4" />
                    {profile.campus}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <span className="rounded-full bg-surface-brand-soft px-2.5 py-1 text-xs font-medium text-action">
                      Buyer
                    </span>
                    <span className="rounded-full bg-surface-subtle px-2.5 py-1 text-xs font-medium text-text-muted">
                      {state.isSignedIn ? "Demo account" : "Guest access"}
                    </span>
                  </div>
                </div>
              </div>
              <Button
                variant="secondary"
                className="shrink-0"
                onClick={() => setEditing(true)}
              >
                <Pencil className="size-4" />
                Edit profile
              </Button>
            </div>
          </section>

          <section
            className="grid grid-cols-3 divide-x divide-border overflow-hidden rounded-card border border-border bg-surface"
            aria-label="Buyer activity summary"
          >
            {[
              [
                "Completed",
                completedOrders,
                <ClipboardList key="completed" className="size-4" />,
              ],
              [
                "Active",
                activeOrders,
                <Clock3 key="active" className="size-4" />,
              ],
              [
                "Refunds",
                refundRecords,
                <WalletCards key="refunds" className="size-4" />,
              ],
            ].map(([label, value, icon]) => (
              <div
                key={String(label)}
                className="min-w-0 px-2 py-4 text-center sm:px-4"
              >
                <span
                  className="mx-auto grid size-8 place-items-center rounded-lg bg-surface-brand-soft text-action"
                  aria-hidden="true"
                >
                  {icon}
                </span>
                <strong className="mt-2 block text-lg font-medium tabular-nums">
                  {value}
                </strong>
                <span className="block truncate text-xs text-text-muted">
                  {label}
                </span>
              </div>
            ))}
          </section>

          <section className="rounded-card border border-border bg-surface p-5 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="font-semibold">Saved places</h2>
                <p className="mt-1 text-sm text-text-muted">
                  Use a familiar location at checkout for faster ordering.
                </p>
              </div>
              <Button className="shrink-0" onClick={() => setAddingPlace(true)}>
                <Plus className="size-4" />
                Add location
              </Button>
            </div>
            <div className="mt-5 divide-y divide-border overflow-hidden rounded-xl border border-border">
              {profile.places.map((place) => (
                <article
                  key={place.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-brand-soft text-action">
                    {place.label.toLowerCase().includes("department") ? (
                      <Building2 className="size-5" />
                    ) : (
                      <House className="size-5" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-medium">{place.label}</h3>
                      {place.isDefault && (
                        <span className="rounded-full bg-success-soft px-2 py-0.5 text-xs font-medium text-success">
                          Default
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-text-muted">
                      {place.address}
                    </p>
                    {(place.landmark || place.instructions) && (
                      <p className="mt-1 text-xs leading-5 text-text-muted">
                        {[place.landmark, place.instructions]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 sm:justify-end">
                    <button
                      className="min-h-11 rounded-lg px-2.5 text-xs font-medium text-action hover:bg-surface-brand-soft disabled:text-text-muted"
                      onClick={() => setDefaultPlace(place.id)}
                      disabled={place.isDefault}
                    >
                      Set default
                    </button>
                    <button
                      className="min-h-11 rounded-lg border border-border px-3 text-sm hover:bg-surface-subtle"
                      onClick={() => setEditingPlace(place)}
                    >
                      Edit
                    </button>
                    {profile.places.length > 1 && (
                      <button
                        className="min-h-11 rounded-lg px-2 text-sm text-danger hover:bg-danger-soft disabled:cursor-not-allowed disabled:text-text-muted disabled:hover:bg-transparent"
                        disabled={place.isDefault}
                        title={
                          place.isDefault
                            ? "Set another location as default before deleting this one"
                            : `Delete ${place.label}`
                        }
                        onClick={() => {
                          const token = getStoredToken();
                          if (token && place.id.includes("-") && process.env.NODE_ENV !== "test") {
                            campusApi.deleteSavedAddress(place.id).catch(() => {});
                          }
                          removePlace(place.id);
                          setNotice(
                            `${place.label} removed from saved places.`,
                          );
                        }}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section className="rounded-card border border-border bg-surface p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <span className="grid size-11 place-items-center rounded-full bg-surface-brand-soft text-action">
                  <UserRound className="size-5" />
                </span>
                <div>
                  <h2 className="font-semibold">Earn as a Runner</h2>
                  <p className="mt-1 text-sm text-text-muted">
                    Complete errands around campus and earn money.
                  </p>
                </div>
              </div>
              {profile.isRunner || profile.email === "runner@quickerrand.app" ? (
                <ButtonLink variant="secondary" href={routes.runner.dashboard}>
                  Switch to Runner <ChevronRight className="size-4" />
                </ButtonLink>
              ) : profile.runnerApplication?.status === "submitted" || profile.runnerApplication?.status === "under_review" ? (
                <div className="rounded-xl bg-warning-soft px-3 py-2 text-right text-xs text-text-muted">
                  <p className="font-medium text-text">{profile.runnerApplication.status === "submitted" ? "Application submitted" : "Application under review"}</p>
                  <p className="mt-0.5">We will notify you after verification.</p>
                </div>
              ) : profile.runnerApplication?.status === "changes_requested" || profile.runnerApplication?.status === "rejected" ? (
                <Button variant="secondary" onClick={() => setPanel("runner")}>
                  {profile.runnerApplication.status === "changes_requested" ? "Update application" : "Apply again"} <ChevronRight className="size-4" />
                </Button>
              ) : (
                <Button variant="secondary" onClick={() => setPanel("runner")}>
                  Become a Runner <ChevronRight className="size-4" />
                </Button>
              )}
            </div>
          </section>

          <section className="rounded-card border border-border bg-surface p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <span className="grid size-11 place-items-center rounded-full bg-surface-brand-soft text-action">
                  <Building2 className="size-5" />
                </span>
                <div>
                  <h2 className="font-semibold">Grow as a Vendor</h2>
                  <p className="mt-1 text-sm text-text-muted">
                    Apply to sell food, drinks, snacks, bakery items and more.
                  </p>
                </div>
              </div>
              <ButtonLink variant="secondary" href={routes.vendor.apply}>
                Become a Vendor <ChevronRight className="size-4" />
              </ButtonLink>
            </div>
          </section>

          <section className="rounded-card border border-border bg-surface p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-semibold">Recent activity</h2>
                <p className="mt-1 text-sm text-text-muted">
                  Your latest orders and errand requests.
                </p>
              </div>
              <Link
                href={routes.orders}
                className="text-sm font-medium text-action hover:underline"
              >
                View all
              </Link>
            </div>
            <div className="mt-4 divide-y divide-border">
              {state.orders.slice(0, 3).map((order) => (
                <Link
                  key={order.id}
                  href={routes.order(order.id)}
                  className="flex items-center gap-3 py-3 first:pt-0 hover:bg-surface-subtle"
                >
                  <span className="grid size-9 place-items-center rounded-lg bg-surface-brand-soft text-action">
                    <WalletCards className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {order.title}
                    </span>
                    <span className="mt-0.5 block text-xs text-text-muted">
                      {order.id} ·{" "}
                      {new Intl.DateTimeFormat("en-NG", {
                        day: "numeric",
                        month: "short",
                      }).format(new Date(order.placedAt))}
                    </span>
                  </span>
                  <span className="hidden text-xs text-text-muted sm:inline">
                    {formatNaira(order.totalMinor)}
                  </span>
                  <StatusLabel status={order.status} />
                  <ChevronRight className="size-4 text-text-muted" />
                </Link>
              ))}
            </div>
          </section>
        </div>

        <div className="space-y-5">
          <SettingsGroup title="Account">
            <div className="flex min-h-17 flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center">
              <span className="flex min-w-0 flex-1 items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-brand-soft text-action">
                  <MapPin className="size-5" />
                </span>
                <span>
                  <span className="block text-sm font-medium">
                    Campus location
                  </span>
                  <span className="mt-0.5 block text-xs text-text-muted">
                    Select your current service area
                  </span>
                </span>
              </span>
              <label className="sr-only" htmlFor="profile-campus">
                Campus location
              </label>
              <select
                id="profile-campus"
                value={profile.campus}
                onChange={(event) => {
                  dispatch({
                    type: "UPDATE_PROFILE",
                    profile: { campus: event.target.value },
                  });
                  setNotice("Campus service area updated.");
                }}
                className="min-h-11 rounded-xl border border-border bg-surface px-3 text-sm"
              >
                <option value="ABU Samaru, Zaria">ABU Samaru, Zaria</option>
                <option value="Outside service zone (preview)">
                  Outside service zone (preview)
                </option>
              </select>
            </div>
            <SettingsRow
              icon={<UserRound className="size-5" />}
              title="Personal information"
              description="Name, phone number, email and campus"
              onClick={() => setEditing(true)}
            />
            <SettingsRow
              icon={<Bell className="size-5" />}
              title="Notifications"
              description={
                profile.notificationsEnabled
                  ? "Order updates, messages and promotions are on"
                  : "Notifications are paused"
              }
              pressed={profile.notificationsEnabled}
              onClick={() => {
                dispatch({
                  type: "UPDATE_PROFILE",
                  profile: {
                    notificationsEnabled: !profile.notificationsEnabled,
                  },
                });
                setNotice(
                  `Notifications turned ${profile.notificationsEnabled ? "off" : "on"}.`,
                );
              }}
            />
            <SettingsRow
              icon={<LockKeyhole className="size-5" />}
              title="Privacy & security"
              description="Password, connected accounts and data"
              onClick={() => setPanel("privacy")}
            />
            <SettingsRow
              icon={<ShieldCheck className="size-5" />}
              title="Account details"
              description="View and manage your account"
              onClick={() => setPanel("account")}
            />
          </SettingsGroup>
          <SettingsGroup title="Activity & payments">
            <SettingsLink
              icon={<ClipboardList className="size-5" />}
              title="Orders"
              description="Track current and past requests"
              href={routes.orders}
            />
            <SettingsLink
              icon={<WalletCards className="size-5" />}
              title="Wallet"
              description="Refund history and payment activity"
              href={routes.wallet}
            />
            <SettingsRow
              icon={<CreditCard className="size-5" />}
              title="Payment preferences"
              description="Manage your payment methods"
              onClick={() => setPanel("payment")}
            />
          </SettingsGroup>
          <SettingsGroup
            title="Help & support"
            subtitle="Assistance, safety & incident reporting"
          >
            <SettingsLink
              icon={<MessageCircle className="size-5" />}
              iconContainerClassName="grid size-10 shrink-0 place-items-center rounded-xl bg-[#edf7ef] text-[#168347]"
              title="Messages"
              description="Buyer & vendor conversations"
              href={routes.messages}
            />
            <SettingsRow
              icon={<AlertCircle className="size-5" />}
              iconContainerClassName="grid size-10 shrink-0 place-items-center rounded-xl bg-[#fef2f2] text-[#dc2626]"
              title="Report an Issue"
              description="Safety, payment or delivery problem"
              onClick={() => setPanel("issue")}
            />
          </SettingsGroup>
          <button
            type="button"
            disabled={isLoggingOut}
            className="flex min-h-14 w-full items-center gap-3 rounded-card border border-border bg-surface px-5 text-left text-danger hover:bg-danger-soft disabled:opacity-50"
            onClick={handleLogout}
          >
            <LogOut className="size-5" />
            <span>
              <span className="block text-sm font-medium">
                {isLoggingOut ? "Logging out..." : "Log out"}
              </span>
              <span className="mt-0.5 block text-xs text-text-muted">
                Sign out of your account
              </span>
            </span>
            <ChevronRight className="ml-auto size-4" />
          </button>
        </div>
      </div>
      {editing && (
        <ProfileDialog title="Edit profile" close={() => setEditing(false)}>
          <form className="grid gap-4" onSubmit={saveProfile}>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="First name">
                <TextInput
                  name="firstName"
                  defaultValue={profile.firstName}
                  required
                />
              </FormField>
              <FormField label="Last name">
                <TextInput
                  name="lastName"
                  defaultValue={profile.lastName}
                  required
                />
              </FormField>
            </div>
            <FormField label="Phone number">
              <TextInput
                name="phone"
                type="tel"
                defaultValue={profile.phone}
                required
              />
            </FormField>
            <FormField label="Email address">
              <TextInput
                name="email"
                type="email"
                defaultValue={profile.email}
                required
              />
            </FormField>
            <DialogActions
              close={() => setEditing(false)}
              label="Save changes"
            />
          </form>
        </ProfileDialog>
      )}
      {(addingPlace || editingPlace) && (
        <ProfileDialog
          title={editingPlace ? "Edit saved place" : "Add saved place"}
          close={() => {
            setAddingPlace(false);
            setEditingPlace(null);
          }}
        >
          <form className="grid gap-4" onSubmit={savePlace}>
            <FormField label="Label">
              <TextInput
                name="label"
                defaultValue={editingPlace?.label}
                placeholder="e.g. Hostel"
                required
              />
            </FormField>
            <FormField label="Address">
              <TextInput
                name="address"
                defaultValue={editingPlace?.address}
                placeholder="Campus location and building"
                required
              />
            </FormField>
            <FormField label="Landmark">
              <TextInput
                name="landmark"
                defaultValue={editingPlace?.landmark}
                placeholder="e.g. Near main gate"
              />
            </FormField>
            <FormField label="Delivery instructions">
              <TextArea
                name="instructions"
                defaultValue={editingPlace?.instructions}
                placeholder="e.g. Call when you arrive"
              />
            </FormField>
            <DialogActions
              close={() => {
                setAddingPlace(false);
                setEditingPlace(null);
              }}
              label={editingPlace ? "Save place" : "Add place"}
            />
          </form>
        </ProfileDialog>
      )}
      {panel === "issue" && (
        <ProfileDialog title="Report an Issue" close={() => setPanel(null)}>
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              setPanel(null);
              setNotice(
                "Your issue report has been submitted to QuickErrand operations. Support will follow up via Messages.",
              );
            }}
          >
            <p className="text-sm leading-relaxed text-text-muted">
              Safety, custody, payment, or delivery problems are handled with
              priority by campus operations.
            </p>

            <FormField label="Issue category">
              <select
                name="category"
                className="min-h-11 rounded-xl border border-border bg-surface px-3 text-sm outline-none focus:border-action"
                defaultValue="Safety, payment or delivery problem"
              >
                <option value="Safety, payment or delivery problem">
                  Safety, payment or delivery problem
                </option>
                <option value="Safety or Harassment Incident">
                  Safety or Harassment Incident
                </option>
                <option value="Payment or Refund Problem">
                  Payment or Refund Problem
                </option>
                <option value="Late or Missing Delivery">
                  Late or Missing Delivery
                </option>
                <option value="Wrong Item or Damaged Order">
                  Wrong Item or Damaged Order
                </option>
                <option value="Vendor Delay or Handover Problem">
                  Vendor Delay or Handover Problem
                </option>
                <option value="Other Concern">Other Concern</option>
              </select>
            </FormField>

            <FormField label="Related order ID (optional)">
              <TextInput name="orderId" placeholder="e.g. QE-24021" />
            </FormField>

            <FormField label="Explain what happened">
              <TextArea
                name="description"
                placeholder="Describe the incident clearly so campus operations can intervene..."
                required
              />
            </FormField>

            <div className="mt-2 flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setPanel(null)}
              >
                Cancel
              </Button>
              <Button type="submit">Submit report</Button>
            </div>
          </form>
        </ProfileDialog>
      )}
      {panel === "runner" && (
        <RunnerApplicationDialog
          profile={profile}
          close={() => setPanel(null)}
          submit={async (application) => {
            dispatch({
              type: "SUBMIT_RUNNER_APPLICATION",
              application,
              submittedAt: new Date().toISOString(),
            });
            setPanel(null);
            try {
              let vehicleType: "WALKER" | "BICYCLE" | "MOTORCYCLE" | "CAR" = "WALKER";
              if (application.transport === "Bicycle") vehicleType = "BICYCLE";
              else if (application.transport === "Motorcycle") vehicleType = "MOTORCYCLE";
              else if (application.transport === "Car") vehicleType = "CAR";

              await runnerApi.onboardRunner({
                campusId: "018f2d5e-8b1a-7b29-b68e-9c2b4c1a7d01",
                vehicleType,
                // Onboarding receives exactly one private identity reference;
                // previews and source document data never leave this UI payload.
                studentIdUrl: toPrivateRunnerSubmissionRef(
                  application.identityDocument.fileName,
                ),
              });
              setNotice("Runner application submitted to Super Admin operations for review.");
            } catch (err: any) {
              console.warn("Live runner onboarding warning:", err);
              setNotice(err?.message || "Runner application submission warning.");
            }
          }}
        />
      )}
      {panel && panel !== "issue" && panel !== "runner" && (
        <InfoDialog
          panel={panel}
          close={() => setPanel(null)}
        />
      )}
    </BuyerPage>
  );
}

function StatusLabel({ status }: { status: string }) {
  const labels: Record<string, string> = {
    active: "On the way",
    scheduled: "Scheduled",
    completed: "Completed",
    cancelled: "Cancelled",
  };
  return (
    <span className="shrink-0 rounded-full bg-surface-subtle px-2 py-1 text-[11px] text-text-muted">
      {labels[status] ?? status}
    </span>
  );
}
function SettingsGroup({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-card border border-border bg-surface">
      <div className="px-5 pb-3 pt-5">
        <h2 className="font-semibold text-text">{title}</h2>
        {subtitle && (
          <p className="mt-0.5 text-xs text-text-muted">{subtitle}</p>
        )}
      </div>
      <div className="divide-y divide-border border-t border-border">
        {children}
      </div>
    </section>
  );
}
function SettingsRow({
  icon,
  title,
  description,
  onClick,
  pressed,
  iconContainerClassName,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  onClick: () => void;
  pressed?: boolean;
  iconContainerClassName?: string;
}) {
  return (
    <button
      className="flex min-h-17 w-full items-center gap-3 px-5 py-3 text-left hover:bg-surface-subtle"
      onClick={onClick}
      aria-pressed={pressed}
    >
      <span
        className={
          iconContainerClassName ??
          "grid size-10 shrink-0 place-items-center rounded-xl bg-surface-brand-soft text-action"
        }
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        <span className="mt-0.5 block truncate text-xs text-text-muted">
          {description}
        </span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-text-muted" />
    </button>
  );
}

function SettingsLink({
  icon,
  title,
  description,
  href,
  iconContainerClassName,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  href: string;
  iconContainerClassName?: string;
}) {
  return (
    <Link
      href={href}
      className="flex min-h-17 w-full items-center gap-3 px-5 py-3 text-left hover:bg-surface-subtle"
    >
      <span
        className={
          iconContainerClassName ??
          "grid size-10 shrink-0 place-items-center rounded-xl bg-surface-brand-soft text-action"
        }
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        <span className="mt-0.5 block text-xs text-text-muted sm:truncate">
          {description}
        </span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-text-muted" />
    </Link>
  );
}
function DialogActions({ close, label }: { close: () => void; label: string }) {
  return (
    <div className="mt-2 flex justify-end gap-2">
      <Button type="button" variant="secondary" onClick={close}>
        Cancel
      </Button>
      <Button>{label}</Button>
    </div>
  );
}
function ProfileDialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) {
      if (typeof dialog.showModal === "function") {
        dialog.showModal();
      } else {
        dialog.setAttribute("open", "true");
      }
    }
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={close}
      onClose={close}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(34rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-border bg-surface p-0 text-text shadow-card backdrop:bg-text/30"
    >
      <section className="p-5">
        <div className="mb-5 flex items-center justify-between">
          <h2 id={id} className="text-lg font-semibold">
            {title}
          </h2>
          <button
            className="rounded-lg p-2 text-text-muted hover:bg-surface-subtle"
            onClick={close}
            aria-label="Close dialog"
          >
            <X className="size-5" />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}

function RunnerApplicationDialog({
  profile,
  close,
  submit,
}: {
  profile: { firstName: string; lastName: string; email: string; phone: string; campus: string; runnerApplication?: RunnerApplication };
  close: () => void;
  submit: (application: Omit<RunnerApplication, "status" | "submittedAt">) => void;
}) {
  const application = profile.runnerApplication;
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [studentId, setStudentId] = useState(application?.studentId ?? "");
  const [transport, setTransport] = useState<RunnerApplication["transport"]>(application?.transport ?? "On foot");
  const [servicesSelected, setServicesSelected] = useState<RunnerService[]>(application?.services ?? []);
  const [zones, setZones] = useState<string[]>(application?.zones ?? []);
  const [profilePhoto, setProfilePhoto] = useState(application?.profilePhoto ?? "");
  const [identityType, setIdentityType] = useState<RunnerApplication["identityDocument"]["type"]>(application?.identityDocument.type ?? "Student ID Card");
  const [identityDocument, setIdentityDocument] = useState(application?.identityDocument ?? null);
  const [transportDocument, setTransportDocument] = useState(application?.transportDocument ?? null);
  const [gasOptIn, setGasOptIn] = useState(application?.gasOptIn ?? false);
  const [ageConfirmed, setAgeConfirmed] = useState(application?.ageConfirmed ?? false);
  const [safetyAcknowledged, setSafetyAcknowledged] = useState(application?.safetyAcknowledged ?? false);
  const [termsAccepted, setTermsAccepted] = useState(application?.termsAccepted ?? false);
  const services: Array<{ value: RunnerService; label: string }> = [
    { value: "food", label: "Food delivery" },
    { value: "grocery", label: "Groceries & shops" },
    { value: "package", label: "Send package" },
    { value: "errand", label: "Custom errands" },
  ];
  const operatingZones = ["Main Campus & Faculties", "Hostels & Residential Halls", "Samaru North Gate & Ribadu Area", "Kashim Ibrahim Library Complex"];
  const vehicleDocumentRequired = transport === "Motorcycle" || transport === "Car";
  const steps = ["Personal information", "Work preferences", "Verification & safety", "Review & submit"];
  function toggle<T>(value: T, values: T[], setValues: (next: T[]) => void) { setValues(values.includes(value) ? values.filter((item) => item !== value) : [...values, value]); }
  async function readFile(file: File | undefined, target: "photo" | "identity" | "transport") {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 2_000_000) { setError("Use a clear image smaller than 2 MB."); return; }
    const folder = target === "photo" ? "/quickerrand/avatars" : "/quickerrand/kyc";
    try {
      const uploadRes = await imageKitApi.upload(file, { folder });
      const preview = uploadRes.url;
      if (target === "photo") setProfilePhoto(preview);
      if (target === "identity") setIdentityDocument({ type: identityType, fileName: file.name, preview });
      if (target === "transport") setTransportDocument({ fileName: file.name, preview });
    } catch {
      const reader = new FileReader();
      reader.onload = () => {
        const preview = String(reader.result);
        if (target === "photo") setProfilePhoto(preview);
        if (target === "identity") setIdentityDocument({ type: identityType, fileName: file.name, preview });
        if (target === "transport") setTransportDocument({ fileName: file.name, preview });
      };
      reader.readAsDataURL(file);
    }
  }
  function validate(currentStep: number) {
    if (currentStep === 0 && (!studentId.trim() || !profilePhoto)) return "Add your student ID and a profile photo.";
    if (currentStep === 1 && (!servicesSelected.length || !zones.length || (vehicleDocumentRequired && !transportDocument))) return vehicleDocumentRequired ? "Choose services and zones, then upload the required transport document." : "Choose at least one service and operating zone.";
    if (currentStep === 2 && (!identityDocument || !ageConfirmed || !termsAccepted || (gasOptIn && !safetyAcknowledged))) return "Add one identity document and complete the required eligibility acknowledgements.";
    return "";
  }
  function next() { const issue = validate(step); if (issue) { setError(issue); return; } setError(""); setStep((current) => Math.min(3, current + 1)); }
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const issue = validate(0) || validate(1) || validate(2);
    if (issue || !identityDocument) { setError(issue || "Add your identity document."); return; }
    submit({ studentId: studentId.trim(), transport, services: servicesSelected, gasOptIn, safetyAcknowledged, ageConfirmed, termsAccepted, zones, profilePhoto, identityDocument: { ...identityDocument, type: identityType }, ...(transportDocument ? { transportDocument } : {}) });
  }
  return <ProfileDialog title="Become a Runner" close={close}>
    <div className="flex gap-1 overflow-x-auto pb-1">{steps.map((label, index) => <button key={label} type="button" onClick={() => index < step && setStep(index)} className={`min-h-8 shrink-0 rounded-lg px-2 text-xs ${index === step ? "bg-surface-brand-soft text-action" : index < step ? "text-text-muted" : "text-text-muted/60"}`}>{index + 1}. {label}</button>)}</div>
    {application?.reviewNote && <p className="mt-3 rounded-xl border border-warning/20 bg-warning-soft p-3 text-xs leading-5 text-text-muted"><strong className="text-text">Reviewer note:</strong> {application.reviewNote}</p>}
    <form className="mt-4 grid gap-4" onSubmit={handleSubmit}>
      {step === 0 && <><p className="text-sm leading-6 text-text-muted">Your verified buyer details are reused for this application.</p><div className="rounded-xl border border-border bg-surface-subtle p-3 text-sm"><p className="font-medium">{profile.firstName} {profile.lastName}</p><p className="mt-1 text-xs text-text-muted">{profile.phone} · {profile.campus}</p></div><FormField label="Student ID"><TextInput value={studentId} onChange={(event) => setStudentId(event.target.value)} placeholder="e.g. ABU/SCI/2024/0123" required /></FormField><UploadField label="Profile picture" value={profilePhoto} fileName={profilePhoto ? "Profile photo selected" : "No image selected"} onFile={(file) => readFile(file, "photo")} onRemove={() => setProfilePhoto("")} /></>}
      {step === 1 && <><FormField label="Transport"><SelectInput value={transport} onChange={(event) => setTransport(event.target.value as RunnerApplication["transport"])}><option>On foot</option><option>Bicycle</option><option>Motorcycle</option><option>Car</option></SelectInput></FormField><fieldset><legend className="text-sm font-medium">Services you can handle</legend><div className="mt-2 grid gap-2 sm:grid-cols-2">{services.map((service) => <label key={service.value} className="flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm"><input type="checkbox" checked={servicesSelected.includes(service.value)} onChange={() => toggle(service.value, servicesSelected, setServicesSelected)} className="size-4 accent-action" />{service.label}</label>)}</div></fieldset><fieldset><legend className="text-sm font-medium">Preferred operating zones</legend><div className="mt-2 grid gap-2">{operatingZones.map((zone) => <label key={zone} className="flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm"><input type="checkbox" checked={zones.includes(zone)} onChange={() => toggle(zone, zones, setZones)} className="size-4 accent-action" />{zone}</label>)}</div></fieldset>{vehicleDocumentRequired && <UploadField label="Transport document" hint="Vehicle registration, rider permit, or other applicable evidence." value={transportDocument?.preview ?? ""} fileName={transportDocument?.fileName ?? "No document selected"} onFile={(file) => readFile(file, "transport")} onRemove={() => setTransportDocument(null)} />}</>}
      {step === 2 && <><FormField label="Identity document type"><SelectInput value={identityType} onChange={(event) => { const nextType = event.target.value as RunnerApplication["identityDocument"]["type"]; setIdentityType(nextType); setIdentityDocument(null); }}><option>Student ID Card</option><option>National ID</option></SelectInput></FormField><UploadField label={`Clear ${identityType} image`} hint="Only one identity document is required. It is private and available only to authorised operations reviewers." value={identityDocument?.preview ?? ""} fileName={identityDocument?.fileName ?? "No document selected"} onFile={(file) => readFile(file, "identity")} onRemove={() => setIdentityDocument(null)} /><label className="flex gap-2 text-xs leading-5"><input type="checkbox" checked={ageConfirmed} onChange={(event) => setAgeConfirmed(event.target.checked)} className="mt-0.5 size-4 accent-action" />I confirm I am at least 18 years old.</label><section className="rounded-xl border border-warning/20 bg-warning-soft p-3"><div className="flex gap-2"><Fuel className="mt-0.5 size-4 shrink-0 text-warning" /><div><p className="text-sm font-medium">Gas-refill qualification</p><p className="mt-1 text-xs leading-5 text-text-muted">Optional and never enabled by default. It requires separate specialist verification.</p></div></div><label className="mt-3 flex gap-2 text-xs leading-5"><input type="checkbox" checked={gasOptIn} onChange={(event) => setGasOptIn(event.target.checked)} className="mt-0.5 size-4 accent-action" />I want to be considered for gas-refill work.</label>{gasOptIn && <label className="mt-2 flex gap-2 text-xs leading-5"><input type="checkbox" checked={safetyAcknowledged} onChange={(event) => setSafetyAcknowledged(event.target.checked)} className="mt-0.5 size-4 accent-action" />I understand extra safety training and specialist approval are required.</label>}</section><label className="flex gap-2 text-xs leading-5"><input type="checkbox" checked={termsAccepted} onChange={(event) => setTermsAccepted(event.target.checked)} className="mt-0.5 size-4 accent-action" />I agree to the Runner Terms, safety rules, and verification checks.</label></>}
      {step === 3 && <section className="grid gap-3 rounded-xl border border-border bg-surface-subtle p-3 text-sm"><p className="font-medium">Review your application</p><ReviewLine label="Applicant" value={`${profile.firstName} ${profile.lastName} · ${profile.phone}`} /><ReviewLine label="Student ID" value={studentId} /><ReviewLine label="Transport" value={transport} /><ReviewLine label="Services" value={servicesSelected.map((item) => services.find((service) => service.value === item)?.label).join(", ")} /><ReviewLine label="Zones" value={zones.join(", ")} /><ReviewLine label="Identity" value={identityDocument?.fileName ?? "Missing"} /><ReviewLine label="Gas refill" value={gasOptIn ? "Requested — separate specialist review" : "Not requested"} /><p className="border-t border-border pt-3 text-xs leading-5 text-text-muted">Your identity document is private and available only to authorised operations reviewers. Its private storage reference is never displayed or linked here.</p></section>}
      {error && <p role="alert" className="rounded-xl border border-danger/20 bg-danger-soft p-3 text-xs text-danger">{error}</p>}
      <div className="flex justify-between gap-2"><Button type="button" variant="secondary" onClick={step === 0 ? close : () => { setError(""); setStep((current) => current - 1); }}>{step === 0 ? "Cancel" : "Back"}</Button>{step < 3 ? <Button type="button" onClick={next}>Continue</Button> : <Button><Bike className="size-4" />Submit application</Button>}</div>
    </form>
  </ProfileDialog>;
}

function UploadField({ label, hint, value, fileName, onFile, onRemove }: { label: string; hint?: string; value: string; fileName: string; onFile: (file?: File) => void; onRemove: () => void }) {
  return <FormField label={label} hint={hint}><div className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3"><span className="grid size-12 place-items-center overflow-hidden rounded-lg bg-surface-brand-soft text-action">{value ? <Image src={value} alt="Selected document preview" width={48} height={48} unoptimized className="size-12 object-cover" /> : <Camera className="size-5" />}</span><div className="min-w-0 flex-1"><p className="truncate text-xs text-text-muted">{fileName}</p><p className="mt-1 text-[11px] text-text-muted">Image files only · max 2 MB</p></div><label className="cursor-pointer rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-surface-subtle">{value ? "Replace" : "Upload"}<input className="sr-only" type="file" accept="image/*" onChange={(event) => onFile(event.target.files?.[0])} /></label>{value && <button type="button" className="text-xs text-danger" onClick={onRemove}>Remove</button>}</div></FormField>;
}

function ReviewLine({ label, value }: { label: string; value: string }) { return <div className="grid gap-1 sm:grid-cols-[9rem_1fr]"><span className="text-xs text-text-muted">{label}</span><span className="text-sm">{value || "Missing"}</span></div>; }

function InfoDialog({
  panel,
  close,
}: {
  panel: Exclude<Panel, "issue">;
  close: () => void;
}) {
  const copy: Record<
    Exclude<Panel, "issue">,
    { title: string; body: string }
  > = {
    payment: {
      title: "Payment preferences",
      body: "Payment methods will be securely managed here when payment integration is enabled.",
    },
    privacy: {
      title: "Privacy & security",
      body: "Password, connected-account and data controls will be available here.",
    },
    account: {
      title: "Account details",
      body: "Your verified customer account details are managed by QuickErrand.",
    },
    help: {
      title: "Help centre",
      body: "Browse answers about orders, payments, deliveries and account help.",
    },
    support: {
      title: "Contact support",
      body: "A support conversation can be started from Messages. Our team will respond there.",
    },
    safety: {
      title: "Safety & reporting",
      body: "For an unsafe experience or issue, contact support with the related order details.",
    },
    feedback: {
      title: "Share feedback",
      body: "Thank you for helping make QuickErrand better. Feedback is recorded for the product team.",
    },
    runner: {
      title: "Become a Runner",
      body: "Start your application to complete approved errands around campus. Verification is required before you can accept jobs.",
    },
  };
  const item = copy[panel];
  return (
    <ProfileDialog title={item.title} close={close}>
      <p className="text-sm leading-6 text-text-muted">{item.body}</p>
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="secondary" onClick={close}>
          Close
        </Button>
        {panel === "support" && (
          <ButtonLink href={`${routes.messages}?conversation=support&newTicket=1`}>Contact support</ButtonLink>
        )}
      </div>
    </ProfileDialog>
  );
}
