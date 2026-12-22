"use client";

import Image from "next/image";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUp,
  Bike,
  Bell,
  CheckCircle2,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  Clock3,
  CreditCard,
  CircleHelp,
  Fuel,
  Gift,
  Info,
  Landmark,
  LockKeyhole,
  Map as MapIcon,
  MapPin,
  MessageCircle,
  MessageSquare,
  Navigation,
  Phone,
  Plus,
  Radio,
  Send,
  ShieldCheck,
  Trash2,
  UserRound,
  WalletCards,
  X,
} from "lucide-react";
import { InteractiveCampusMap } from "@/components/maps/interactive-campus-map";
import {
  searchLandmarks,
  buildRoutePreview,
  formatDistance,
} from "@/lib/location/abu-landmarks";
import {
  emitRunnerLocation,
  subscribeToRunnerAlerts,
  type IncomingRunnerOfferAlert,
} from "@/lib/api/tracking-socket";
import { IncomingOfferModal } from "./components/incoming-offer-modal";
import { usePushNotifications } from "@/hooks/use-push-notifications";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ComponentProps,
  type Dispatch,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type SetStateAction,
} from "react";
import {
  WorkspaceShell,
  type WorkspaceNavItem,
} from "@/components/layout/workspace-shell";
import { Button, ButtonLink } from "@/components/ui/button";
import { DemoNotice } from "@/components/ui/demo-notice";
import { StatusPill } from "@/components/ui/status-pill";
import { useBuyerDemo } from "@/features/buyer-state/buyer-demo-provider";
import { formatLagosDate, formatNaira } from "@/lib/buyer/format";
import { calculateRunnerPayoutBreakdown } from "@/lib/buyer/reducer";
import type {
  RunnerProfile as RunnerProfileState,
  RunnerService,
} from "@/lib/buyer/types";
import { routes } from "@/lib/routes";
import {
  runnerApi,
  chatApi,
  financeApi,
  getStoredUser,
  mergeAndDeduplicateMessages,
  type ClaimOfferResponseDto,
  type BackendChatMessageDto,
  type LocalOrderChatMessage,
  type RunnerAssignmentDto,
  type RunnerDispatchOfferDto,
  type RunnerProfileDto,
  type PayableLedgerResponseDto,
} from "@/lib/api";

type RunnerView = "dashboard" | "jobs" | "wallet" | "messages" | "profile";

const nav: WorkspaceNavItem[] = [
  { label: "Dashboard", href: routes.runner.dashboard, icon: Bike },
  { label: "Jobs", href: routes.runner.jobs, icon: ClipboardList },
  { label: "Wallet", href: routes.runner.wallet, icon: WalletCards },
  { label: "Messages", href: routes.runner.messages, icon: MessageCircle },
  { label: "Profile", href: routes.runner.profile, icon: ShieldCheck },
];

export interface RunnerOffer {
  id: string;
  orderId?: string;
  orderNumber?: string;
  title: string;
  detail: string;
  pickupLandmark: string;
  dropoffLandmark: string;
  earnings: number;
  type: string;
  zone: "Samaru" | "Kongo";
}

const offers: RunnerOffer[] = [
  {
    id: "offer-1",
    title: "Deliver study notes",
    detail: "Main Library → Suleiman Hall · 1.2 km",
    pickupLandmark: "Kashim Ibrahim Library (KIL)",
    dropoffLandmark: "Suleiman Hall",
    earnings: 70000,
    type: "Automatic match",
    zone: "Samaru",
  },
  {
    id: "offer-2",
    title: "Collect groceries",
    detail: "Samaru Provisions → Amina Hall · 0.8 km",
    pickupLandmark: "Community Market & Sub Annex",
    dropoffLandmark: "Queen Amina Hall",
    earnings: 85000,
    type: "Open request",
    zone: "Samaru",
  },
];

function dispatchErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function claimedAssignment({ assignment, job }: ClaimOfferResponseDto): RunnerAssignmentDto {
  return { ...assignment, job };
}

export function RunnerWorkspace({ view }: { view: RunnerView }) {
  const { state } = useBuyerDemo();
  const runner = state.runnerProfile;
  const [online, setOnline] = useState(false);
  const [liveProfile, setLiveProfile] = useState<RunnerProfileDto | null>(null);
  const [liveOffers, setLiveOffers] = useState<RunnerDispatchOfferDto[]>([]);
  const [liveAssignment, setLiveAssignment] = useState<RunnerAssignmentDto | null>(null);
  const [accepted, setAccepted] = useState<string | null>(null);
  const [declinedOfferIds, setDeclinedOfferIds] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [incomingOffer, setIncomingOffer] = useState<IncomingRunnerOfferAlert | null>(null);

  const {
    isSupported: isPushSupported,
    isSubscribed: isPushSubscribed,
    isLoading: isPushLoading,
    subscribeToPush,
    unsubscribeFromPush,
  } = usePushNotifications();

  // Listen for real-time dispatch alerts for this runner
  useEffect(() => {
    if (!online) return;
    const runnerId = liveProfile?.id || "RUNNER-DEMO";
    const unsubscribe = subscribeToRunnerAlerts(runnerId, (alert) => {
      setIncomingOffer(alert);
      refreshData();
    });
    return () => unsubscribe();
  }, [online, liveProfile?.id]);

  const handleAcceptIncomingOffer = async (offer: IncomingRunnerOfferAlert) => {
    try {
      setNotice(`Claiming dispatch offer for order #${offer.orderNumber || offer.jobId.slice(0, 8)}...`);
      const claim = await runnerApi.claimOffer(offer.offerId);
      setLiveAssignment(claimedAssignment(claim));
      setAccepted(null);
      setIncomingOffer(null);
      const refreshed = await refreshData();
      setNotice(refreshed ? "Job claimed. Assignment refreshed; proceed to pickup." : "Job claimed. Assignment will refresh shortly.");
    } catch (err: unknown) {
      console.warn("Claim incoming offer error:", err);
      setNotice(dispatchErrorMessage(err, "Could not claim offer. It may have expired or been claimed by another runner."));
      setIncomingOffer(null);
    }
  };

  const handleDeclineIncomingOffer = (offerId: string) => {
    setDeclinedOfferIds((prev) => [...prev, offerId]);
    setIncomingOffer(null);
    setNotice("Offer declined.");
  };

  const refreshData = async (): Promise<boolean> => {
    const [offersResult, assignmentResult] = await Promise.allSettled([
      runnerApi.getMyOffers(),
      runnerApi.getMyActiveAssignment(),
    ]);
    if (offersResult.status === "fulfilled") setLiveOffers(offersResult.value);
    if (assignmentResult.status === "fulfilled") {
      setLiveAssignment((current) =>
        assignmentResult.value ??
        (current?.job.status === "DELIVERED" ? current : null),
      );
      if (assignmentResult.value?.id) setAccepted(null);
    }
    return offersResult.status === "fulfilled" && assignmentResult.status === "fulfilled";
  };

  useEffect(() => {
    let cancelled = false;
    async function loadRunner() {
      try {
        const p = await runnerApi.getMyProfile();
        if (!cancelled && p) {
          setLiveProfile(p);
          if (p.presence?.isOnline !== undefined) {
            setOnline(Boolean(p.presence.isOnline));
          }
        }
        await refreshData();
      } catch (err) {
        console.warn("Runner profile load notice:", err);
      }
    }
    loadRunner();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      refreshData();
    }, 3500);
    return () => clearInterval(timer);
  }, [accepted]);

  const handleToggleOnline = async () => {
    const next = !online;
    setOnline(next);
    setNotice(`Availability set to ${next ? "online" : "offline"}.`);
    try {
      await runnerApi.toggleShiftStatus(next);
      if (next) {
        await runnerApi.updateLocation({ latitude: 11.152, longitude: 7.649 });
      }
      await refreshData();
    } catch (err) {
      console.warn("Live runner shift toggle warning:", err);
    }
  };

  const displayOffers: RunnerOffer[] = useMemo(() => {
    if (liveOffers.length > 0) {
      return liveOffers
        .filter((o) => !declinedOfferIds.includes(o.id))
        .map((o) => {
          const order = o.job?.order;
          const vendor = order?.vendor;
          const pickupLandmark =
            vendor?.name || order?.pickupAddressText || "Food Court, Samaru Campus";
          const dropoffLandmark = order?.dropoffAddressText || "Suleiman Hall";
          const orderNum = order?.orderNumber || o.job?.orderId?.slice(0, 8);
          const isGasOrder =
            order?.serviceType === "COOKING_GAS" ||
            order?.serviceType === "COOKING_GAS_REFILL";
          const isPharmacyOrder = order?.serviceType === "PHARMACY";
          const title = isGasOrder
            ? `Deliver Cooking Gas Refill #${orderNum}`
            : isPharmacyOrder
              ? `Deliver Pharmacy Order #${orderNum}`
              : `Deliver order #${orderNum}`;
          return {
            id: o.id,
            orderId: o.job?.orderId,
            orderNumber: order?.orderNumber || orderNum,
            title,
            detail: `${pickupLandmark} → ${dropoffLandmark}`,
            pickupLandmark,
            dropoffLandmark,
            earnings: order?.deliveryFeeKobo || 70000,
            type: isGasOrder ? "Specialist Gas Dispatch" : "Live Dispatch Match",
            zone: "Samaru" as const,
          };
        });
    }
    return (online ? [] : offers).filter((o) => !declinedOfferIds.includes(o.id));
  }, [liveOffers, online, declinedOfferIds]);

  const isApprovedRunner =
    liveProfile?.status === "APPROVED" ||
    state.profile.isRunner ||
    state.profile.runnerApplication?.status === "approved";

  if (
    !isApprovedRunner &&
    !liveProfile &&
    state.profile.runnerApplication &&
    state.profile.runnerApplication.status !== "approved"
  ) {
    return (
      <WorkspaceShell
        label="Runner application"
        nav={nav}
        navPosition="top"
        user={{ name: `${state.profile.firstName} ${state.profile.lastName}`, avatar: state.profile.avatar, href: routes.profile }}
      >
        <section className="mx-auto max-w-xl rounded-card border border-border bg-surface p-5 text-center sm:p-7">
          <ShieldCheck className="mx-auto size-8 text-action" />
          <h1 className="mt-3 text-xl font-semibold">Runner access is not active</h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-text-muted">{state.profile.runnerApplication?.status === "changes_requested" ? "QuickErrand requested changes to your application. Update it from your profile before access can be activated." : state.profile.runnerApplication?.status === "rejected" ? "This application was not approved. Review the feedback in your profile before applying again." : "Your runner application is awaiting verification. You will be able to access jobs, earnings, and runner tools after approval."}</p>
          <ButtonLink href={routes.profile} variant="secondary" className="mt-5">Back to profile</ButtonLink>
        </section>
      </WorkspaceShell>
    );
  }
  const currentActiveOffer: RunnerOffer | null = useMemo(() => {
    if (liveAssignment?.job) {
      const order = liveAssignment.job.order;
      const vendor = order?.vendor;
      const pickupLandmark =
        vendor?.name || order?.pickupAddressText || "Food Court, Samaru Campus";
      const dropoffLandmark = order?.dropoffAddressText || "Suleiman Hall";
      const orderNum = order?.orderNumber || liveAssignment.job.orderId?.slice(0, 8);
      return {
        id: liveAssignment.id,
        orderId: liveAssignment.job.orderId,
        orderNumber: order?.orderNumber || orderNum,
        title: `Order #${orderNum}`,
        detail: `${pickupLandmark} → ${dropoffLandmark}`,
        pickupLandmark,
        dropoffLandmark,
        earnings: order?.deliveryFeeKobo || 70000,
        type: "Active Assignment",
        zone: "Samaru" as const,
      };
    }
    if (accepted) {
      const match =
        displayOffers.find((o) => o.id === accepted) ||
        offers.find((o) => o.id === accepted);
      const demoOrder =
        state.orders.find(
          (o) =>
            o.id === (match as any)?.orderId ||
            o.id === accepted ||
            (o.runner && o.status === "active"),
        ) || state.orders[0];

      if (match) {
        return {
          ...match,
          orderId: match.orderId || demoOrder?.id || "QE-DEMO-ORDER",
          orderNumber: match.orderNumber || demoOrder?.id || match.title,
        };
      }
      if (demoOrder) {
        return {
          id: demoOrder.id,
          orderId: demoOrder.id,
          orderNumber: demoOrder.id,
          title: `Order #${demoOrder.id}`,
          detail: "Campus delivery",
          pickupLandmark: demoOrder.vendor || "Campus Vendor",
          dropoffLandmark: demoOrder.deliveryAddress || "Hostel",
          earnings: 70000,
          type: "Demo Order",
          zone: "Samaru" as const,
        };
      }
    }
    return null;
  }, [liveAssignment, accepted, displayOffers, state.orders]);

  return (
    <WorkspaceShell
      label="Runner workspace"
      nav={nav}
      navPosition="top"
      user={{
        name: liveProfile?.account?.fullName || `${runner.firstName} ${runner.lastName}`,
        avatar: runner.avatar,
        href: routes.runner.profile,
      }}
    >
      <IncomingOfferModal
        offer={incomingOffer}
        onAccept={handleAcceptIncomingOffer}
        onDecline={handleDeclineIncomingOffer}
      />
      <p className="sr-only" role="status" aria-live="polite">
        {notice}
      </p>
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-[.08em] text-action uppercase">
            Runner Workspace
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-[-.015em] sm:text-3xl">
            {view === "dashboard"
              ? `Good day, ${liveProfile?.account?.fullName?.split(" ")[0] || "Sulaiman"}`
              : nav.find((item) => item.href === routes.runner[view])?.label}
          </h1>
          <p className="mt-2 text-sm text-text-muted">
            Live orders dispatched across ABU campus. Accept errands and enter verification PINs upon handover.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={isPushSubscribed ? unsubscribeFromPush : subscribeToPush}
            disabled={isPushLoading || !isPushSupported}
            className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-3.5 text-xs font-medium transition-colors ${
              isPushSubscribed
                ? "border-action/30 bg-action/10 text-action"
                : "border-border bg-surface text-text-muted hover:text-text"
            } disabled:opacity-50`}
            title={
              !isPushSupported
                ? "Push notifications not supported on this device"
                : isPushSubscribed
                  ? "Push alerts active - click to disable"
                  : "Enable device push alerts for incoming jobs"
            }
          >
            <Bell className={`size-4 ${isPushSubscribed ? "text-action fill-action/20" : ""}`} />
            <span>
              {isPushLoading
                ? "Updating..."
                : isPushSubscribed
                  ? "Push Alerts Active"
                  : "Enable Push Alerts"}
            </span>
          </button>
          {view === "dashboard" && (
            <button
              type="button"
              role="switch"
              aria-checked={online}
              onClick={handleToggleOnline}
              className={`inline-flex min-h-11 items-center gap-3 rounded-xl border px-4 text-sm font-medium ${online ? "border-border-strong bg-success-soft text-success" : "border-border bg-surface text-text-muted"}`}
            >
              <span
                className={`size-3 rounded-full ${online ? "bg-success" : "bg-text-muted"}`}
              />
              {online ? "Online and accepting" : "Offline"}
            </button>
          )}
        </div>
      </header>
      <div className="mt-5">
        <DemoNotice>
          Live dispatch enabled. Toggle availability above to receive campus deliveries and earn per completed errand.
        </DemoNotice>
      </div>
      <div className="mt-5">
        {view === "dashboard" && (
          <Dashboard
            online={online}
            accepted={accepted}
            offersList={displayOffers}
            activeAssignment={liveAssignment}
          />
        )}
        {view === "jobs" && (
          <Jobs
            accepted={accepted}
            setAccepted={setAccepted}
            setNotice={setNotice}
            offersList={displayOffers}
            liveAssignment={liveAssignment}
            onRefresh={refreshData}
            onAssignmentClaimed={(assignment) => {
              setLiveAssignment(assignment);
              setAccepted(null);
            }}
            onClearCompletedAssignment={() => setLiveAssignment(null)}
            onDeclineOffer={(offerId) =>
              setDeclinedOfferIds((prev) => [...prev, offerId])
            }
          />
        )}
        {view === "wallet" && <RunnerWallet setNotice={setNotice} />}
        {view === "messages" && (
          <RunnerMessages
            liveAssignment={liveAssignment}
            activeOffer={currentActiveOffer}
            setNotice={setNotice}
          />
        )}
        {view === "profile" && <RunnerProfile setNotice={setNotice} />}
      </div>
    </WorkspaceShell>
  );
}


function Dashboard({
  online,
  accepted,
  offersList,
  activeAssignment,
}: {
  online: boolean;
  accepted: string | null;
  offersList: RunnerOffer[];
  activeAssignment: RunnerAssignmentDto | null;
}) {
  const [mapView, setMapView] = useState(false);

  const offerCoordinates = useMemo(() => {
    return offersList.map((o) => {
      const lm = searchLandmarks(o.pickupLandmark)[0];
      return lm?.coordinates || { lat: 11.152, lng: 7.648 };
    });
  }, [offersList]);

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-card border border-border bg-surface p-4 shadow-card">
          <p className="text-xs font-medium text-text-muted">Today&apos;s Earnings</p>
          <p className="mt-1 text-2xl font-semibold text-action">{formatNaira(1850000)}</p>
          <p className="mt-1 text-[11px] text-text-muted">Across 12 deliveries</p>
        </div>
        <div className="rounded-card border border-border bg-surface p-4 shadow-card">
          <p className="text-xs font-medium text-text-muted">Available Jobs</p>
          <p className="mt-1 text-2xl font-semibold text-text">{online ? offersList.length : 0}</p>
          <p className="mt-1 text-[11px] text-text-muted">{online ? "Nearby campus requests" : "Go online to receive"}</p>
        </div>
        <div className="rounded-card border border-border bg-surface p-4 shadow-card">
          <p className="text-xs font-medium text-text-muted">Active Jobs</p>
          <p className="mt-1 text-2xl font-semibold text-info">{activeAssignment || accepted ? 1 : 0}</p>
          <p className="mt-1 text-[11px] text-text-muted">{activeAssignment || accepted ? "In progress" : "No ongoing errand"}</p>
        </div>
        <div className="rounded-card border border-border bg-surface p-4 shadow-card">
          <p className="text-xs font-medium text-text-muted">Completed Today</p>
          <p className="mt-1 text-2xl font-semibold text-text">12</p>
          <p className="mt-1 text-[11px] text-success">100% completion rate</p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold">Eligible Nearby Requests</h2>
              <p className="text-xs text-text-muted">Inspect pickup and delivery points across campus.</p>
            </div>
            <div className="inline-flex rounded-lg border border-border bg-surface p-1 text-xs">
              <button
                type="button"
                onClick={() => setMapView(false)}
                className={`px-3 py-1 rounded-md transition-all ${
                  !mapView ? "bg-action text-on-action shadow-xs" : "text-text-muted hover:text-text"
                }`}
              >
                List
              </button>
              <button
                type="button"
                onClick={() => setMapView(true)}
                className={`px-3 py-1 rounded-md transition-all flex items-center gap-1.5 ${
                  mapView ? "bg-action text-on-action shadow-xs" : "text-text-muted hover:text-text"
                }`}
              >
                <MapIcon className="size-3.5" />
                <span>Map view</span>
              </button>
            </div>
          </div>

          {mapView ? (
            <div className="space-y-2">
              <InteractiveCampusMap
                nearbyRunners={offerCoordinates}
                interactiveMode="none"
                heightClass="h-[340px]"
              />
              <p className="text-[11px] text-text-muted px-1 flex items-center gap-1">
                <span className="size-1.5 rounded-full bg-success inline-block" />
                Showing eligible pickup hubs. Select &quot;Jobs&quot; to review compensation and accept.
              </p>
            </div>
          ) : offersList.length === 0 ? (
            <div className="rounded-card border border-border bg-surface p-6 text-center text-xs text-text-muted space-y-2">
              <Bike className="size-8 mx-auto text-text-muted opacity-50" />
              <p className="font-medium text-text text-sm">No pending dispatch offers</p>
              <p>
                {online
                  ? "Orders marked ready for delivery by vendors will appear here automatically."
                  : "Toggle your availability switch online above to receive real-time campus orders."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {offersList.map((offer) => (
                <article
                  key={offer.id}
                  className="rounded-card border border-border bg-surface p-4 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-action uppercase">{offer.type}</span>
                      <span className="text-xs text-text-muted">• {offer.zone} Campus</span>
                    </div>
                    <h3 className="text-sm font-semibold mt-0.5">{offer.title}</h3>
                    <p className="text-xs text-text-muted mt-0.5">{offer.detail}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-semibold text-text">{formatNaira(offer.earnings)}</span>
                    <ButtonLink href={routes.runner.jobs} variant="secondary" className="text-xs min-h-9 px-3">
                      View details
                    </ButtonLink>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-4">
          <div className="rounded-card border border-border bg-surface p-5 shadow-card">
            <h2 className="font-semibold text-sm">Runner Availability</h2>
            <p className="mt-1 text-xs text-text-muted">
              {online
                ? "You are online and discoverable for automated dispatch matching within your campus zone."
                : "You are offline. Toggle availability at the top right when you are ready to receive tasks."}
            </p>
            <div className="mt-3 flex items-center gap-2 text-xs">
              <span className={`size-2.5 rounded-full ${online ? "bg-success animate-pulse" : "bg-text-muted"}`} />
              <span className="font-medium text-text">{online ? "Available for Dispatch" : "Offline"}</span>
            </div>
          </div>

          <div className="rounded-card border border-border bg-surface p-5 shadow-card">
            <h2 className="font-semibold text-sm">Safety & Compliance Policy</h2>
            <p className="mt-2 text-xs leading-5 text-text-muted">
              Only view exact student contacts and handover codes upon job confirmation. Never transport unsealed or prohibited goods. Cooking gas jobs require separate qualification approval.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

function Jobs({
  accepted,
  setAccepted,
  setNotice,
  offersList,
  liveAssignment,
  onRefresh,
  onAssignmentClaimed,
  onClearCompletedAssignment,
  onDeclineOffer,
}: {
  accepted: string | null;
  setAccepted: (value: string | null) => void;
  setNotice: (value: string) => void;
  offersList: RunnerOffer[];
  liveAssignment: RunnerAssignmentDto | null;
  onRefresh?: () => Promise<boolean>;
  onAssignmentClaimed?: (assignment: RunnerAssignmentDto) => void;
  onClearCompletedAssignment?: () => void;
  onDeclineOffer?: (offerId: string) => void;
}) {
  const [inspectingOfferId, setInspectingOfferId] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [pinError, setPinError] = useState("");
  const [isChatOpen, setIsChatOpen] = useState(false);

  const activeOffer: RunnerOffer | null = useMemo(() => {
    if (liveAssignment?.job) {
      const order = liveAssignment.job.order;
      const vendor = order?.vendor;
      const pickupLandmark =
        vendor?.name || order?.pickupAddressText || "Food Court, Samaru Campus";
      const dropoffLandmark = order?.dropoffAddressText || "Suleiman Hall";
      const orderNum = order?.orderNumber || liveAssignment.job.orderId?.slice(0, 8);
      return {
        id: liveAssignment.id,
        title: `Order #${orderNum}`,
        detail: `${pickupLandmark} → ${dropoffLandmark}`,
        pickupLandmark,
        dropoffLandmark,
        earnings: order?.deliveryFeeKobo || 70000,
        type: "Active Assignment",
        zone: "Samaru" as const,
      };
    }
    if (accepted) {
      return (
        offersList.find((o) => o.id === accepted) ||
        offers.find((o) => o.id === accepted) ||
        null
      );
    }
    return null;
  }, [liveAssignment, accepted, offersList]);

  const activePickupLandmark = activeOffer
    ? searchLandmarks(activeOffer.pickupLandmark)[0] || searchLandmarks("library")[0]
    : null;
  const activeDropoffLandmark = activeOffer
    ? searchLandmarks(activeOffer.dropoffLandmark)[0] || searchLandmarks("suleiman hall")[0]
    : null;

  const activeRoute = useMemo(() => {
    if (!activePickupLandmark || !activeDropoffLandmark) return null;
    return buildRoutePreview(
      activePickupLandmark.coordinates,
      activeDropoffLandmark.coordinates,
      activePickupLandmark.name,
      activeDropoffLandmark.name
    );
  }, [activePickupLandmark, activeDropoffLandmark]);

  const effectiveOrderId =
    liveAssignment?.job?.orderId ||
    activeOffer?.orderId ||
    (accepted && !accepted.startsWith("offer-") ? accepted : undefined) ||
    "QE-DEMO-ORDER";

  const effectiveOrderAlias =
    liveAssignment?.job?.order?.orderNumber ||
    activeOffer?.orderNumber ||
    (activeOffer?.title?.startsWith("Order #")
      ? activeOffer.title.replace("Order #", "")
      : undefined);

  const customerName =
    liveAssignment?.job?.order?.buyer?.fullName ||
    "Campus Student (Recipient)";

  const customerPhone =
    liveAssignment?.job?.order?.buyer?.phone ||
    "08012345678";

  const [isBroadcastingGps, setIsBroadcastingGps] = useState(false);
  const [broadcastProgress, setBroadcastProgress] = useState(0);
  const [useDeviceGps, setUseDeviceGps] = useState(false);
  const [lastBroadcastTime, setLastBroadcastTime] = useState<Date | null>(null);

  const currentBroadcastCoords = useMemo(() => {
    if (!activeRoute?.polyline || activeRoute.polyline.length < 2) return null;
    const poly = activeRoute.polyline;
    const segmentCount = poly.length - 1;
    const progress = Math.min(1, Math.max(0, broadcastProgress));
    const scaledIndex = progress * segmentCount;
    const currIndex = Math.min(Math.floor(scaledIndex), segmentCount - 1);
    const segmentT = scaledIndex - currIndex;
    const p1 = poly[currIndex];
    const p2 = poly[currIndex + 1];
    return {
      lat: Number((p1.lat + (p2.lat - p1.lat) * segmentT).toFixed(5)),
      lng: Number((p1.lng + (p2.lng - p1.lng) * segmentT).toFixed(5)),
    };
  }, [activeRoute, broadcastProgress]);

  useEffect(() => {
    if (!isBroadcastingGps) return;
    const interval = setInterval(() => {
      setBroadcastProgress((prev) => {
        const next = Number((prev + 0.04).toFixed(2));
        if (next >= 1) {
          setIsBroadcastingGps(false);
          return 1;
        }
        return next;
      });
    }, 2000);
    return () => clearInterval(interval);
  }, [isBroadcastingGps]);

  useEffect(() => {
    if (isBroadcastingGps && currentBroadcastCoords && effectiveOrderId) {
      emitRunnerLocation(effectiveOrderId, {
        latitude: currentBroadcastCoords.lat,
        longitude: currentBroadcastCoords.lng,
        heading: 90,
        speedMps: 4.5,
      });
      setLastBroadcastTime(new Date());
    }
  }, [isBroadcastingGps, currentBroadcastCoords, effectiveOrderId]);

  useEffect(() => {
    if (!useDeviceGps || typeof navigator === "undefined" || !navigator.geolocation) return;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (!effectiveOrderId) return;
        emitRunnerLocation(effectiveOrderId, {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          heading: pos.coords.heading || undefined,
          speedMps: pos.coords.speed || undefined,
        });
        setLastBroadcastTime(new Date());
      },
      (err) => console.warn("Device GPS error:", err),
      { enableHighAccuracy: true, maximumAge: 5000 },
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [useDeviceGps, effectiveOrderId]);

  const handleClaim = async (offer: RunnerOffer) => {
    if (offer.id.startsWith("offer-")) {
      setAccepted(offer.id);
      setNotice("Job accepted! Safe transit navigation enabled below.");
      return;
    }
    try {
      setNotice("Claiming dispatch offer...");
      const claim = await runnerApi.claimOffer(offer.id);
      onAssignmentClaimed?.(claimedAssignment(claim));
      const refreshed = await onRefresh?.();
      setNotice(refreshed ? "Job claimed. Assignment refreshed; proceed to pickup." : "Job claimed. Assignment will refresh shortly.");
    } catch (err: unknown) {
      console.warn("Claim offer error:", err);
      setNotice(dispatchErrorMessage(err, "Could not claim offer. It may have expired or been claimed by another runner."));
    }
  };

  const handleVerifyPickup = async () => {
    if (!liveAssignment?.jobId) return;
    if (!pin.trim()) {
      setPinError("Please enter the 4-digit pickup PIN.");
      return;
    }
    setVerifying(true);
    setPinError("");
    try {
      await runnerApi.verifyPickupPin(liveAssignment.jobId, pin.trim());
      setPin("");
      const refreshed = await onRefresh?.();
      setNotice(refreshed ? "Pickup verified. Job is now in transit." : "Pickup verified. Job status will refresh shortly.");
    } catch (err: unknown) {
      setPinError(dispatchErrorMessage(err, "Could not verify pickup PIN. Check the code and try again."));
    } finally {
      setVerifying(false);
    }
  };

  const handleVerifyDelivery = async () => {
    if (!liveAssignment?.jobId) return;
    if (!pin.trim()) {
      setPinError("Please enter the 4-digit delivery PIN.");
      return;
    }
    setVerifying(true);
    setPinError("");
    try {
      await runnerApi.verifyDeliveryPin(liveAssignment.jobId, pin.trim());
      setPin("");
      try {
        const refreshed = await onRefresh?.();
        const deliveredJob = await runnerApi.getFulfillmentJob(liveAssignment.job.orderId);
        onAssignmentClaimed?.({
          ...liveAssignment,
          status: "COMPLETED",
          job: deliveredJob,
        });
        setNotice(
          deliveredJob.status === "DELIVERED" && refreshed
            ? "Delivery verified. Job completed."
            : "Delivery verified. Job status will refresh shortly.",
        );
      } catch {
        setNotice("Delivery verified. Job status will refresh shortly.");
      }
    } catch (err: unknown) {
      setPinError(dispatchErrorMessage(err, "Could not verify delivery PIN. Check the code and try again."));
    } finally {
      setVerifying(false);
    }
  };

  const isRunnerAssigned = liveAssignment?.job?.status === "RUNNER_ASSIGNED";
  const isPickedUp = liveAssignment?.job?.status === "PICKED_UP";
  const isDelivered = liveAssignment?.job?.status === "DELIVERED";

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Available Job Offers</h2>
        {offersList.length === 0 ? (
          <div className="rounded-card border border-border bg-surface p-6 text-center text-xs text-text-muted space-y-2">
            <Bike className="size-8 mx-auto text-text-muted opacity-50" />
            <p className="font-medium text-text text-sm">No available offers at the moment</p>
            <p>When vendors mark orders ready on campus, dispatch offers will appear here for you to claim.</p>
          </div>
        ) : (
          offersList.map((offer) => {
            const isInspecting = inspectingOfferId === offer.id;
            const pLandmark = searchLandmarks(offer.pickupLandmark)[0];
            const dLandmark = searchLandmarks(offer.dropoffLandmark)[0];
            const offerRoute =
              pLandmark && dLandmark
                ? buildRoutePreview(pLandmark.coordinates, dLandmark.coordinates, pLandmark.name, dLandmark.name)
                : null;

            return (
              <article
                key={offer.id}
                className="rounded-card border border-border bg-surface p-5 shadow-card space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-action uppercase">{offer.type}</p>
                    <h3 className="mt-1 font-semibold text-base">{offer.title}</h3>
                    <p className="mt-0.5 text-xs text-text-muted">{offer.detail}</p>
                  </div>
                  <StatusPill tone="info">Eligible · Ready to accept</StatusPill>
                </div>

                {isInspecting && offerRoute && (
                  <div className="mt-3 space-y-2 border-t border-border pt-3">
                    <InteractiveCampusMap
                      pickupCoords={offerRoute.origin}
                      dropoffCoords={offerRoute.destination}
                      route={offerRoute.polyline}
                      routeInfo={offerRoute}
                      interactiveMode="none"
                      heightClass="h-[240px]"
                    />
                    <div className="flex items-center justify-between text-xs text-text-muted px-1">
                      <span>
                        {pLandmark?.name} → {dLandmark?.name}
                      </span>
                      <span>
                        Distance: <strong className="text-action">{formatDistance(offerRoute.distanceMeters)}</strong>
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
                  <div>
                    <span className="text-xs text-text-muted block">Fixed earnings</span>
                    <strong className="text-base font-semibold text-text">{formatNaira(offer.earnings)}</strong>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="ghost"
                      className="text-xs min-h-9 px-2.5"
                      onClick={() => setInspectingOfferId(isInspecting ? null : offer.id)}
                    >
                      <MapIcon className="size-3.5 mr-1" />
                      {isInspecting ? "Hide Map" : "Inspect Route"}
                    </Button>
                    <Button
                      variant="secondary"
                      className="text-xs min-h-9 px-3"
                      onClick={() => {
                        onDeclineOffer?.(offer.id);
                        setNotice("Offer declined.");
                      }}
                    >
                      Decline
                    </Button>
                    <Button
                      className="text-xs min-h-9 px-4"
                      disabled={Boolean(accepted) || Boolean(liveAssignment)}
                      onClick={() => handleClaim(offer)}
                    >
                      Accept Job
                    </Button>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </section>

      <aside className="rounded-card border border-border bg-surface p-5 shadow-card space-y-4">
        <h2 className="font-semibold text-base">Active Assigned Job</h2>
        {activeOffer ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-action uppercase">{activeOffer.type}</span>
              <StatusPill tone={isDelivered ? "success" : "info"}>
                {isDelivered
                  ? "Completed"
                  : isPickedUp
                  ? "In Transit"
                  : "Assigned · Head to Pickup"}
              </StatusPill>
            </div>
            <h3 className="font-semibold text-sm text-text">{activeOffer.title}</h3>
            <p className="text-xs text-text-muted">{activeOffer.detail}</p>

            {activeRoute && (
              <div className="space-y-1.5">
                <InteractiveCampusMap
                  zone={activeOffer.zone}
                  pickupCoords={activeRoute.origin}
                  dropoffCoords={activeRoute.destination}
                  activeRunnerCoords={
                    currentBroadcastCoords ||
                    (isPickedUp || isDelivered
                      ? activeRoute.destination
                      : activeRoute.origin)
                  }
                  route={activeRoute.polyline}
                  routeInfo={activeRoute}
                  interactiveMode="none"
                  heightClass="h-[220px]"
                />
                <div className="flex items-center justify-between text-[11px] text-text-muted px-1">
                  <span>Est: {formatDistance(activeRoute.distanceMeters)}</span>
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${activeRoute.destination.lat},${activeRoute.destination.lng}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-action hover:underline flex items-center gap-1 font-medium"
                  >
                    <Navigation className="size-3" /> Open Directions
                  </a>
                </div>
              </div>
            )}

            <div className="p-3 rounded-xl bg-surface-brand-soft border border-border text-xs text-text space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="font-semibold flex items-center gap-1.5 text-action">
                  <span
                    className={`size-2 rounded-full ${
                      isBroadcastingGps || useDeviceGps ? "bg-success animate-pulse" : "bg-text-muted"
                    }`}
                  />
                  Live GPS Tracking Stream
                </p>
                <span className="text-[10px] text-text-muted font-mono">
                  {lastBroadcastTime
                    ? `Pinged: ${lastBroadcastTime.toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      })}`
                    : "Standby"}
                </span>
              </div>
              <p className="text-[11px] text-text-muted leading-tight">
                Your coordinates are streamed via WebSocket to the recipient’s map so they know exactly when you arrive.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-border/60">
                <Button
                  variant={isBroadcastingGps ? "primary" : "secondary"}
                  className="text-xs min-h-8 px-2.5 gap-1"
                  onClick={() => setIsBroadcastingGps((prev) => !prev)}
                >
                  <Navigation className="size-3" />
                  {isBroadcastingGps ? "Pause GPS Stream" : "Simulate Movement"}
                </Button>
                {typeof navigator !== "undefined" && "geolocation" in navigator && (
                  <Button
                    variant={useDeviceGps ? "primary" : "secondary"}
                    className="text-xs min-h-8 px-2.5 gap-1"
                    onClick={() => setUseDeviceGps((prev) => !prev)}
                  >
                    <Radio className="size-3" />
                    {useDeviceGps ? "Stop Real GPS" : "Share Real GPS"}
                  </Button>
                )}
              </div>
            </div>

            {/* Customer Communication */}
            <div className="rounded-xl border border-border bg-surface-subtle p-3 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <UserRound className="size-4 text-action" />
                  <div>
                    <p className="text-xs font-semibold text-text">
                      {customerName}
                    </p>
                    <p className="text-[11px] text-text-muted">Customer Recipient</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <a
                    href={`tel:${customerPhone}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-border bg-surface hover:bg-surface-subtle text-text shadow-xs"
                  >
                    <Phone className="size-3 text-text-muted" />
                    <span>Call</span>
                  </a>
                  <Button
                    variant="secondary"
                    className="text-xs min-h-7 px-2.5 gap-1"
                    onClick={() => setIsChatOpen(true)}
                  >
                    <MessageSquare className="size-3 text-action" />
                    <span>Chat</span>
                  </Button>
                </div>
              </div>
            </div>

            {isRunnerAssigned && (
              <div className="space-y-2 pt-2 border-t border-border">
                <label className="text-xs font-medium text-text block">
                  Vendor Pickup Handover PIN
                </label>
                <p className="text-[11px] text-text-muted">
                  Ask the vendor for the 4-digit pickup handover PIN.
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    placeholder="4-digit PIN"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    className="w-28 rounded-lg border border-border px-3 py-1.5 text-xs text-text bg-background"
                  />
                  <Button
                    className="flex-1 text-xs min-h-9"
                    disabled={verifying || !pin.trim()}
                    onClick={handleVerifyPickup}
                  >
                    {verifying ? "Verifying..." : "Confirm Pickup"}
                  </Button>
                </div>
                {pinError && <p className="text-xs text-danger">{pinError}</p>}
              </div>
            )}

            {isPickedUp && (
              <div className="space-y-2 pt-2 border-t border-border">
                <label className="text-xs font-medium text-text block">
                  Customer Delivery Handover PIN
                </label>
                <p className="text-[11px] text-text-muted">
                  Ask the student recipient for their 4-digit delivery handover PIN.
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    placeholder="4-digit PIN"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    className="w-28 rounded-lg border border-border px-3 py-1.5 text-xs text-text bg-background"
                  />
                  <Button
                    className="flex-1 text-xs min-h-9"
                    disabled={verifying || !pin.trim()}
                    onClick={handleVerifyDelivery}
                  >
                    {verifying ? "Verifying..." : "Confirm Delivery"}
                  </Button>
                </div>
                {pinError && <p className="text-xs text-danger">{pinError}</p>}
              </div>
            )}

            {isDelivered ? (
              <div className="pt-2 border-t border-border space-y-2">
                <div className="p-2.5 rounded-xl bg-success-soft text-success text-xs flex items-center gap-2">
                  <CheckCircle2 className="size-4 shrink-0" />
                  <span>Job completed! Earnings credited.</span>
                </div>
                <Button
                  variant="secondary"
                  className="w-full text-xs min-h-9"
                  onClick={() => {
                    setAccepted(null);
                    onClearCompletedAssignment?.();
                    onRefresh?.();
                  }}
                >
                  Clear & View New Jobs
                </Button>
              </div>
            ) : !liveAssignment ? (
              <div className="space-y-2 pt-2 border-t border-border">
                <Button
                  className="w-full text-xs min-h-10"
                  onClick={() => {
                    setAccepted(null);
                    setNotice("Errand completed.");
                  }}
                >
                  Finish Errand
                </Button>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-surface-subtle text-center text-xs text-text-muted space-y-2">
            <Bike className="size-8 mx-auto text-text-muted opacity-50" />
            <p className="font-medium text-text">No active errand right now.</p>
            <p>Accept an eligible offer from the left to start live navigation.</p>
          </div>
        )}
      </aside>

      {isChatOpen && activeOffer && (
        <RunnerOrderChatModal
          orderId={effectiveOrderId}
          aliasOrderId={effectiveOrderAlias}
          customerName={customerName}
          customerPhone={customerPhone}
          dropoffLandmark={activeOffer.dropoffLandmark}
          orderNumber={activeOffer.title}
          onClose={() => setIsChatOpen(false)}
        />
      )}
    </div>
  );
}

function RunnerWallet({ setNotice }: { setNotice: (value: string) => void }) {
  const { state, dispatch } = useBuyerDemo();
  const { wallet, payout } = state.runnerProfile;
  const [ledger, setLedger] = useState<PayableLedgerResponseDto | null>(null);
  const storedUser = getStoredUser();
  const canReadLedger =
    storedUser?.activeRole === "RUNNER" ||
    storedUser?.roles.includes("RUNNER") === true;
  const policy = state.runnerPayoutFeePolicy;
  const [cashoutOpen, setCashoutOpen] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [historyTab, setHistoryTab] = useState<"payouts" | "earnings">(
    "payouts",
  );
  const [statusFilter, setStatusFilter] = useState<
    "all" | "pending" | "processing" | "paid" | "failed" | "reversed"
  >("all");
  const amountMinor = Math.round(Number(amount) * 100);
  const breakdown = calculateRunnerPayoutBreakdown(amountMinor, policy);
  const hasActivePayout = wallet.payouts.some(
    (item) => item.status === "pending" || item.status === "processing",
  );
  // Payout execution remains unavailable until a settlement provider and
  // operational approval are in place. Earnings can still be reviewed here.
  const canRequest = false;
  const totalPaidOutMinor = wallet.payouts
    .filter((item) => item.status === "paid")
    .reduce((total, item) => total + item.grossAmountMinor, 0);
  const totalEarnedMinor =
    wallet.availableMinor + wallet.pendingMinor + totalPaidOutMinor;
  const availableEarningsMinor = ledger?.balanceKobo ?? wallet.availableMinor;
  const visiblePayouts = wallet.payouts.filter(
    (item) => statusFilter === "all" || item.status === statusFilter,
  );

  useEffect(() => {
    if (!cashoutOpen) return;

    function closeOnEscape(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") setCashoutOpen(false);
    }

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [cashoutOpen]);

  useEffect(() => {
    let active = true;
    if (!canReadLedger) return;
    financeApi
      .getRunnerLedger()
      .then((result) => {
        if (active) setLedger(result);
      })
      .catch(() => {
        // Keep the existing offline preview when the finance API is unavailable.
      });
    return () => {
      active = false;
    };
  }, [canReadLedger]);

  function validateAmount() {
    if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
      return "Enter a cash-out amount greater than ₦0.";
    }
    if (amountMinor < policy.minimumWithdrawalMinor) {
      return `The minimum cash-out amount is ${formatNaira(policy.minimumWithdrawalMinor)}.`;
    }
    if (amountMinor > wallet.availableMinor) {
      return "The cash-out amount is above your available earnings.";
    }
    if (breakdown.netAmountMinor <= 0) {
      return "The selected amount does not leave a payable bank amount after charges.";
    }
    return "";
  }

  function beginReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validationError = validateAmount();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError("");
    setReviewing(true);
  }

  function confirmPayout() {
    dispatch({
      type: "REQUEST_RUNNER_PAYOUT",
      id: `payout-${crypto.randomUUID()}`,
      amountMinor,
      requestedAt: new Date().toISOString(),
    });
    setAmount("");
    setReviewing(false);
    setCashoutOpen(false);
    setNotice(
      "Simulated payout request is pending provider submission. Your gross cash-out amount is reserved until its outcome is confirmed.",
    );
  }

  function setPayoutStatus(
    payoutId: string,
    status: "processing" | "paid" | "failed" | "reversed",
  ) {
    dispatch({
      type: "SET_RUNNER_PAYOUT_STATUS",
      payoutId,
      status,
      occurredAt: new Date().toISOString(),
    });
    setNotice(
      `Simulated provider outcome recorded: ${status}. No real bank transfer was made.`,
    );
  }

  const metricCards = [
    {
      label: "Pending earnings",
      value: wallet.pendingMinor,
      detail: "From completed jobs",
      icon: Clock3,
      tone: "bg-warning-soft text-warning",
    },
    {
      label: "Available earnings",
      value: availableEarningsMinor,
      detail: ledger ? "Payable tracking" : "Awaiting settlement",
      icon: WalletCards,
      tone: "bg-success-soft text-success",
    },
    {
      label: "Tips received",
      value: wallet.tipsMinor,
      detail: "All time",
      icon: Gift,
      tone: "bg-danger-soft text-danger",
    },
  ];

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_25rem]">
      <div className="min-w-0 space-y-5">
        <section className="grid gap-4 sm:grid-cols-3">
          {metricCards.map(({ label, value, detail, icon: Icon, tone }) => (
            <article
              key={label}
              className="flex items-center gap-3 rounded-card border border-border bg-surface p-4 shadow-card sm:block sm:p-5"
            >
              <span
                className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${tone}`}
              >
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm text-text-muted sm:mt-4">{label}</p>
                <p className="mt-0.5 text-xl font-medium tracking-tight tabular-nums sm:mt-1 sm:text-2xl">
                  {formatNaira(value)}
                </p>
                <p className="mt-1 text-xs text-text-muted sm:mt-2">{detail}</p>
              </div>
            </article>
          ))}
        </section>

        <section className="rounded-card border border-border bg-surface p-5 shadow-card">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-medium">Cash out to bank</h2>
              <div className="mt-3 flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-lg bg-surface-subtle text-text">
                  <Landmark className="size-5" aria-hidden="true" />
                </span>
                <p className="text-sm">
                  <span className="block font-medium">{payout.bank}</span>
                  <span className="text-text-muted">
                    {payout.accountName} · •••• {payout.last4}
                  </span>
                </p>
                {payout.status === "verified" && (
                  <StatusPill tone="success">Verified</StatusPill>
                )}
              </div>
            </div>
            <Button
              type="button"
              disabled={!canRequest}
              aria-describedby="payout-availability"
            >
              <ArrowUp className="size-4" aria-hidden="true" /> Cash out unavailable
            </Button>
          </div>
          <p id="payout-availability" className="mt-4 rounded-xl bg-info-soft p-3 text-sm text-info">
            Payout transfers are not enabled yet. We will notify you when a
            verified settlement provider is available.
          </p>
          {payout.status !== "verified" && (
            <p className="mt-4 rounded-xl bg-warning-soft p-3 text-sm text-warning">
              Payout requests are paused while the edited destination is pending
              simulated verification.
            </p>
          )}
          {hasActivePayout && (
            <p className="mt-4 rounded-xl bg-info-soft p-3 text-sm text-info">
              A cash-out is already pending provider confirmation. Another
              request can be made after this simulated payout reaches a final
              status.
            </p>
          )}
        </section>

        <section className="grid gap-3 sm:grid-cols-2 sm:gap-4">
          <article className="flex items-center gap-3 rounded-card border border-border bg-surface p-4 shadow-card sm:block sm:p-5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-success-soft text-success">
              <Clock3 className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm text-text-muted sm:mt-4">Total earned</p>
              <p className="mt-0.5 text-xl font-medium tabular-nums sm:mt-1 sm:text-2xl">
                {formatNaira(totalEarnedMinor)}
              </p>
              <p className="mt-1 text-xs text-text-muted sm:mt-2">
                All-time earnings shown in this demo
              </p>
            </div>
          </article>
          <article className="flex items-center gap-3 rounded-card border border-border bg-surface p-4 shadow-card sm:block sm:p-5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-info-soft text-info">
              <Send className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm text-text-muted sm:mt-4">Recorded payout history</p>
              <p className="mt-0.5 text-xl font-medium tabular-nums sm:mt-1 sm:text-2xl">
                {formatNaira(totalPaidOutMinor)}
              </p>
              <p className="mt-1 text-xs text-text-muted sm:mt-2">
                Transfer confirmation is not available yet
              </p>
            </div>
          </article>
        </section>

        <section className="rounded-card border border-border bg-surface shadow-card">
          <div className="flex flex-col gap-3 border-b border-border px-5 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div
              className="flex gap-5"
              role="tablist"
              aria-label="Wallet history"
            >
              <button
                type="button"
                role="tab"
                aria-selected={historyTab === "payouts"}
                onClick={() => setHistoryTab("payouts")}
                className={`border-b-2 pb-3 text-sm font-medium ${historyTab === "payouts" ? "border-success text-success" : "border-transparent text-text-muted"}`}
              >
                Payout history
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={historyTab === "earnings"}
                onClick={() => setHistoryTab("earnings")}
                className={`border-b-2 pb-3 text-sm font-medium ${historyTab === "earnings" ? "border-success text-success" : "border-transparent text-text-muted"}`}
              >
                Earnings history
              </button>
            </div>
            {historyTab === "payouts" && (
              <label className="sr-only" htmlFor="payout-status-filter">
                Filter payout history
              </label>
            )}
            {historyTab === "payouts" && (
              <select
                id="payout-status-filter"
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value as typeof statusFilter)
                }
                className="min-h-10 rounded-xl border border-border bg-surface px-3 text-sm"
              >
                <option value="all">All statuses</option>
                <option value="pending">Pending requests</option>
                <option value="processing">Processing</option>
                <option value="paid">Paid</option>
                <option value="failed">Failed</option>
                <option value="reversed">Reversed</option>
              </select>
            )}
          </div>
          {historyTab === "payouts" ? (
            <div className="overflow-x-auto">
              <table className="min-w-[48rem] w-full text-left text-sm">
                <thead className="bg-surface-subtle text-xs text-text-muted">
                  <tr>
                    <th className="px-5 py-3 font-medium">Date &amp; time</th>
                    <th className="px-4 py-3 font-medium">Amount</th>
                    <th className="px-4 py-3 font-medium">Fee</th>
                    <th className="px-4 py-3 font-medium">Net payout</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-5 py-3 font-medium">Reference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visiblePayouts.map((item) => (
                    <tr key={item.id}>
                      <td className="px-5 py-4 text-text-muted">
                        {formatLagosDate(item.requestedAt)}
                      </td>
                      <td className="px-4 py-4 font-medium tabular-nums">
                        {formatNaira(item.grossAmountMinor)}
                      </td>
                      <td className="px-4 py-4 tabular-nums">
                        {formatNaira(item.platformFeeMinor)}
                      </td>
                      <td className="px-4 py-4 font-medium tabular-nums">
                        {formatNaira(item.netAmountMinor)}
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-2">
                          <StatusPill
                            tone={
                              item.status === "paid"
                                ? "success"
                                : item.status === "failed" ||
                                    item.status === "reversed"
                                  ? "warning"
                                  : "info"
                            }
                          >
                            {item.status[0].toUpperCase() +
                              item.status.slice(1)}
                          </StatusPill>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-xs text-text-muted">
                        {item.id}
                        <span className="block">
                          Policy v{item.feePolicySnapshot.policyVersion}
                          {item.restoredAt ? " · restored" : ""}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {!visiblePayouts.length && (
                    <tr>
                      <td className="px-5 py-8 text-text-muted" colSpan={6}>
                        No payout requests match this filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-5 text-sm text-text-muted">
              Individual earning entries will appear here as completed jobs are
              settled. This preview keeps payout records separate from earning
              records.
            </div>
          )}
        </section>

        <section aria-labelledby="wallet-help" className="pt-2">
          <h2 id="wallet-help" className="text-lg font-medium">
            Need help?
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <WalletHelpCard
              icon={Clock3}
              title="When can I withdraw?"
              text="Payout transfers will open after settlement operations are approved."
            />
            <WalletHelpCard
              icon={Info}
              title="What are the charges?"
              text="Transfer charges will be shown before any future payout request."
            />
            <WalletHelpCard
              icon={Landmark}
              title="Bank account"
              text="A verified settlement destination will be required when payouts open."
            />
            <WalletHelpCard
              icon={CircleHelp}
              title="Still need help?"
              text="Contact support if a payout status needs attention."
            />
          </div>
        </section>
        <p className="text-xs leading-5 text-text-muted">
          Earnings and payout records are tracking information, not a bank
          balance or confirmation of a transfer.
        </p>
      </div>

      {cashoutOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-text/35 p-0 sm:items-center sm:p-5"
          onClick={() => setCashoutOpen(false)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="withdraw-title"
            className="max-h-[calc(100dvh-1rem)] w-full overflow-y-auto rounded-t-card border border-border bg-surface p-5 shadow-card sm:max-w-md sm:rounded-card"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="withdraw-title" className="text-lg font-medium">
                  Withdraw earnings
                </h2>
                <p className="mt-1 text-sm text-text-muted">
                  Choose how much to send to your bank account.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCashoutOpen(false)}
                className="rounded-lg p-2 text-text-muted hover:bg-surface-subtle"
                aria-label="Close cash-out"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-5 rounded-xl bg-success-soft p-4">
              <div className="flex items-center gap-3 text-success">
                <WalletCards className="size-6" aria-hidden="true" />
                <div>
                  <p className="text-sm text-text-muted">
                    Available for cash-out
                  </p>
                  <p className="mt-1 text-2xl font-medium text-text tabular-nums">
                {formatNaira(availableEarningsMinor)}
                  </p>
                </div>
              </div>
            </div>
            <form className="mt-5" onSubmit={beginReview}>
              {!reviewing ? (
                <>
                  <label
                    className="text-sm font-medium"
                    htmlFor="payout-amount"
                  >
                    Cash-out amount (NGN)
                  </label>
                  <input
                    id="payout-amount"
                    name="amount"
                    type="number"
                    min={policy.minimumWithdrawalMinor / 100}
                    max={wallet.availableMinor / 100}
                    step="1"
                    required
                    value={amount}
                    onChange={(event) => {
                      setAmount(event.target.value);
                      setError("");
                    }}
                    aria-describedby={error ? "payout-amount-error" : undefined}
                    className="mt-2 min-h-12 w-full rounded-xl border border-border bg-surface px-3 text-sm"
                  />
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        setAmount("1000");
                        setError("");
                      }}
                    >
                      ₦1,000
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        setAmount("5000");
                        setError("");
                      }}
                    >
                      ₦5,000
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        setAmount("10000");
                        setError("");
                      }}
                    >
                      ₦10,000
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        setAmount(String(wallet.availableMinor / 100));
                        setError("");
                      }}
                    >
                      Use all available
                    </Button>
                  </div>
                  <p className="mt-3 text-xs text-text-muted">
                    Minimum {formatNaira(policy.minimumWithdrawalMinor)}. Enter
                    an amount up to {formatNaira(wallet.availableMinor)}.
                  </p>
                  {error && (
                    <p
                      id="payout-amount-error"
                      className="mt-3 text-sm text-danger"
                      role="alert"
                    >
                      {error}
                    </p>
                  )}
                  <Button className="mt-5 w-full" type="submit">
                    Review cash-out{" "}
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </Button>
                </>
              ) : (
                <>
                  <h3 className="font-medium">Review cash-out</h3>
                  <dl className="mt-4 space-y-3 rounded-xl border border-border p-4 text-sm">
                    <PayoutLine
                      label="Withdrawal amount"
                      value={breakdown.grossAmountMinor}
                    />
                    <PayoutLine
                      label={`Platform cash-out charge (${policy.enabled ? `${policy.percentageBasisPoints / 100}%` : "disabled"})`}
                      value={-breakdown.platformFeeMinor}
                    />
                    <PayoutLine
                      label="Other applicable charges"
                      value={-breakdown.otherChargesMinor}
                    />
                    <div className="flex justify-between border-t border-border pt-3 font-medium">
                      <dt>Net bank payout</dt>
                      <dd className="text-success">
                        {formatNaira(breakdown.netAmountMinor)}
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-4 rounded-xl bg-info-soft p-3 text-xs leading-5 text-info">
                    QuickErrand absorbs the provider transfer cost in this
                    preview. A request is not a confirmed bank transfer.
                  </p>
                  <div className="mt-4 rounded-xl border border-border p-3 text-sm">
                    <p className="font-medium">Bank account</p>
                    <p className="mt-1 text-text-muted">
                      {payout.bank} · {payout.accountName} · •••• {payout.last4}
                    </p>
                  </div>
                  <Button
                    className="mt-5 w-full"
                    type="button"
                    onClick={confirmPayout}
                  >
                    Confirm cash-out{" "}
                    <ArrowUp className="size-4" aria-hidden="true" />
                  </Button>
                  <Button
                    className="mt-2 w-full"
                    type="button"
                    variant="secondary"
                    onClick={() => setReviewing(false)}
                  >
                    Edit amount
                  </Button>
                </>
              )}
            </form>
          </aside>
        </div>
      )}
    </div>
  );
}

function WalletHelpCard({
  icon: Icon,
  title,
  text,
}: {
  icon: typeof Clock3;
  title: string;
  text: string;
}) {
  return (
    <article className="rounded-card border border-border bg-surface p-4 shadow-card">
      <span className="flex size-9 items-center justify-center rounded-lg bg-info-soft text-info">
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <h3 className="mt-3 text-sm font-medium">{title}</h3>
      <p className="mt-1 text-xs leading-5 text-text-muted">{text}</p>
    </article>
  );
}

function PayoutLine({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-text-muted">{label}</dt>
      <dd className="tabular-nums">
        {value < 0 ? "−" : ""}
        {formatNaira(Math.abs(value))}
      </dd>
    </div>
  );
}

function RunnerOrderChatContent({
  orderId,
  aliasOrderId,
  customerName,
}: {
  orderId: string;
  aliasOrderId?: string;
  customerName: string;
}) {
  const [messages, setMessages] = useState<LocalOrderChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const loadAndSyncMessages = async () => {
    const localMsgs = chatApi.getLocalMessages(orderId, aliasOrderId);
    let backendMsgs: BackendChatMessageDto[] = [];
    const targetBackendId =
      orderId && orderId.includes("-") && orderId.length > 20
        ? orderId
        : aliasOrderId && aliasOrderId.includes("-") && aliasOrderId.length > 20
        ? aliasOrderId
        : null;

    if (targetBackendId) {
      try {
        backendMsgs = await chatApi.getMessages(targetBackendId);
      } catch {
        // quiet fallback
      }
    }

    const merged = mergeAndDeduplicateMessages(localMsgs, backendMsgs, "runner");

    // Seed welcoming inquiry if completely blank
    if (merged.length === 0) {
      const initId = `init-buyer-${orderId}`;
      setMessages([
        {
          id: initId,
          sender: "buyer",
          body: "Hello! Thank you for picking up my order. Please let me know if you need any directions.",
          sentAt: new Date(Date.now() - 120000).toISOString(),
        },
      ]);
      return;
    }

    setMessages(merged);
  };

  useEffect(() => {
    loadAndSyncMessages();
    const interval = setInterval(loadAndSyncMessages, 2500);

    const onChatUpdate = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (
        !detail ||
        detail.orderId === orderId ||
        detail.aliasOrderId === orderId ||
        (aliasOrderId &&
          (detail.orderId === aliasOrderId || detail.aliasOrderId === aliasOrderId))
      ) {
        loadAndSyncMessages();
      }
    };
    window.addEventListener("quickerrand_chat_updated", onChatUpdate);

    return () => {
      clearInterval(interval);
      window.removeEventListener("quickerrand_chat_updated", onChatUpdate);
    };
  }, [orderId, aliasOrderId]);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSend = async (text: string) => {
    if (!text.trim()) return;
    const cleanText = text.trim();
    const newMsg: LocalOrderChatMessage = {
      id: `runner-msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sender: "runner",
      body: cleanText,
      sentAt: new Date().toISOString(),
    };

    chatApi.saveLocalMessage(orderId, newMsg, aliasOrderId);

    setMessages((prev) => {
      const filtered = prev.filter(
        (m) =>
          m.id !== newMsg.id &&
          !(
            m.sender === "runner" &&
            m.body.trim().toLowerCase() === cleanText.toLowerCase()
          ),
      );
      return [...filtered, newMsg].sort(
        (a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime(),
      );
    });
    setDraft("");

    const targetBackendId =
      orderId && orderId.includes("-") && orderId.length > 20
        ? orderId
        : aliasOrderId && aliasOrderId.includes("-") && aliasOrderId.length > 20
        ? aliasOrderId
        : null;

    if (targetBackendId) {
      try {
        await chatApi.sendMessage(targetBackendId, cleanText);
      } catch (err) {
        console.warn("Backend chat send error:", err);
      }
    }
  };

  const quickReplies = [
    "Heading to pickup point now!",
    "Order collected, on my way to you!",
    "I've arrived at your hostel / dropoff spot.",
  ];

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="flex-1 space-y-3 overflow-y-auto bg-canvas p-4 text-sm">
        {messages.map((m) => {
          const isRunner = m.sender === "runner";
          return (
            <div
              key={m.id}
              className={`flex ${isRunner ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-xs ${
                  isRunner
                    ? "bg-action text-on-action"
                    : "border border-border bg-surface text-text shadow-2xs"
                }`}
              >
                <p className="leading-relaxed">{m.body}</p>
                <time
                  className={`mt-1 block text-[10px] ${
                    isRunner ? "text-white/80" : "text-text-muted"
                  }`}
                >
                  {new Date(m.sentAt).toLocaleTimeString("en-NG", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>
              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      <div className="flex gap-1.5 overflow-x-auto border-t border-border bg-surface px-3 py-2">
        {quickReplies.map((qr) => (
          <button
            key={qr}
            type="button"
            onClick={() => handleSend(qr)}
            className="shrink-0 rounded-full border border-border bg-surface-subtle px-2.5 py-1 text-[11px] font-medium text-text-muted hover:border-action/40 hover:text-action transition-colors"
          >
            {qr}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend(draft);
        }}
        className="flex items-center gap-2 border-t border-border bg-surface p-3"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={`Message ${customerName}...`}
          className="flex-1 rounded-xl border border-border bg-background px-3 py-2 text-xs text-text placeholder:text-text-muted focus:border-action focus:outline-hidden"
        />
        <Button
          type="submit"
          disabled={!draft.trim()}
          className="shrink-0 text-xs min-h-9 px-3 gap-1"
        >
          <Send className="size-3.5" />
          <span>Send</span>
        </Button>
      </form>
    </div>
  );
}

function RunnerOrderChatModal({
  orderId,
  aliasOrderId,
  customerName,
  customerPhone,
  dropoffLandmark,
  orderNumber,
  onClose,
}: {
  orderId: string;
  aliasOrderId?: string;
  customerName: string;
  customerPhone: string;
  dropoffLandmark: string;
  orderNumber: string;
  onClose: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="runner-chat-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <div className="flex h-[580px] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl">
        <header className="flex items-center justify-between border-b border-border bg-surface px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-full bg-surface-brand-soft text-action font-semibold text-sm">
              {customerName[0] || "C"}
            </span>
            <div>
              <h2 id="runner-chat-title" className="text-sm font-semibold text-text">
                {customerName}
              </h2>
              <p className="text-[11px] text-text-muted">
                {orderNumber} · {dropoffLandmark}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={`tel:${customerPhone}`}
              className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-text hover:bg-surface-subtle"
            >
              <Phone className="size-3 text-text-muted" />
              <span>Call</span>
            </a>
            <button
              onClick={onClose}
              className="grid size-8 place-items-center rounded-lg text-text-muted hover:bg-surface-subtle hover:text-text cursor-pointer"
              aria-label="Close chat"
            >
              <X className="size-4" />
            </button>
          </div>
        </header>

        <RunnerOrderChatContent
          orderId={orderId}
          aliasOrderId={aliasOrderId}
          customerName={customerName}
        />
      </div>
    </div>
  );
}

function RunnerMessages({
  liveAssignment,
  activeOffer,
  setNotice,
}: {
  liveAssignment?: RunnerAssignmentDto | null;
  activeOffer?: RunnerOffer | null;
  setNotice?: (value: string) => void;
}) {
  const { state } = useBuyerDemo();
  const effectiveOrderId =
    liveAssignment?.job?.orderId ||
    activeOffer?.orderId ||
    (activeOffer && !activeOffer.id.startsWith("offer-") ? activeOffer.id : undefined) ||
    state.orders[0]?.id ||
    "QE-DEMO-ORDER";

  const effectiveOrderAlias =
    liveAssignment?.job?.order?.orderNumber ||
    activeOffer?.orderNumber ||
    (activeOffer?.title?.startsWith("Order #")
      ? activeOffer.title.replace("Order #", "")
      : undefined) ||
    state.orders[0]?.id;

  const customerName =
    liveAssignment?.job?.order?.buyer?.fullName ||
    "Campus Student (Recipient)";
  const customerPhone =
    liveAssignment?.job?.order?.buyer?.phone ||
    "08012345678";

  return (
    <div className="grid gap-5 md:grid-cols-[300px_minmax(0,1fr)]">
      <aside className="rounded-card border border-border bg-surface p-4 shadow-card space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-text">Errand Conversations</h2>
          <p className="mt-0.5 text-xs text-text-muted">
            Direct channels with assigned recipients & support
          </p>
        </div>

        <div className="space-y-2">
          {activeOffer ? (
            <div className="rounded-xl border border-action/30 bg-surface-brand-soft p-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-action">
                  Active Delivery
                </span>
                <span className="size-2 rounded-full bg-success animate-pulse" />
              </div>
              <p className="mt-1 font-semibold text-xs text-text">{customerName}</p>
              <p className="text-[11px] text-text-muted">{activeOffer.title}</p>
              <p className="mt-1 text-[11px] text-text-muted">
                Dropoff: {activeOffer.dropoffLandmark}
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-border bg-surface-subtle p-3 text-xs text-text-muted">
              No active job assigned yet. Direct student messages unlock when you accept a delivery.
            </div>
          )}

          <div className="rounded-xl border border-border p-3 hover:bg-surface-subtle transition-colors">
            <p className="font-medium text-xs text-text">QuickErrand Support</p>
            <p className="text-[11px] text-text-muted">Operations & Campus Safety</p>
          </div>
        </div>
      </aside>

      <section className="rounded-card border border-border bg-surface shadow-card flex flex-col h-[560px] overflow-hidden">
        {activeOffer ? (
          <>
            <header className="flex items-center justify-between border-b border-border bg-surface px-4 py-3">
              <div>
                <h3 className="text-sm font-semibold text-text">{customerName}</h3>
                <p className="text-xs text-text-muted">
                  Recipient for {activeOffer.title} · {activeOffer.dropoffLandmark}
                </p>
              </div>
              <a
                href={`tel:${customerPhone}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-text hover:bg-surface-subtle shadow-xs"
              >
                <Phone className="size-3.5 text-text-muted" />
                <span>Call ({customerPhone})</span>
              </a>
            </header>

            <RunnerOrderChatContent
              orderId={effectiveOrderId}
              aliasOrderId={effectiveOrderAlias}
              customerName={customerName}
            />
          </>
        ) : (
          <div className="m-auto text-center p-8 max-w-sm">
            <MessageCircle className="mx-auto size-10 text-text-muted/60" />
            <h3 className="mt-3 text-sm font-semibold text-text">No active job conversation</h3>
            <p className="mt-1 text-xs text-text-muted">
              When you accept a campus errand offer, you will be able to message and coordinate directly with the student recipient here.
            </p>
            <ButtonLink className="mt-4" variant="secondary" href={routes.runner.jobs}>
              View Available Jobs
            </ButtonLink>
          </div>
        )}
      </section>
    </div>
  );
}

type ProfilePanel =
  | "personal"
  | "kyc"
  | "notifications"
  | "security"
  | "work"
  | "gas"
  | "availability"
  | "serviceArea"
  | "payout"
  | "issue";

const fieldClass =
  "mt-1 min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm";
const runnerServices: { value: RunnerService; label: string }[] = [
  { value: "food", label: "Food delivery" },
  { value: "grocery", label: "Grocery delivery" },
  { value: "package", label: "Package delivery" },
  { value: "errand", label: "Custom errands" },
];
const runnerDays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const runnerZones = [
  "Samaru North Gate & Ribadu Area",
  "Main Campus & Faculties",
  "Hostels & Residential Halls",
  "Kashim Ibrahim Library Complex",
];

function RunnerProfile({ setNotice }: { setNotice: (value: string) => void }) {
  const { state, dispatch } = useBuyerDemo();
  const runner = state.runnerProfile;
  const [panel, setPanel] = useState<ProfilePanel | null>(null);
  const avatarInput = useRef<HTMLInputElement>(null);

  function saveAndClose(message: string) {
    setPanel(null);
    if (message) {
      setNotice(message);
    }
  }

  function updateAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 1_500_000) {
      setNotice("Choose a PNG, JPEG or WebP image smaller than 1.5 MB.");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return;
      dispatch({
        type: "UPDATE_RUNNER_PROFILE",
        profile: { avatar: reader.result },
      });
      setNotice("Runner profile photo updated in this browser.");
    };
    reader.onerror = () => setNotice("The selected image could not be loaded.");
    reader.readAsDataURL(file);
    event.target.value = "";
  }

  return (
    <>
      <section className="rounded-card border border-border bg-surface p-5 shadow-card sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div className="relative shrink-0">
            <Image
              src={runner.avatar}
              alt={`${runner.firstName} ${runner.lastName}`}
              width={88}
              height={88}
              unoptimized={runner.avatar.startsWith("data:")}
              className="size-22 rounded-full object-cover ring-4 ring-surface-brand-soft"
            />
            <input
              ref={avatarInput}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={updateAvatar}
            />
            <button
              type="button"
              onClick={() => avatarInput.current?.click()}
              className="absolute -right-1 -bottom-1 grid min-h-11 min-w-11 place-items-center rounded-full border border-border bg-surface text-xs font-medium text-action"
              aria-label="Update runner profile photo"
            >
              Photo
            </button>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-medium">
                {runner.firstName} {runner.lastName}
              </h2>
              <StatusPill
                tone={
                  runner.kyc.status === "verified"
                    ? "success"
                    : runner.kyc.status === "rejected"
                      ? "warning"
                      : "warning"
                }
              >
                KYC {runner.kyc.status}
              </StatusPill>
            </div>
            <p className="mt-1 text-sm text-text-muted">{runner.campus}</p>
            <p className="mt-2 text-sm">{runner.bio}</p>
          </div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setPanel("personal")}
          >
            Edit profile
          </Button>
        </div>
      </section>

      <div className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <ProfileGroup
          title="Account"
          description="Personal and security settings"
        >
          <SettingButton
            icon={<UserRound className="size-5" />}
            label="Personal information"
            detail="Name, email, phone and photo"
            onClick={() => setPanel("personal")}
          />
          <SettingButton
            icon={<ShieldCheck className="size-5" />}
            label="KYC verification"
            detail={`Student ID and identity status · ${runner.kyc.status}`}
            onClick={() => setPanel("kyc")}
          />
          <SettingButton
            icon={<MapPin className="size-5" />}
            label="Service area"
            detail={`${runner.campus} · ${runner.work.serviceAreas.length} active zone${runner.work.serviceAreas.length === 1 ? "" : "s"}`}
            onClick={() => setPanel("serviceArea")}
          />
          <SettingButton
            icon={<Bell className="size-5" />}
            label="Notifications"
            detail="Job alerts, sound and SMS"
            onClick={() => setPanel("notifications")}
          />
          <SettingButton
            icon={<LockKeyhole className="size-5" />}
            label="Privacy and security"
            detail={`Sign-in protection · ${runner.security.otherSessions} other sessions`}
            onClick={() => setPanel("security")}
          />
        </ProfileGroup>
        <ProfileGroup
          title="Work & eligibility"
          description="Transport, active services and schedule"
        >
          <SettingButton
            icon={<Bike className="size-5" />}
            label="Transport and services"
            detail={`${runner.work.transport} · ${runner.work.services.length} active standard services`}
            onClick={() => setPanel("work")}
          />
          <SettingButton
            icon={<Fuel className="size-5" />}
            iconTone="warning"
            label="Gas refill eligibility"
            detail={`Separate review · ${runner.work.gasStatus.replace("_", " ")}`}
            onClick={() => setPanel("gas")}
          />
          <SettingButton
            icon={<CalendarDays className="size-5" />}
            label="Availability preferences"
            detail={`${runner.work.availabilityStart}–${runner.work.availabilityEnd} · ${runner.work.serviceAreas.length} zones`}
            onClick={() => setPanel("availability")}
          />
        </ProfileGroup>
        <ProfileGroup
          title="Payments / payout"
          description="Earnings and payout destination"
        >
          <ProfileLink
            icon={<WalletCards className="size-5" />}
            label="Runner wallet"
            detail="Balance, requests and payout history"
            href={routes.runner.wallet}
          />
          <SettingButton
            icon={<CreditCard className="size-5" />}
            label="Payout account"
            detail={`${runner.payout.bank} · •••• ${runner.payout.last4} · ${runner.payout.status}`}
            onClick={() => setPanel("payout")}
          />
          <ProfileLink
            icon={<UserRound className="size-5" />}
            label="Buyer profile"
            detail="Switch to your buyer account"
            href={routes.profile}
          />
        </ProfileGroup>
        <ProfileGroup
          title="Help & support"
          description="Assistance, safety & incident reporting"
        >
          <ProfileLink
            icon={<MessageCircle className="size-5" />}
            iconContainerClassName="grid size-10 shrink-0 place-items-center rounded-xl bg-[#edf7ef] text-[#168347]"
            label="Messages"
            detail="Buyer & vendor conversations"
            href={routes.runner.messages}
          />
          <SettingButton
            icon={<AlertCircle className="size-5" />}
            iconTone="alert"
            iconContainerClassName="grid size-10 shrink-0 place-items-center rounded-xl bg-[#fef2f2] text-[#dc2626]"
            label="Report an Issue"
            detail="Safety, payment or delivery problem"
            onClick={() => setPanel("issue")}
          />
        </ProfileGroup>
      </div>

      {panel && (
        <ProfileModal title={panelTitle(panel)} onClose={() => setPanel(null)}>
          <ProfilePanelContent
            panel={panel}
            runner={runner}
            dispatch={dispatch}
            close={saveAndClose}
          />
        </ProfileModal>
      )}
    </>
  );
}

function ProfileGroup({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-card border border-border bg-surface p-5 shadow-card">
      <h2 className="font-medium">{title}</h2>
      <p className="mt-1 text-sm text-text-muted">{description}</p>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function SettingButton({
  icon,
  iconTone = "action",
  iconContainerClassName,
  label,
  detail,
  onClick,
}: {
  icon: ReactNode;
  iconTone?: "action" | "warning" | "alert";
  iconContainerClassName?: string;
  label: string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-17 w-full items-center gap-3 border-t border-border py-3 text-left hover:bg-surface-subtle"
    >
      <span
        className={
          iconContainerClassName ??
          `grid size-10 shrink-0 place-items-center rounded-xl ${
            iconTone === "warning"
              ? "bg-warning-soft text-warning"
              : iconTone === "alert"
                ? "bg-[#fef2f2] text-[#dc2626]"
                : "bg-surface-brand-soft text-action"
          }`
        }
        aria-hidden="true"
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <strong className="block text-sm font-medium">{label}</strong>
        <span className="mt-0.5 block text-xs text-text-muted sm:truncate">
          {detail}
        </span>
      </span>
      <ChevronRight
        className="size-4 shrink-0 text-text-muted"
        aria-hidden="true"
      />
    </button>
  );
}

function ProfileLink({
  icon,
  iconContainerClassName,
  label,
  detail,
  href,
}: {
  icon: ReactNode;
  iconContainerClassName?: string;
  label: string;
  detail: string;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="flex min-h-17 items-center gap-3 border-t border-border py-3 text-left hover:bg-surface-subtle"
    >
      <span
        className={
          iconContainerClassName ??
          "grid size-10 shrink-0 place-items-center rounded-xl bg-surface-brand-soft text-action"
        }
        aria-hidden="true"
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <strong className="block text-sm font-medium">{label}</strong>
        <span className="mt-0.5 block text-xs text-text-muted sm:truncate">
          {detail}
        </span>
      </span>
      <ChevronRight
        className="size-4 shrink-0 text-text-muted"
        aria-hidden="true"
      />
    </Link>
  );
}

function panelTitle(panel: ProfilePanel) {
  return {
    personal: "Personal information",
    kyc: "KYC verification",
    notifications: "Notification preferences",
    security: "Privacy and security",
    work: "Transport and approved services",
    gas: "Gas refill eligibility",
    availability: "Availability and service areas",
    serviceArea: "Service area and delivery zones",
    payout: "Payout account",
    issue: "Report an Issue",
  }[panel];
}

function ProfileModal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = dialog.current;
    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    if (element && !element.open) {
      if (typeof element.showModal === "function") {
        element.showModal();
      } else {
        element.setAttribute("open", "true");
      }
      closeButton.current?.focus();
    }
    return () => {
      if (element?.open) {
        if (typeof element.close === "function") {
          element.close();
        } else {
          element.removeAttribute("open");
        }
      }
      opener?.focus();
    };
  }, []);

  function keepFocusInside(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== "Tab") return;
    const focusable = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => !element.hidden);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="runner-profile-modal-title"
      onKeyDown={keepFocusInside}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(42rem,calc(100vw-2rem))] overflow-y-auto rounded-card border border-border bg-surface p-0 text-text shadow-card backdrop:bg-text/30"
    >
      <div className="w-full p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4">
          <h2 id="runner-profile-modal-title" className="text-lg font-medium">
            {title}
          </h2>
          <button
            ref={closeButton}
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-xl px-3 text-sm text-action"
          >
            Close
          </button>
        </div>
        <div className="mt-5">{children}</div>
      </div>
    </dialog>
  );
}

function ProfilePanelContent({
  panel,
  runner,
  dispatch,
  close,
}: {
  panel: ProfilePanel;
  runner: RunnerProfileState;
  dispatch: ReturnType<typeof useBuyerDemo>["dispatch"];
  close: (message: string) => void;
}) {
  if (panel === "personal")
    return <PersonalForm runner={runner} dispatch={dispatch} close={close} />;
  if (panel === "kyc")
    return <KycPanel runner={runner} dispatch={dispatch} close={close} />;
  if (panel === "notifications")
    return (
      <NotificationsForm runner={runner} dispatch={dispatch} close={close} />
    );
  if (panel === "security")
    return <SecurityForm runner={runner} dispatch={dispatch} close={close} />;
  if (panel === "work")
    return <WorkForm runner={runner} dispatch={dispatch} close={close} />;
  if (panel === "gas")
    return <GasPanel runner={runner} dispatch={dispatch} close={close} />;
  if (panel === "availability")
    return (
      <AvailabilityForm runner={runner} dispatch={dispatch} close={close} />
    );
  if (panel === "serviceArea")
    return (
      <ServiceAreaForm runner={runner} dispatch={dispatch} close={close} />
    );
  if (panel === "issue") return <IssueForm close={close} />;
  return <PayoutForm runner={runner} dispatch={dispatch} close={close} />;
}

function IssueForm({ close }: { close: (message: string) => void }) {
  return (
    <form
      className="grid gap-4 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        close(
          "Your incident report has been submitted to QuickErrand operations. Support will follow up via Messages.",
        );
      }}
    >
      <p className="leading-relaxed text-text-muted">
        Safety, custody, payment, or delivery problems are handled with priority
        by campus operations.
      </p>
      <label className="text-sm">
        Issue category
        <select
          name="category"
          className={fieldClass}
          defaultValue="Safety, payment or delivery problem"
        >
          <option value="Safety, payment or delivery problem">
            Safety, payment or delivery problem
          </option>
          <option value="Safety or Harassment Incident">
            Safety or Harassment Incident
          </option>
          <option value="Payment or Payout Problem">
            Payment or Payout Problem
          </option>
          <option value="Customer or Vendor Incident">
            Customer or Vendor Incident
          </option>
          <option value="Late or Missing Delivery Handover">
            Late or Missing Delivery Handover
          </option>
          <option value="Other Concern">Other Concern</option>
        </select>
      </label>
      <Field
        label="Related job or order ID (optional)"
        name="jobId"
        required={false}
        placeholder="e.g. QE-24021"
      />
      <label className="text-sm">
        Explain what happened
        <textarea
          name="description"
          required
          placeholder="Describe the incident clearly so campus operations can intervene..."
          className={`${fieldClass} min-h-24 py-3`}
        />
      </label>
      <div className="mt-2 flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={() => close("")}>
          Cancel
        </Button>
        <Button type="submit">Submit report</Button>
      </div>
    </form>
  );
}

type PanelProps = {
  runner: RunnerProfileState;
  dispatch: ReturnType<typeof useBuyerDemo>["dispatch"];
  close: (message: string) => void;
};

function PersonalForm({ runner, dispatch, close }: PanelProps) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    dispatch({
      type: "UPDATE_RUNNER_PROFILE",
      profile: {
        firstName: String(data.get("firstName")).trim(),
        lastName: String(data.get("lastName")).trim(),
        email: String(data.get("email")).trim(),
        phone: String(data.get("phone")).trim(),
        bio: String(data.get("bio")).trim(),
        campus: String(data.get("campus")).trim(),
      },
    });
    close("Runner personal information updated in this browser.");
  }
  return (
    <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit}>
      <Field
        label="First name"
        name="firstName"
        defaultValue={runner.firstName}
      />
      <Field label="Last name" name="lastName" defaultValue={runner.lastName} />
      <Field
        label="Email"
        name="email"
        type="email"
        defaultValue={runner.email}
      />
      <Field
        label="Phone"
        name="phone"
        type="tel"
        defaultValue={runner.phone}
      />
      <label className="text-sm sm:col-span-2">
        Bio / runner note
        <textarea
          name="bio"
          maxLength={120}
          defaultValue={runner.bio}
          className={`${fieldClass} min-h-24 py-3`}
        />
      </label>
      <label className="text-sm sm:col-span-2">
        Campus service zone
        <select
          name="campus"
          defaultValue={runner.campus}
          className={fieldClass}
        >
          <option>ABU Samaru, Zaria</option>
          <option>Outside service zone (preview)</option>
        </select>
      </label>
      <Button type="submit" className="sm:col-span-2 sm:justify-self-start">
        Save changes
      </Button>
    </form>
  );
}

function KycPanel({ runner, dispatch, close }: PanelProps) {
  const kyc = runner.kyc;
  return (
    <div className="space-y-4 text-sm">
      <div className="rounded-xl bg-surface-subtle p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong>Identity and student verification</strong>
          <StatusPill tone={kyc.status === "verified" ? "success" : "warning"}>
            {kyc.status}
          </StatusPill>
        </div>
        <p className="mt-2 leading-6 text-text-muted">
          Identity documents are private and available only to authorised
          operations reviewers. This screen shows status only; it does not
          display or link document references.
        </p>
        {kyc.status === "rejected" && (
          <p className="mt-2 text-danger">{kyc.rejectionReason}</p>
        )}
      </div>
      <dl className="grid gap-3 rounded-xl border border-border p-4 sm:grid-cols-2">
        <div>
          <dt className="text-text-muted">Institution</dt>
          <dd className="mt-1">{kyc.institution}</dd>
        </div>
        <div>
          <dt className="text-text-muted">Student ID</dt>
          <dd className="mt-1">{kyc.studentId}</dd>
        </div>
        <div>
          <dt className="text-text-muted">NIN</dt>
          <dd className="mt-1">{kyc.ninMasked}</dd>
        </div>
      </dl>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          dispatch({
            type: "REQUEST_RUNNER_KYC_REVIEW",
            studentId: String(data.get("studentId")).trim(),
          });
          close("KYC reverification request set to pending in this demo.");
        }}
      >
        <Field
          label="Student ID / matric number"
          name="studentId"
          defaultValue={kyc.studentId}
        />
        <p className="mt-2 text-xs text-text-muted">
          Submitting an update changes the local demo status to pending. No
          document is uploaded or verified.
        </p>
        <Button type="submit" variant="secondary" className="mt-3">
          Submit updated details for simulated review
        </Button>
      </form>
    </div>
  );
}

function NotificationsForm({ runner, dispatch, close }: PanelProps) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        dispatch({
          type: "UPDATE_RUNNER_NOTIFICATIONS",
          notifications: {
            jobAlerts: data.has("jobAlerts"),
            sound: data.has("sound"),
            sms: data.has("sms"),
          },
        });
        close("Runner notification preferences saved.");
      }}
    >
      <div className="space-y-2">
        <CheckRow
          name="jobAlerts"
          label="Eligible job alerts"
          detail="Show alerts for standard services approved on this runner profile."
          checked={runner.notifications.jobAlerts}
        />
        <CheckRow
          name="sound"
          label="Sound"
          detail="Play a sound for new demo job alerts."
          checked={runner.notifications.sound}
        />
        <CheckRow
          name="sms"
          label="SMS preference"
          detail="Record an SMS preference only; no message is sent."
          checked={runner.notifications.sms}
        />
      </div>
      <Button type="submit" className="mt-4">
        Save preferences
      </Button>
    </form>
  );
}

function SecurityForm({ runner, dispatch, close }: PanelProps) {
  return (
    <div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          dispatch({
            type: "UPDATE_RUNNER_SECURITY",
            security: {
              twoFactor: data.has("twoFactor"),
              loginAlerts: data.has("loginAlerts"),
            },
          });
          close(
            "Security preferences saved locally. No identity provider was contacted.",
          );
        }}
      >
        <div className="space-y-2">
          <CheckRow
            name="twoFactor"
            label="Two-step sign-in preference"
            detail="Simulated preference only; authentication is not connected."
            checked={runner.security.twoFactor}
          />
          <CheckRow
            name="loginAlerts"
            label="New sign-in alerts"
            detail="Record a preference for new device or browser alerts."
            checked={runner.security.loginAlerts}
          />
        </div>
        <Button type="submit" className="mt-4">
          Save security preferences
        </Button>
      </form>
      <div className="mt-5 border-t border-border pt-4">
        <h3 className="font-medium">Active sessions</h3>
        <p className="mt-1 text-sm text-text-muted">
          This browser · active now
          <br />
          {runner.security.otherSessions} other demo sessions
        </p>
        <Button
          type="button"
          variant="secondary"
          disabled={runner.security.otherSessions === 0}
          className="mt-3"
          onClick={() => {
            dispatch({ type: "TERMINATE_RUNNER_SESSIONS" });
            close("Other demo sessions signed out.");
          }}
        >
          Sign out other sessions
        </Button>
      </div>
    </div>
  );
}

function WorkForm({ runner, dispatch, close }: PanelProps) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const services = runnerServices
          .filter(({ value }) => data.has(`service-${value}`))
          .map(({ value }) => value);
        dispatch({
          type: "UPDATE_RUNNER_WORK",
          work: {
            transport: String(
              data.get("transport"),
            ) as RunnerProfileState["work"]["transport"],
            vehiclePlate: String(data.get("vehiclePlate")).trim(),
            services,
          },
        });
        close("Transport and approved standard services updated.");
      }}
    >
      <label className="text-sm">
        Transport
        <select
          name="transport"
          defaultValue={runner.work.transport}
          className={fieldClass}
        >
          <option>Bicycle</option>
          <option>Motorcycle</option>
          <option>Car</option>
          <option>On foot</option>
        </select>
      </label>
      <div className="mt-4">
        <Field
          label="Vehicle plate (if applicable)"
          name="vehiclePlate"
          required={false}
          defaultValue={runner.work.vehiclePlate}
        />
      </div>
      <fieldset className="mt-4">
        <legend className="text-sm font-medium">
          Active standard services
        </legend>
        <p className="mt-1 text-xs text-text-muted">
          Choose from your standard runner capabilities. Gas is excluded and
          uses its own safety review.
        </p>
        <div className="mt-2 space-y-2">
          {runnerServices.map(({ value, label }) => (
            <CheckRow
              key={value}
              name={`service-${value}`}
              label={label}
              detail="Job-alert preference for this standard service"
              checked={runner.work.services.includes(value)}
            />
          ))}
        </div>
      </fieldset>
      <Button type="submit" className="mt-4">
        Save work preferences
      </Button>
    </form>
  );
}

function GasPanel({ runner, dispatch, close }: PanelProps) {
  const status = runner.work.gasStatus;
  return (
    <div className="text-sm">
      <StatusPill
        tone={
          status === "approved"
            ? "success"
            : status === "pending"
              ? "warning"
              : "neutral"
        }
      >
        {status.replace("_", " ")}
      </StatusPill>
      <p className="mt-3 leading-6 text-text-muted">
        Ordinary runner approval never grants cooking-gas work. This capability
        requires a separate current safety qualification, approved zone,
        provider and operations review.
      </p>
      <p className="mt-3 rounded-xl bg-warning-soft p-3 text-warning">
        Expressing interest does not approve gas work and will not add gas jobs
        to offers.
      </p>
      <Button
        type="button"
        disabled={status !== "not_qualified"}
        className="mt-4"
        onClick={() => {
          dispatch({ type: "REQUEST_GAS_ELIGIBILITY" });
          close("Gas eligibility interest recorded as pending review.");
        }}
      >
        {status === "not_qualified"
          ? "Express interest for review"
          : status === "pending"
            ? "Review pending"
            : "Approved in demo state"}
      </Button>
    </div>
  );
}

function CampusZonesSection({
  availableZones,
  setAvailableZones,
  selectedZones,
  setSelectedZones,
  error,
}: {
  availableZones: string[];
  setAvailableZones: Dispatch<SetStateAction<string[]>>;
  selectedZones: string[];
  setSelectedZones: Dispatch<SetStateAction<string[]>>;
  error?: string;
}) {
  const [newZoneName, setNewZoneName] = useState("");
  const [zoneError, setZoneError] = useState("");

  function handleAddZone() {
    const trimmed = newZoneName.trim();
    if (!trimmed) {
      setZoneError("Enter a zone or location name.");
      return;
    }
    const exists = availableZones.some(
      (z) => z.toLowerCase() === trimmed.toLowerCase(),
    );
    if (exists) {
      const canonical = availableZones.find(
        (z) => z.toLowerCase() === trimmed.toLowerCase(),
      )!;
      if (!selectedZones.includes(canonical)) {
        setSelectedZones((prev) => [...prev, canonical]);
      }
      setZoneError(`"${canonical}" is already in the zones list.`);
      return;
    }
    setAvailableZones((prev) => [...prev, trimmed]);
    setSelectedZones((prev) => [...prev, trimmed]);
    setNewZoneName("");
    setZoneError("");
  }

  function handleRemoveZone(zoneToRemove: string) {
    setAvailableZones((prev) => prev.filter((z) => z !== zoneToRemove));
    setSelectedZones((prev) => prev.filter((z) => z !== zoneToRemove));
  }

  function toggleZone(zone: string) {
    setSelectedZones((prev) =>
      prev.includes(zone) ? prev.filter((z) => z !== zone) : [...prev, zone],
    );
  }

  return (
    <fieldset className="mt-4">
      <div className="flex items-center justify-between gap-2">
        <legend className="text-sm font-medium">Campus coverage zones</legend>
        <span className="text-xs text-text-muted">
          {selectedZones.length} active
        </span>
      </div>
      <p className="mt-1 text-xs text-text-muted">
        Select active delivery areas or add custom campus locations and
        landmarks.
      </p>

      {error && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {error}
        </p>
      )}

      <div className="mt-3 space-y-2">
        {availableZones.map((zone) => {
          const isStandard = runnerZones.includes(zone);
          const isChecked = selectedZones.includes(zone);
          return (
            <div
              key={zone}
              className={`flex min-h-14 items-center justify-between gap-3 rounded-xl border p-3 text-sm transition-colors ${
                isChecked
                  ? "border-action/40 bg-surface-brand-soft/20"
                  : "border-border bg-surface"
              }`}
            >
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() => toggleZone(zone)}
                  className="size-5 shrink-0 rounded border-border text-action focus:ring-action"
                />
                <span className="min-w-0 flex-1">
                  <strong className="block truncate font-medium">{zone}</strong>
                  <span className="mt-0.5 block text-xs text-text-muted">
                    {isStandard
                      ? "Standard campus zone"
                      : "Custom campus location"}
                  </span>
                </span>
              </label>
              {!isStandard && (
                <button
                  type="button"
                  onClick={() => handleRemoveZone(zone)}
                  className="grid size-8 shrink-0 place-items-center rounded-lg text-text-muted hover:bg-danger-soft hover:text-danger"
                  aria-label={`Remove custom location ${zone}`}
                  title="Remove location"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-3 rounded-xl border border-dashed border-border bg-surface-subtle p-3">
        <label
          htmlFor="new-zone-input"
          className="block text-xs font-medium text-text-muted"
        >
          Add new zone or location
        </label>
        <div className="mt-2 flex gap-2">
          <input
            id="new-zone-input"
            type="text"
            value={newZoneName}
            onChange={(e) => {
              setNewZoneName(e.target.value);
              if (zoneError) setZoneError("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAddZone();
              }
            }}
            placeholder="e.g. Danfodio Hall, Faculty of Agriculture"
            className="min-h-11 flex-1 rounded-xl border border-border bg-surface px-3 text-sm outline-none focus:border-action"
          />
          <Button
            type="button"
            variant="secondary"
            onClick={handleAddZone}
            className="shrink-0"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>Add</span>
          </Button>
        </div>
        {zoneError && <p className="mt-1.5 text-xs text-danger">{zoneError}</p>}
      </div>
    </fieldset>
  );
}

function ServiceAreaForm({ runner, dispatch, close }: PanelProps) {
  const [availableZones, setAvailableZones] = useState<string[]>(() =>
    Array.from(new Set([...runnerZones, ...runner.work.serviceAreas])),
  );
  const [selectedZones, setSelectedZones] = useState<string[]>(
    runner.work.serviceAreas,
  );
  const [campus, setCampus] = useState(runner.campus);
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedZones.length) {
      setError("Select or add at least one active campus service zone.");
      return;
    }
    dispatch({
      type: "UPDATE_RUNNER_WORK",
      work: {
        serviceAreas: selectedZones,
      },
    });
    if (campus !== runner.campus) {
      dispatch({
        type: "UPDATE_RUNNER_PROFILE",
        profile: { campus },
      });
    }
    close("Service area and coverage zones updated.");
  }

  return (
    <form onSubmit={submit} className="space-y-4 text-sm">
      <div className="rounded-xl bg-surface-subtle p-3.5 text-text-muted">
        <p className="font-medium text-text">Campus service operational zone</p>
        <p className="mt-1 text-xs leading-relaxed">
          QuickErrand dispatches jobs to runners based on registered campus and
          selected delivery coverage zones.
        </p>
      </div>

      <label className="block text-sm">
        Campus
        <select
          value={campus}
          onChange={(e) => setCampus(e.target.value)}
          className={fieldClass}
        >
          <option>ABU Samaru, Zaria</option>
          <option>Outside service zone (preview)</option>
        </select>
      </label>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-danger-soft p-3 text-sm text-danger"
        >
          {error}
        </p>
      )}

      <CampusZonesSection
        availableZones={availableZones}
        setAvailableZones={setAvailableZones}
        selectedZones={selectedZones}
        setSelectedZones={setSelectedZones}
      />

      <div className="mt-5 flex justify-end gap-2 border-t border-border pt-4">
        <Button type="button" variant="secondary" onClick={() => close("")}>
          Cancel
        </Button>
        <Button type="submit">Save service area</Button>
      </div>
    </form>
  );
}

function AvailabilityForm({ runner, dispatch, close }: PanelProps) {
  const [error, setError] = useState("");
  const [availableZones, setAvailableZones] = useState<string[]>(() =>
    Array.from(new Set([...runnerZones, ...runner.work.serviceAreas])),
  );
  const [selectedZones, setSelectedZones] = useState<string[]>(
    runner.work.serviceAreas,
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const start = String(data.get("start"));
    const end = String(data.get("end"));
    const availabilityDays = runnerDays.filter((day) => data.has(`day-${day}`));

    if (start >= end) {
      setError("Shift end must be later than shift start.");
      return;
    }
    if (!availabilityDays.length || !selectedZones.length) {
      setError("Select at least one available day and one campus zone.");
      return;
    }
    dispatch({
      type: "UPDATE_RUNNER_WORK",
      work: {
        availabilityStart: start,
        availabilityEnd: end,
        availabilityDays,
        serviceAreas: selectedZones,
      },
    });
    close("Availability hours and service areas saved.");
  }

  return (
    <form
      onSubmit={submit}
      aria-describedby={error ? "availability-error" : undefined}
    >
      {error && (
        <p
          id="availability-error"
          role="alert"
          className="mb-4 rounded-xl bg-danger-soft p-3 text-sm text-danger"
        >
          {error}
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Shift start"
          name="start"
          type="time"
          defaultValue={runner.work.availabilityStart}
        />
        <Field
          label="Shift end"
          name="end"
          type="time"
          defaultValue={runner.work.availabilityEnd}
        />
      </div>
      <fieldset className="mt-4">
        <legend className="text-sm font-medium">Available days</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {runnerDays.map((day) => (
            <label
              key={day}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-3 text-sm"
            >
              <input
                type="checkbox"
                name={`day-${day}`}
                defaultChecked={runner.work.availabilityDays.includes(day)}
              />
              {day}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-4">
        <CampusZonesSection
          availableZones={availableZones}
          setAvailableZones={setAvailableZones}
          selectedZones={selectedZones}
          setSelectedZones={setSelectedZones}
        />
      </div>
      <Button type="submit" className="mt-5">
        Save availability
      </Button>
    </form>
  );
}

function PayoutForm({ runner, dispatch, close }: PanelProps) {
  if (runner.payout.status === "pending") {
    return (
      <div className="text-sm">
        <p className="rounded-xl bg-warning-soft p-3 leading-6 text-warning">
          The edited payout destination is pending simulated account-name
          verification. No provider or bank has been contacted.
        </p>
        <p className="mt-3 text-text-muted">
          {runner.payout.bank} · •••• {runner.payout.last4} ·{" "}
          {runner.payout.accountName}
        </p>
        <Button
          type="button"
          className="mt-4"
          onClick={() => {
            dispatch({ type: "VERIFY_RUNNER_PAYOUT" });
            close("Simulated payout destination verification completed.");
          }}
        >
          Complete simulated verification
        </Button>
      </div>
    );
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const accountNumber = String(data.get("accountNumber"));
        if (!/^\d{10}$/.test(accountNumber)) return;
        dispatch({
          type: "UPDATE_RUNNER_PAYOUT",
          payout: {
            bank: String(data.get("bank")),
            accountName: String(data.get("accountName")).trim(),
            last4: accountNumber.slice(-4),
            schedule: String(data.get("schedule")) as "daily" | "weekly",
          },
        });
        close("Payout destination saved as pending simulated verification.");
      }}
    >
      <p className="mb-4 rounded-xl bg-surface-subtle p-3 text-sm text-text-muted">
        Current destination: {runner.payout.bank} · •••• {runner.payout.last4} ·{" "}
        {runner.payout.status}. Only the final four new digits are retained
        locally.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm">
          Bank
          <select
            name="bank"
            defaultValue={runner.payout.bank}
            className={fieldClass}
          >
            <option>Kuda Bank</option>
            <option>Access Bank</option>
            <option>GTBank</option>
            <option>UBA</option>
          </select>
        </label>
        <Field
          label="Account holder name"
          name="accountName"
          defaultValue={runner.payout.accountName}
        />
        <Field
          label="New 10-digit demo account number"
          name="accountNumber"
          inputMode="numeric"
          pattern="[0-9]{10}"
          maxLength={10}
          placeholder={`Current ending ${runner.payout.last4}`}
        />
        <label className="text-sm">
          Automatic payout schedule
          <select
            name="schedule"
            defaultValue={runner.payout.schedule}
            className={fieldClass}
          >
            <option value="daily">Daily</option>
            <option value="weekly">Weekly (Mondays)</option>
          </select>
        </label>
      </div>
      <p className="mt-3 text-xs leading-5 text-text-muted">
        Use fictional digits only. Saving does not verify an account or move
        money.
      </p>
      <Button type="submit" className="mt-4">
        Save payout destination
      </Button>
    </form>
  );
}

function Field({
  label,
  name,
  type = "text",
  required = true,
  ...props
}: { label: string; name: string; type?: string; required?: boolean } & Omit<
  ComponentProps<"input">,
  "name" | "type" | "required"
>) {
  return (
    <label className="text-sm">
      {label}
      <input
        name={name}
        type={type}
        required={required}
        className={fieldClass}
        {...props}
      />
    </label>
  );
}

function CheckRow({
  name,
  label,
  detail,
  checked,
}: {
  name: string;
  label: string;
  detail: string;
  checked: boolean;
}) {
  return (
    <label className="flex min-h-14 items-center justify-between gap-4 rounded-xl border border-border p-3 text-sm">
      <span>
        <strong className="block font-medium">{label}</strong>
        <span className="mt-1 block text-xs text-text-muted">{detail}</span>
      </span>
      <input
        type="checkbox"
        name={name}
        defaultChecked={checked}
        className="size-5 shrink-0"
      />
    </label>
  );
}
