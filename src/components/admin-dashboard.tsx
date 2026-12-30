import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  Bell,
  CalendarPlus,
  CalendarDays,
  CarFront,
  ChevronRight,
  Check,
  Clock3,
  CreditCard,
  Download,
  Globe2,
  Home,
  LifeBuoy,
  LayoutDashboard,
  LogOut,
  MessageSquareText,
  Package,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Upload,
  UserRound,
  UserPlus,
  Waves,
  X,
  ChevronLeft,
} from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import logo from "@/assets/logo.png";
import kayakHero from "@/assets/kayaking.jpg";
import {
  mapAdminDashboardData,
  type AdminBooking,
  type AdminDashboardData,
  type AdminInventoryItem,
} from "@/lib/admin-dashboard-data";
import { fallbackGearImages } from "@/lib/site-content";
import { GEAR_IMAGE_BUCKET } from "@/hooks/use-public-gear";
import { getSupabaseBrowserClient } from "@/lib/supabase-client";
import {
  mapPaymentMethodSettings,
  type PaymentMethodKey,
  type PaymentMethodSetting,
} from "@/lib/payment-methods";
import {
  createAdminAccount,
  deleteAdminAccount,
  deleteClientAccount,
  inviteAdditionalAdmin,
  listManagedAccounts,
  updateAdminAccountPassword,
  updateClientAccountPassword,
} from "@/lib/admin-setup";
import { sendBookingEmail } from "@/lib/booking-email";

type AdminView =
  | "overview"
  | "bookings"
  | "inventory"
  | "schedule"
  | "payments"
  | "payment_methods"
  | "admin_accounts"
  | "users";
type AccessState =
  | "checking"
  | "not_configured"
  | "sign_in"
  | "checking_admin"
  | "loading_data"
  | "ready"
  | "not_admin"
  | "database_setup_required"
  | "error";
type FulfillmentDraft = {
  dropoff?: Partial<AdminBooking["dropoff"]>;
  pickup?: Partial<AdminBooking["pickup"]>;
};
type InventoryImageDraft = { file: File; previewUrl: string };
type PaymentMethodDraft = Partial<Omit<PaymentMethodSetting, "method">>;
const ADMIN_PAGE_SIZE = 6;
const ADMIN_RESET_REDIRECT = "https://royaladventurescayman.com/admin";

function calendarDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

function monthGrid(month: Date) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const gridStart = new Date(first);
  gridStart.setDate(first.getDate() - first.getDay());
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(gridStart);
    date.setDate(gridStart.getDate() + index);
    return date;
  });
}

type ScheduleEvent = {
  booking: AdminBooking;
  side: "dropoff" | "pickup";
  scheduledAt: string;
};

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

function playAdminNotificationSound() {
  const AudioContextClass =
    window.AudioContext ??
    (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return;
  const context = new AudioContextClass();
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(880, context.currentTime);
  gain.gain.setValueAtTime(0.0001, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.08, context.currentTime + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.22);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.23);
  oscillator.addEventListener("ended", () => void context.close());
}

function showAdminBrowserNotification(title: string, body: string) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const notification = new Notification(title, {
    body,
    icon: "/logo.png",
    tag: "royal-adventures-admin",
  });
  notification.onclick = () => {
    window.focus();
    notification.close();
  };
}

function AdminPagination({
  page,
  itemCount,
  onPageChange,
}: {
  page: number;
  itemCount: number;
  onPageChange: (page: number) => void;
}) {
  const pageCount = Math.max(1, Math.ceil(itemCount / ADMIN_PAGE_SIZE));
  const firstItem = itemCount === 0 ? 0 : (page - 1) * ADMIN_PAGE_SIZE + 1;
  const lastItem = Math.min(page * ADMIN_PAGE_SIZE, itemCount);
  return (
    <nav className="admin-pagination" aria-label="Table pagination">
      <span>
        {firstItem}–{lastItem} of {itemCount}
      </span>
      <div>
        <button type="button" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
          Previous
        </button>
        <span>
          Page {page} of {pageCount}
        </span>
        <button type="button" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>
          Next
        </button>
      </div>
    </nav>
  );
}

const navigation: { id: AdminView; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "bookings", label: "Bookings", icon: CalendarDays },
  { id: "inventory", label: "Gear Inventory", icon: Package },
  { id: "schedule", label: "Pickups & Drop-offs", icon: CarFront },
  { id: "payments", label: "Payments", icon: CreditCard },
  { id: "payment_methods", label: "Payment Methods", icon: CreditCard },
  { id: "admin_accounts", label: "Admin Accounts", icon: UserPlus },
  { id: "users", label: "Users", icon: UserRound },
];

function isReserved(status: string) {
  return status === "confirmed" || status === "in_progress";
}

function shortDate(date: string) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(
    new Date(`${date}T12:00:00`),
  );
}

function bookingDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  const parts = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Cayman",
  }).formatToParts(date);
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("month")} ${part("day")}, ${part("year")} · ${part("hour")}:${part("minute")} ${part("dayPeriod")}`;
}

function dateDays(offset: number) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

function currentCaymanDate() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Cayman",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function localDateTimeInput(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const localTime = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localTime.toISOString().slice(0, 16);
}

function bookingQuote(booking: AdminBooking) {
  if (booking.items.length === 0) return null;
  let total = 0;
  for (const item of booking.items) {
    if (item.dailyRateUsd === null) return null;
    const days = Math.max(
      1,
      Math.round(
        (new Date(`${item.pickupDate}T12:00:00`).getTime() -
          new Date(`${item.dropoffDate}T12:00:00`).getTime()) /
          86_400_000,
      ) + 1,
    );
    total += item.dailyRateUsd * item.quantity * days;
  }
  return total;
}

function errorText(error: unknown) {
  if (error instanceof Error) return error.message.replace(/\bSupabase\b/gi, "booking system");
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message.replace(/\bSupabase\b/gi, "booking system");
  }
  return "An unexpected error occurred.";
}

function isDatabaseSetupError(error: unknown) {
  if (typeof error !== "object" || error === null || !("code" in error)) return false;
  return ["PGRST200", "PGRST202", "PGRST205"].includes(String(error.code));
}

export function AdminDashboard() {
  const supabase = useMemo(() => getSupabaseBrowserClient(), []);
  const [data, setData] = useState<AdminDashboardData>({ inventory: [], bookings: [] });
  const dataRef = useRef(data);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | "unsupported"
  >("unsupported");
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodSetting[]>([]);
  const [session, setSession] = useState<Session | null>(null);
  const [accessState, setAccessState] = useState<AccessState>("checking");
  const [accessError, setAccessError] = useState("");
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [resetEmailSent, setResetEmailSent] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [inventoryDrafts, setInventoryDrafts] = useState<
    Record<string, Partial<AdminInventoryItem>>
  >({});
  const [inventoryImageDrafts, setInventoryImageDrafts] = useState<
    Record<string, InventoryImageDraft>
  >({});
  const inventoryImageDraftsRef = useRef<Record<string, InventoryImageDraft>>({});
  const [fulfillmentDrafts, setFulfillmentDrafts] = useState<Record<string, FulfillmentDraft>>({});
  const [view, setView] = useState<AdminView>("overview");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [bookingStatus, setBookingStatus] = useState("all");
  const [inventoryQuery, setInventoryQuery] = useState("");
  const [inventoryStatus, setInventoryStatus] = useState("all");
  const [scheduleQuery, setScheduleQuery] = useState("");
  const [scheduleStatus, setScheduleStatus] = useState("all");
  const [paymentQuery, setPaymentQuery] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("all");
  const [bookingPage, setBookingPage] = useState(1);
  const [inventoryPage, setInventoryPage] = useState(1);
  const [schedulePage, setSchedulePage] = useState(1);
  const [scheduleMonth, setScheduleMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );
  const [paymentPage, setPaymentPage] = useState(1);
  const [notice, setNotice] = useState("");
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [showNewBooking, setShowNewBooking] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [adminInviteEmail, setAdminInviteEmail] = useState("");
  const [adminCreateEmail, setAdminCreateEmail] = useState("");
  const [adminCreatePassword, setAdminCreatePassword] = useState("");
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [passwordTargetId, setPasswordTargetId] = useState<string | null>(null);
  const [passwordUpdateValue, setPasswordUpdateValue] = useState("");
  const [passwordConfirmValue, setPasswordConfirmValue] = useState("");
  const [managedAccounts, setManagedAccounts] = useState<
    Array<{
      id: string;
      email: string;
      createdAt: string;
      lastSignInAt: string | null;
      isAdmin: boolean;
    }>
  >([]);
  const [paymentMethodDrafts, setPaymentMethodDrafts] = useState<
    Partial<Record<PaymentMethodKey, PaymentMethodDraft>>
  >({});
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  useEffect(() => {
    if ((view === "admin_accounts" || view === "users") && session?.access_token) {
      void loadManagedAccounts().catch((error: unknown) => {
        setNotice(`Could not load accounts: ${errorText(error)}`);
      });
    }
  }, [session, view]);

  useEffect(() => {
    const handleInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const handleAppInstalled = () => setInstallPrompt(null);

    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    if ("serviceWorker" in navigator && import.meta.env.PROD) {
      void navigator.serviceWorker.register("/sw.js").catch((error: unknown) => {
        console.error("Could not register the admin service worker:", error);
      });
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  async function installAdminPwa() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") setNotice("Royal Admin installation started.");
    setInstallPrompt(null);
  }

  useEffect(() => {
    if (!("Notification" in window)) {
      setNotificationPermission("unsupported");
    } else {
      setNotificationPermission(Notification.permission);
    }
  }, []);

  async function enableAdminNotifications() {
    if (!("Notification" in window)) {
      setNotice("Browser notifications are not supported here.");
      return;
    }
    const permission = await Notification.requestPermission();
    setNotificationPermission(permission);
    if (permission === "granted") {
      playAdminNotificationSound();
      setNotice("Admin notifications are enabled.");
    } else {
      setNotice("Browser notification permission was not granted.");
    }
  }

  useEffect(
    () => () => {
      Object.values(inventoryImageDraftsRef.current).forEach((draft) =>
        URL.revokeObjectURL(draft.previewUrl),
      );
    },
    [],
  );

  const loadData = useCallback(async () => {
    if (!supabase) throw new Error("Supabase is not configured.");
    const [inventoryResult, bookingsResult, paymentMethodsResult] = await Promise.all([
      supabase.from("gear_inventory").select("*").order("name"),
      supabase.from("bookings").select("*, booking_items(*)").order("created_at", {
        ascending: false,
      }),
      supabase
        .from("payment_method_settings")
        .select(
          "method, display_name, description, enabled, sort_order, bank_name, account_name, account_number, branch_name, swift_code, bank_instructions",
        )
        .order("sort_order"),
    ]);
    if (inventoryResult.error) throw inventoryResult.error;
    if (bookingsResult.error) throw bookingsResult.error;
    if (paymentMethodsResult.error) throw paymentMethodsResult.error;
    return {
      dashboard: mapAdminDashboardData(inventoryResult.data, bookingsResult.data),
      paymentMethods: mapPaymentMethodSettings(paymentMethodsResult.data),
    };
  }, [supabase]);

  useEffect(() => {
    if (!supabase) {
      setAccessState("not_configured");
      return;
    }

    let active = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setAccessError("");
      if (event === "PASSWORD_RECOVERY") setRecoveryMode(true);
      setAccessState(nextSession ? "checking_admin" : "sign_in");
      if (!nextSession) {
        setData({ inventory: [], bookings: [] });
        setPaymentMethods([]);
        setPaymentMethodDrafts({});
        setAdminInviteEmail("");
      }
    });

    void supabase.auth
      .getSession()
      .then(({ data: sessionData, error }) => {
        if (!active) return;
        if (error) {
          setAccessError(error.message);
          setAccessState("error");
          return;
        }
        setSession(sessionData.session);
        setAccessState(sessionData.session ? "checking_admin" : "sign_in");
      })
      .catch((error: unknown) => {
        if (!active) return;
        setAccessError(errorText(error));
        setAccessState("error");
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  useEffect(() => {
    if (!supabase || !session) return;
    const client = supabase;
    let active = true;

    async function verifyAndLoad() {
      setAccessState("checking_admin");
      const { data: isAdmin, error } = await client.rpc("is_admin");
      if (!active) return;
      if (error) {
        setAccessError(error.message);
        setAccessState(isDatabaseSetupError(error) ? "database_setup_required" : "error");
        return;
      }
      if (!isAdmin) {
        setAccessState("not_admin");
        return;
      }

      setAccessState("loading_data");
      try {
        const nextData = await loadData();
        if (!active) return;
        setData(nextData.dashboard);
        setPaymentMethods(nextData.paymentMethods);
        setAccessState("ready");
      } catch (loadError) {
        if (!active) return;
        setAccessError(errorText(loadError));
        setAccessState(isDatabaseSetupError(loadError) ? "database_setup_required" : "error");
      }
    }

    void verifyAndLoad().catch((error: unknown) => {
      if (!active) return;
      setAccessError(errorText(error));
      setAccessState(isDatabaseSetupError(error) ? "database_setup_required" : "error");
    });

    return () => {
      active = false;
    };
  }, [loadData, session, supabase]);

  useEffect(() => {
    if (!supabase || accessState !== "ready") return;
    const client = supabase;
    if (typeof client.channel !== "function") return;
    const channel = client
      .channel("admin-booking-events")
      .on("postgres_changes", { event: "*", schema: "public", table: "bookings" }, (payload) => {
        const current = payload.new as {
          id?: string;
          reference?: string;
          status?: string;
          payment_status?: string;
        } | null;
        if (!current) return;
        const previous = dataRef.current.bookings.find(
          (booking) => booking.databaseId === current.id,
        );
        const reference = current.reference ?? previous?.id ?? "A booking";
        let title = "";
        let body = "";

        if (payload.eventType === "INSERT") {
          title = "New booking request";
          body = `${reference} was submitted and needs review.`;
        } else if (
          previous &&
          previous.status !== current.status &&
          current.status === "confirmed"
        ) {
          title = "Booking confirmed";
          body = `${reference} was approved and reserved.`;
        } else if (
          previous &&
          previous.payment.status !== current.payment_status &&
          current.payment_status === "paid"
        ) {
          title = "Payment received";
          body = `Payment was received for ${reference}.`;
        } else if (
          previous &&
          previous.status !== current.status &&
          current.status === "cancelled"
        ) {
          title = "Booking cancelled";
          body = `${reference} was cancelled.`;
        }

        if (!title) return;
        playAdminNotificationSound();
        showAdminBrowserNotification(title, body);
        setNotice(`${title}: ${body}`);
        void loadData()
          .then((nextData) => {
            setData(nextData.dashboard);
            setPaymentMethods(nextData.paymentMethods);
          })
          .catch((error: unknown) => {
            console.error("Could not refresh realtime booking data:", errorText(error));
          });
      })
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("Admin booking realtime subscription failed:", status);
          setNotice("Live booking updates are unavailable. Dashboard checks will continue automatically.");
        }
      });

    const fallbackInterval = window.setInterval(() => {
      void loadData()
        .then((nextData) => {
          const previousReferences = new Set(
            dataRef.current.bookings.map((booking) => booking.id),
          );
          const newBookings = nextData.dashboard.bookings.filter(
            (booking) => !previousReferences.has(booking.id),
          );
          setData(nextData.dashboard);
          setPaymentMethods(nextData.paymentMethods);
          if (newBookings.length > 0) {
            const newBooking = newBookings[0];
            const body = `${newBooking.id} was submitted and needs review.`;
            playAdminNotificationSound();
            showAdminBrowserNotification("New booking request", body);
            setNotice(`New booking request: ${body}`);
          }
        })
        .catch((error: unknown) => {
          console.error("Could not refresh admin booking fallback data:", errorText(error));
        });
    }, 10_000);

    return () => {
      window.clearInterval(fallbackInterval);
      void client.removeChannel(channel);
    };
  }, [accessState, loadData, supabase]);

  const pendingCount = data.bookings.filter(
    (booking) => booking.status === "pending_review",
  ).length;
  const formattedPayments = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(
    data.bookings.reduce(
      (total, booking) =>
        booking.payment.status === "paid" ? total + (booking.payment.amount ?? 0) : total,
      0,
    ),
  );
  const selectedBooking = data.bookings.find((booking) => booking.id === selectedBookingId) ?? null;
  const filteredBookings = useMemo(() => {
    const term = query.trim().toLowerCase();
    return data.bookings.filter(
      (booking) =>
        (term === "" ||
          [booking.id, booking.customer.name, booking.customer.email].some((value) =>
            value.toLowerCase().includes(term),
          )) &&
        (bookingStatus === "all" || booking.status === bookingStatus),
    );
  }, [bookingStatus, data.bookings, query]);
  const filteredInventory = useMemo(() => {
    const term = inventoryQuery.trim().toLowerCase();
    return data.inventory.filter(
      (item) =>
        (term === "" ||
          [item.name, item.description, item.unitLabel].some((value) =>
            value.toLowerCase().includes(term),
          )) &&
        (inventoryStatus === "all" ||
          (inventoryStatus === "listed" ? item.bookable : !item.bookable)),
    );
  }, [data.inventory, inventoryQuery, inventoryStatus]);
  const filteredPayments = useMemo(() => {
    const term = paymentQuery.trim().toLowerCase();
    return data.bookings.filter(
      (booking) =>
        (term === "" ||
          [booking.id, booking.customer.name, booking.customer.email].some((value) =>
            value.toLowerCase().includes(term),
          )) &&
        (paymentStatus === "all" || booking.payment.status === paymentStatus),
    );
  }, [data.bookings, paymentQuery, paymentStatus]);
  const filteredSchedule = useMemo(() => {
    const term = scheduleQuery.trim().toLowerCase();
    return data.bookings.filter(
      (booking) =>
        (term === "" ||
          [booking.id, booking.customer.name, booking.customer.email].some((value) =>
            value.toLowerCase().includes(term),
          )) &&
        (scheduleStatus === "all" || booking.status === scheduleStatus),
    );
  }, [data.bookings, scheduleQuery, scheduleStatus]);

  const scheduleEvents = useMemo<ScheduleEvent[]>(
    () =>
      filteredSchedule
        .flatMap((booking) =>
          (["dropoff", "pickup"] as const).map((side) => ({
            booking,
            side,
            scheduledAt: booking[side].scheduledAt,
          })),
        )
        .sort((left, right) => {
          const leftTime = Date.parse(left.scheduledAt);
          const rightTime = Date.parse(right.scheduledAt);
          return leftTime - rightTime;
        }),
    [filteredSchedule],
  );

  const scheduleGrid = useMemo(() => monthGrid(scheduleMonth), [scheduleMonth]);
  const scheduleEventsByDate = useMemo(() => {
    const events = new Map<string, ScheduleEvent[]>();
    scheduleEvents.forEach((event) => {
      const key = calendarDateKey(new Date(event.scheduledAt));
      events.set(key, [...(events.get(key) ?? []), event]);
    });
    return events;
  }, [scheduleEvents]);
  const upcomingScheduleEvents = useMemo(() => {
    const now = Date.now();
    return scheduleEvents
      .filter((event) => Date.parse(event.scheduledAt) >= now)
      .sort((left, right) => Date.parse(left.scheduledAt) - Date.parse(right.scheduledAt))
      .slice(0, 4);
  }, [scheduleEvents]);
  const bookingPageCount = Math.max(1, Math.ceil(filteredBookings.length / ADMIN_PAGE_SIZE));
  const inventoryPageCount = Math.max(1, Math.ceil(filteredInventory.length / ADMIN_PAGE_SIZE));
  const paymentPageCount = Math.max(1, Math.ceil(filteredPayments.length / ADMIN_PAGE_SIZE));
  const schedulePageCount = Math.max(1, Math.ceil(filteredSchedule.length / ADMIN_PAGE_SIZE));
  const currentBookingPage = Math.min(bookingPage, bookingPageCount);
  const currentInventoryPage = Math.min(inventoryPage, inventoryPageCount);
  const currentPaymentPage = Math.min(paymentPage, paymentPageCount);
  const currentSchedulePage = Math.min(schedulePage, schedulePageCount);
  const pagedBookings = filteredBookings.slice(
    (currentBookingPage - 1) * ADMIN_PAGE_SIZE,
    currentBookingPage * ADMIN_PAGE_SIZE,
  );
  const pagedInventory = filteredInventory.slice(
    (currentInventoryPage - 1) * ADMIN_PAGE_SIZE,
    currentInventoryPage * ADMIN_PAGE_SIZE,
  );
  const pagedPayments = filteredPayments.slice(
    (currentPaymentPage - 1) * ADMIN_PAGE_SIZE,
    currentPaymentPage * ADMIN_PAGE_SIZE,
  );
  const pagedSchedule = filteredSchedule.slice(
    (currentSchedulePage - 1) * ADMIN_PAGE_SIZE,
    currentSchedulePage * ADMIN_PAGE_SIZE,
  );

  async function runMutation(action: () => Promise<void>, successMessage: string) {
    if (!supabase) {
      setNotice("Admin tools are unavailable right now. Please contact site support.");
      return false;
    }
    setSaving(true);
    try {
      await action();
      const currentData = await loadData();
      setData(currentData.dashboard);
      setPaymentMethods(currentData.paymentMethods);
      setNotice(successMessage);
      return true;
    } catch (error) {
      const message = errorText(error);
      console.error("Admin booking action failed:", {
        message,
        error,
      });
      try {
        const currentData = await loadData();
        setData(currentData.dashboard);
        setPaymentMethods(currentData.paymentMethods);
        setNotice(message);
      } catch (refreshError) {
        setNotice(`${message} Could not reload current records: ${errorText(refreshError)}`);
      }
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function sendAdminBookingEmail(
    bookingReference: string,
    event: "booking_request" | "booking_confirmed" | "payment_received" | "booking_cancelled",
  ) {
    if (!supabase) return false;
    let lastError: unknown = null;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        const sent = await sendBookingEmail({
          data: { bookingReference, event },
        });
        if (sent) return true;
      } catch (error) {
        lastError = error;
        console.error("Could not send booking notification:", {
          bookingReference,
          event,
          attempt,
          reason: errorText(error),
        });
      }
      if (attempt === 1) await new Promise((resolve) => window.setTimeout(resolve, 750));
    }
    console.error("Booking notification failed after retries:", {
      bookingReference,
      event,
      reason: lastError ? errorText(lastError) : "Email provider did not accept the message.",
    });
    return false;
  }

  function stageInventoryUpdate(id: string, updates: Partial<AdminInventoryItem>) {
    setInventoryDrafts((current) => ({
      ...current,
      [id]: { ...current[id], ...updates },
    }));
  }

  function stagePaymentMethodUpdate(method: PaymentMethodKey, updates: PaymentMethodDraft) {
    setPaymentMethodDrafts((current) => ({
      ...current,
      [method]: { ...current[method], ...updates },
    }));
  }

  async function savePaymentMethod(method: PaymentMethodKey) {
    if (!supabase) return;
    const setting = paymentMethods.find((item) => item.method === method);
    const draft = paymentMethodDrafts[method];
    if (!setting || !draft) return;

    const saved = await runMutation(async () => {
      const { error } = await supabase
        .from("payment_method_settings")
        .update({
          display_name: draft.displayName ?? setting.displayName,
          description: draft.description ?? setting.description,
          enabled: draft.enabled ?? setting.enabled,
          sort_order: draft.sortOrder ?? setting.sortOrder,
          bank_name: draft.bankName ?? setting.bankName,
          account_name: draft.accountName ?? setting.accountName,
          account_number: draft.accountNumber ?? setting.accountNumber,
          branch_name: draft.branchName ?? setting.branchName,
          swift_code: draft.swiftCode ?? setting.swiftCode,
          bank_instructions: draft.bankInstructions ?? setting.bankInstructions,
        })
        .eq("method", method);
      if (error) throw error;
    }, `${setting.displayName} checkout settings saved.`);

    if (saved) {
      setPaymentMethodDrafts((current) => {
        const next = { ...current };
        delete next[method];
        return next;
      });
    }
  }

  function stageInventoryImage(id: string, file: File | undefined) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setNotice("Choose a JPG, PNG, or WebP image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setNotice("Gear images must be 5 MB or smaller.");
      return;
    }

    const previous = inventoryImageDraftsRef.current[id];
    if (previous) URL.revokeObjectURL(previous.previewUrl);
    const nextDraft = { file, previewUrl: URL.createObjectURL(file) };
    const nextDrafts = { ...inventoryImageDraftsRef.current, [id]: nextDraft };
    inventoryImageDraftsRef.current = nextDrafts;
    setInventoryImageDrafts(nextDrafts);
    setNotice("");
  }

  function clearInventoryImageDraft(id: string) {
    const draft = inventoryImageDraftsRef.current[id];
    if (!draft) return;
    URL.revokeObjectURL(draft.previewUrl);
    const nextDrafts = { ...inventoryImageDraftsRef.current };
    delete nextDrafts[id];
    inventoryImageDraftsRef.current = nextDrafts;
    setInventoryImageDrafts(nextDrafts);
  }

  async function saveInventoryItem(id: string) {
    if (!supabase) return;
    const updates = inventoryDrafts[id];
    const imageDraft = inventoryImageDrafts[id];
    if (!updates && !imageDraft) return;
    const item = data.inventory.find((entry) => entry.id === id);
    if (!item) return;
    if (updates?.name !== undefined && !updates.name.trim()) {
      setNotice("Gear names cannot be empty.");
      return;
    }
    const changes: Record<string, string | number | boolean | null> = {};
    if (updates?.name !== undefined) changes["name"] = updates.name.trim();
    if (updates?.description !== undefined) changes["description"] = updates.description.trim();
    if (updates?.unitLabel !== undefined) changes["unit_label"] = updates.unitLabel.trim();
    if (updates?.onHandQuantity !== undefined) changes["on_hand_quantity"] = updates.onHandQuantity;
    if (updates?.unavailableQuantity !== undefined) {
      changes["unavailable_quantity"] = updates.unavailableQuantity;
    }
    if (updates?.lowStockThreshold !== undefined) {
      changes["low_stock_threshold"] = updates.lowStockThreshold;
    }
    if (updates?.dailyRateUsd !== undefined) changes["daily_rate_usd"] = updates.dailyRateUsd;
    if (updates?.bookable !== undefined) changes["bookable"] = updates.bookable;
    let uploadedImagePath: string | null = null;
    const previousImagePath = item.imagePath;

    const saved = await runMutation(async () => {
      if (imageDraft) {
        const extension =
          imageDraft.file.type === "image/jpeg"
            ? "jpg"
            : imageDraft.file.type === "image/png"
              ? "png"
              : "webp";
        uploadedImagePath = `${id}/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage
          .from(GEAR_IMAGE_BUCKET)
          .upload(uploadedImagePath, imageDraft.file, {
            contentType: imageDraft.file.type,
            cacheControl: "3600",
            upsert: false,
          });
        if (uploadError) throw uploadError;
        changes["image_path"] = uploadedImagePath;
      }

      const { error } = await supabase.from("gear_inventory").update(changes).eq("id", id);
      if (error) {
        if (uploadedImagePath) {
          const { error: cleanupError } = await supabase.storage
            .from(GEAR_IMAGE_BUCKET)
            .remove([uploadedImagePath]);
          if (cleanupError) {
            throw new Error(
              `${errorText(error)} The uploaded image could not be removed: ${errorText(cleanupError)}`,
            );
          }
        }
        throw error;
      }
    }, "Gear item saved.");
    if (saved) {
      setInventoryDrafts((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      clearInventoryImageDraft(id);
      if (previousImagePath && uploadedImagePath) {
        const { error } = await supabase.storage
          .from(GEAR_IMAGE_BUCKET)
          .remove([previousImagePath]);
        if (error)
          setNotice(
            `Gear was saved, but its previous image could not be removed: ${errorText(error)}`,
          );
      }
    }
  }

  function confirmBooking(booking: AdminBooking) {
    if (!supabase) return;
    let emailSent = true;
    void runMutation(async () => {
      const { error } = await supabase.rpc("admin_confirm_booking", {
        p_booking_id: booking.databaseId,
      });
      if (error) throw error;
      emailSent = await sendAdminBookingEmail(booking.id, "booking_confirmed");
    }, `${booking.id} approved and reserved.`).then((saved) => {
      if (saved && !emailSent) {
        setNotice(
          `${booking.id} approved and reserved, but its email notification could not be sent.`,
        );
      }
    });
  }

  async function handleCreateBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) {
      setNotice("Admin tools are unavailable right now. Please contact site support.");
      return;
    }
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const email = String(form.get("email") ?? "").trim();
    const gearId = String(form.get("gearId") ?? "");
    const startDate = String(form.get("startDate") ?? "");
    const endDate = String(form.get("endDate") ?? "");
    const location = String(form.get("location") ?? "").trim();
    const quantity = Number(form.get("quantity"));
    if (
      !name ||
      !email ||
      !startDate ||
      !endDate ||
      !location ||
      endDate < startDate ||
      !Number.isInteger(quantity) ||
      quantity < 1
    ) {
      setNotice("Enter valid customer, gear, quantity, and rental dates.");
      return;
    }
    const gear = data.inventory.find((item) => item.id === gearId);
    if (!gear?.bookable) {
      setNotice("Choose bookable gear from the inventory list.");
      return;
    }
    const defaultPaymentMethod = paymentMethods.find(
      (method) => method.enabled && method.method !== "paypal",
    );
    if (!defaultPaymentMethod) {
      setNotice("Enable a handoff or bank-transfer option before creating a staff booking.");
      return;
    }

    setSaving(true);
    try {
      const { data: createdRows, error } = await supabase.rpc("create_booking_request", {
        p_request: {
          name,
          email,
          phone: "",
          dropoffMethod: "delivery",
          pickupMethod: "staff_pickup",
          paymentMethod: defaultPaymentMethod.method,
          location,
          notes: "",
          items: [{ title: gear.name, quantity, dropoffDate: startDate, pickupDate: endDate }],
        },
      });
      if (error) throw error;
      const created = Array.isArray(createdRows) ? createdRows[0] : undefined;
      const bookingReference =
        typeof created === "object" && created !== null && "booking_reference" in created
          ? String(created.booking_reference)
          : null;
      const emailSent = bookingReference
        ? await sendAdminBookingEmail(bookingReference, "booking_request")
        : false;
      setShowNewBooking(false);
      setView("bookings");
      setSelectedBookingId(bookingReference);
      setNotice(
        emailSent
          ? "Booking request created. It is awaiting approval."
          : "Booking request created and is awaiting approval, but its email notifications could not be sent.",
      );
      try {
        const currentData = await loadData();
        setData(currentData.dashboard);
        setPaymentMethods(currentData.paymentMethods);
      } catch (refreshError) {
        setNotice(
          `Booking request was saved, but current records could not be reloaded: ${errorText(refreshError)}`,
        );
      }
    } catch (error) {
      setNotice(errorText(error));
    } finally {
      setSaving(false);
    }
  }

  function updateFulfillment(
    booking: AdminBooking,
    side: "dropoff" | "pickup",
    updates: Partial<AdminBooking["dropoff"]>,
  ) {
    setFulfillmentDrafts((current) => ({
      ...current,
      [booking.id]: {
        ...current[booking.id],
        [side]: { ...current[booking.id]?.[side], ...updates },
      },
    }));
  }

  async function saveFulfillment(booking: AdminBooking) {
    if (!supabase) return;
    const draft = fulfillmentDrafts[booking.id];
    if (!draft) return;
    const columns: Record<string, string> = {};
    for (const side of ["dropoff", "pickup"] as const) {
      const updates = draft[side];
      if (!updates) continue;
      if (updates.scheduledAt !== undefined) columns[`${side}_scheduled_at`] = updates.scheduledAt;
      if (updates.status !== undefined) columns[`${side}_status`] = updates.status;
      if (updates.location !== undefined) columns[`${side}_location`] = updates.location;
      if (updates.assignedTo !== undefined) columns[`${side}_assigned_to`] = updates.assignedTo;
    }
    if (Object.keys(columns).length === 0) return;

    const saved = await runMutation(async () => {
      const { error } = await supabase
        .from("booking_items")
        .update(columns)
        .eq("booking_id", booking.databaseId);
      if (error) throw error;
    }, "Pickup and drop-off details saved.");
    if (saved) {
      setFulfillmentDrafts((current) => {
        const next = { ...current };
        delete next[booking.id];
        return next;
      });
    }
  }

  function recordOfflinePayment(booking: AdminBooking) {
    if (!supabase) return;
    const amount = bookingQuote(booking);
    if (amount === null) {
      setNotice("Set a daily USD rate for each gear item before recording a payment.");
      return;
    }
    if (booking.status === "cancelled") {
      setNotice("Cancelled bookings cannot receive a payment.");
      return;
    }
    let emailSent = true;
    void runMutation(async () => {
      const { error } = await supabase.rpc("admin_record_offline_payment", {
        p_booking_id: booking.databaseId,
        p_method: booking.payment.preference === "bank_transfer" ? "bank_transfer" : paymentMethod,
        p_amount: amount,
      });
      if (error) throw error;
      emailSent = await sendAdminBookingEmail(booking.id, "payment_received");
    }, `Payment recorded for ${booking.id}.`).then((saved) => {
      if (saved && !emailSent) {
        setNotice(
          `Payment recorded for ${booking.id}, but its email notification could not be sent.`,
        );
      }
    });
  }

  function cancelBooking(booking: AdminBooking) {
    if (!supabase) return;
    let emailSent = true;
    void runMutation(async () => {
      const { error } = await supabase
        .from("bookings")
        .update({ status: "cancelled" })
        .eq("id", booking.databaseId);
      if (error) throw error;
      emailSent = await sendAdminBookingEmail(booking.id, "booking_cancelled");
    }, `${booking.id} cancelled. Its reservation is released.`).then((saved) => {
      if (saved && !emailSent) {
        setNotice(`${booking.id} cancelled, but its email notification could not be sent.`);
      }
    });
  }

  function deletePendingBooking(booking: AdminBooking) {
    if (!supabase || !window.confirm(`Permanently delete unpaid request ${booking.id}?`)) return;
    void runMutation(async () => {
      const { error } = await supabase.rpc("admin_delete_pending_booking", {
        p_booking_id: booking.databaseId,
      });
      if (error) throw error;
    }, `${booking.id} deleted.`).then((deleted) => {
      if (deleted) setSelectedBookingId(null);
    });
  }

  async function refreshRecords() {
    const hasDrafts =
      Object.keys(inventoryDrafts).length > 0 ||
      Object.keys(inventoryImageDraftsRef.current).length > 0 ||
      Object.keys(fulfillmentDrafts).length > 0 ||
      Object.keys(paymentMethodDrafts).length > 0;
    if (hasDrafts && !window.confirm("Discard unsaved changes and reload the latest records?")) {
      return;
    }
    Object.values(inventoryImageDraftsRef.current).forEach((draft) =>
      URL.revokeObjectURL(draft.previewUrl),
    );
    inventoryImageDraftsRef.current = {};
    setInventoryDrafts({});
    setInventoryImageDrafts({});
    setFulfillmentDrafts({});
    setPaymentMethodDrafts({});
    setSaving(true);
    try {
      const currentData = await loadData();
      setData(currentData.dashboard);
      setPaymentMethods(currentData.paymentMethods);
      setNotice("Bookings, inventory, and checkout settings are up to date.");
    } catch (error) {
      setNotice(`Could not refresh records: ${errorText(error)}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setAuthSubmitting(true);
    setAccessError("");
    try {
      const { data: authData, error } = await supabase.auth.signInWithPassword({
        email: loginEmail.trim(),
        password: loginPassword,
      });
      if (error) {
        setAccessError(
          error.message === "Invalid login credentials"
            ? "Invalid email or password. Use “Forgot password?” if you need to reset the account password."
            : error.message,
        );
        return;
      }
      setLoginPassword("");
      setSession(authData.session);
      setAccessState("checking_admin");
    } catch (error) {
      setAccessError(errorText(error));
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handlePasswordResetRequest() {
    if (!supabase) return;
    if (!loginEmail.trim()) {
      setAccessError("Enter your admin email address first.");
      return;
    }

    setAuthSubmitting(true);
    setAccessError("");
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(loginEmail.trim(), {
        redirectTo: ADMIN_RESET_REDIRECT,
      });
      if (error) {
        if (/rate limit/i.test(error.message)) {
          setAccessError(
            "Password-reset emails are temporarily rate limited. Wait a few minutes and try again.",
          );
        } else {
          setAccessError(error.message);
        }
        return;
      }
      setResetEmailSent(true);
    } catch (error) {
      setAccessError(errorText(error));
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handlePasswordUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    if (newPassword.length < 8) {
      setAccessError("Choose a password with at least 8 characters.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setAccessError("The passwords do not match.");
      return;
    }

    setAuthSubmitting(true);
    setAccessError("");
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        setAccessError(error.message);
        return;
      }
      setRecoveryMode(false);
      setNewPassword("");
      setConfirmNewPassword("");
      setAccessState("checking_admin");
    } catch (error) {
      setAccessError(errorText(error));
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleSignOut() {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) {
      setNotice(`Could not sign out: ${error.message}`);
      return;
    }
    setSession(null);
    setData({ inventory: [], bookings: [] });
    setPaymentMethods([]);
    setPaymentMethodDrafts({});
    setAdminInviteEmail("");
    setAccessState("sign_in");
  }

  async function sendAdminInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session?.access_token) {
      setNotice("Your admin session could not be verified. Sign in again.");
      return;
    }

    setSaving(true);
    setNotice("");
    try {
      const result = await inviteAdditionalAdmin({
        data: { email: adminInviteEmail, accessToken: session.access_token },
      });
      setAdminInviteEmail("");
      setNotice(
        `Invitation sent to ${result.email}. They must accept it and finish account setup before signing in.`,
      );
    } catch (error) {
      setNotice(`Could not invite administrator: ${errorText(error)}`);
    } finally {
      setSaving(false);
    }
  }

  async function createNewAdmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session?.access_token) return;
    setSaving(true);
    setNotice("");
    try {
      const result = await createAdminAccount({
        data: {
          email: adminCreateEmail,
          password: adminCreatePassword,
          accessToken: session.access_token,
        },
      });
      setAdminCreateEmail("");
      setAdminCreatePassword("");
      setNotice(`Administrator account created for ${result.email}.`);
      await loadManagedAccounts();
    } catch (error) {
      setNotice(`Could not create administrator: ${errorText(error)}`);
    } finally {
      setSaving(false);
    }
  }

  async function loadManagedAccounts() {
    if (!session?.access_token) return;
    const accounts = await listManagedAccounts({
      data: { accessToken: session.access_token },
    });
    setManagedAccounts(accounts);
  }

  async function removeAdmin(userId: string) {
    if (!session?.access_token || !window.confirm("Delete this administrator account?")) return;
    setSaving(true);
    try {
      await deleteAdminAccount({ data: { userId, accessToken: session.access_token } });
      setNotice("Administrator account deleted.");
      await loadManagedAccounts();
    } catch (error) {
      setNotice(`Could not delete administrator: ${errorText(error)}`);
    } finally {
      setSaving(false);
    }
  }

  async function removeClient(userId: string) {
    if (!session?.access_token || !window.confirm("Delete this client account?")) return;
    setSaving(true);
    try {
      await deleteClientAccount({ data: { userId, accessToken: session.access_token } });
      setNotice("Client account deleted.");
      await loadManagedAccounts();
    } catch (error) {
      setNotice(`Could not delete client account: ${errorText(error)}`);
    } finally {
      setSaving(false);
    }
  }

  async function updateCurrentAdminPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    if (passwordUpdateValue !== passwordConfirmValue) {
      setNotice("The new passwords do not match.");
      return;
    }
    if (passwordUpdateValue.length < 8) {
      setNotice("The new password must contain at least 8 characters.");
      return;
    }
    setSaving(true);
    try {
      if (passwordTargetId && passwordTargetId !== session?.user.id) {
        const target = managedAccounts.find((account) => account.id === passwordTargetId);
        if (target?.isAdmin) {
          await updateAdminAccountPassword({
            data: {
              userId: passwordTargetId,
              password: passwordUpdateValue,
              accessToken: session.access_token,
            },
          });
        } else {
          await updateClientAccountPassword({
            data: {
              userId: passwordTargetId,
              password: passwordUpdateValue,
              accessToken: session.access_token,
            },
          });
        }
      } else {
        const { error } = await supabase.auth.updateUser({ password: passwordUpdateValue });
        if (error) throw error;
      }
      setPasswordDialogOpen(false);
      setPasswordTargetId(null);
      setPasswordUpdateValue("");
      setPasswordConfirmValue("");
      setNotice("Your administrator password was updated.");
    } catch (error) {
      setNotice(`Could not update password: ${errorText(error)}`);
    } finally {
      setSaving(false);
    }
  }
  function viewContent() {
    if (view === "admin_accounts") {
      return (
        <section className="admin-panel admin-team-settings">
          <div className="admin-panel-heading">
            <div>
              <h2>Admin accounts</h2>
              <p>Invite a trusted team member to manage bookings, inventory, and payments.</p>
            </div>
          </div>
          <p className="admin-team-invite-description">
            The invitee will receive a Supabase account invitation and set their own password. Admin
            access is granted only after this request is verified server-side.
          </p>
          <form className="admin-team-invite-form" onSubmit={sendAdminInvitation}>
            <label htmlFor="admin-invite-email">Administrator email address</label>
            <input
              id="admin-invite-email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
              value={adminInviteEmail}
              disabled={saving}
              onChange={(event) => setAdminInviteEmail(event.target.value)}
            />
            <button className="admin-primary-action" type="submit" disabled={saving}>
              <UserPlus size={16} />
              {saving ? "Sending invitation…" : "Send admin invitation"}
            </button>
          </form>
          <div className="admin-account-divider" />
          <div className="admin-panel-heading">
            <div>
              <h3>Create administrator directly</h3>
              <p>Create a signed-in administrator account immediately.</p>
            </div>
          </div>
          <form className="admin-team-create-form" onSubmit={createNewAdmin}>
            <label>
              Administrator email
              <input
                type="email"
                autoComplete="email"
                required
                value={adminCreateEmail}
                disabled={saving}
                onChange={(event) => setAdminCreateEmail(event.target.value)}
              />
            </label>
            <label>
              Temporary password
              <input
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={adminCreatePassword}
                disabled={saving}
                onChange={(event) => setAdminCreatePassword(event.target.value)}
              />
            </label>
            <button className="admin-primary-action" type="submit" disabled={saving}>
              <Plus size={16} /> Create administrator
            </button>
          </form>
          <div className="admin-account-divider" />
          <div className="admin-managed-account-list">
            {managedAccounts
              .filter((account) => account.isAdmin)
              .map((account) => (
                <div key={account.id}>
                  <span>
                    <strong>{account.email}</strong>
                    <small>
                      Added {new Date(account.createdAt).toLocaleDateString()} · Administrator
                    </small>
                  </span>
                  {account.id === session?.user.id ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        setPasswordTargetId(account.id);
                        setPasswordDialogOpen(true);
                      }}
                    >
                      Update password
                    </button>
                  ) : (
                    <span className="admin-account-actions">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          setPasswordTargetId(account.id);
                          setPasswordDialogOpen(true);
                        }}
                      >
                        Update password
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void removeAdmin(account.id)}
                      >
                        <Trash2 size={16} /> Delete
                      </button>
                    </span>
                  )}
                </div>
              ))}
          </div>
        </section>
      );
    }

    if (view === "users") {
      const clients = managedAccounts.filter((account) => !account.isAdmin);
      return (
        <section className="admin-panel admin-team-settings">
          <div className="admin-panel-heading">
            <div>
              <h2>Users</h2>
              <p>View and manage client accounts created through the website.</p>
            </div>
          </div>
          {clients.length === 0 ? (
            <div className="admin-empty-state">
              <UserRound size={24} />
              <strong>No client accounts</strong>
              <span>Accounts created by customers will appear here.</span>
            </div>
          ) : (
            <div className="admin-managed-account-list">
              {clients.map((account) => (
                <div key={account.id}>
                  <span>
                    <strong>{account.email}</strong>
                    <small>
                      Created {new Date(account.createdAt).toLocaleDateString()}
                      {account.lastSignInAt
                        ? ` · Last sign-in ${new Date(account.lastSignInAt).toLocaleDateString()}`
                        : " · Never signed in"}
                    </small>
                  </span>
                  <span className="admin-account-actions">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        setPasswordTargetId(account.id);
                        setPasswordDialogOpen(true);
                      }}
                    >
                      Update password
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void removeClient(account.id)}
                    >
                      <Trash2 size={16} /> Delete
                    </button>
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      );
    }

    if (view === "payment_methods") {
      return (
        <section className="admin-panel admin-payment-settings">
          <div className="admin-panel-heading">
            <div>
              <h2>Payment methods</h2>
              <p>Choose checkout options and edit the details shown to customers.</p>
            </div>
          </div>
          <div className="admin-payment-method-list">
            {paymentMethods.map((setting) => {
              const edited = { ...setting, ...paymentMethodDrafts[setting.method] };
              const hasDraft = !!paymentMethodDrafts[setting.method];
              return (
                <article className="admin-payment-method-card" key={setting.method}>
                  <div className="admin-payment-method-heading">
                    <strong>{setting.displayName}</strong>
                    <label className="admin-payment-enabled">
                      <input
                        type="checkbox"
                        checked={edited.enabled}
                        disabled={saving}
                        onChange={(event) =>
                          stagePaymentMethodUpdate(setting.method, {
                            enabled: event.target.checked,
                          })
                        }
                      />
                      Available at checkout
                    </label>
                  </div>
                  <div className="admin-payment-method-fields">
                    <label>
                      Checkout name
                      <input
                        type="text"
                        maxLength={60}
                        value={edited.displayName}
                        disabled={saving}
                        onChange={(event) =>
                          stagePaymentMethodUpdate(setting.method, {
                            displayName: event.target.value,
                          })
                        }
                      />
                    </label>
                    <label>
                      Customer instructions
                      <textarea
                        maxLength={240}
                        rows={2}
                        value={edited.description}
                        disabled={saving}
                        onChange={(event) =>
                          stagePaymentMethodUpdate(setting.method, {
                            description: event.target.value,
                          })
                        }
                      />
                    </label>
                    <label>
                      Display order
                      <input
                        type="number"
                        min="1"
                        max="99"
                        step="1"
                        value={edited.sortOrder}
                        disabled={saving}
                        onChange={(event) =>
                          stagePaymentMethodUpdate(setting.method, {
                            sortOrder: Number(event.target.value),
                          })
                        }
                      />
                    </label>
                  </div>
                  {setting.method === "bank_transfer" && (
                    <div className="admin-bank-details-fields">
                      <h3>Bank transfer details</h3>
                      <div className="admin-payment-method-fields">
                        <label>
                          Bank name
                          <input
                            type="text"
                            maxLength={100}
                            value={edited.bankName}
                            disabled={saving}
                            onChange={(event) =>
                              stagePaymentMethodUpdate(setting.method, {
                                bankName: event.target.value,
                              })
                            }
                          />
                        </label>
                        <label>
                          Account name
                          <input
                            type="text"
                            maxLength={100}
                            value={edited.accountName}
                            disabled={saving}
                            onChange={(event) =>
                              stagePaymentMethodUpdate(setting.method, {
                                accountName: event.target.value,
                              })
                            }
                          />
                        </label>
                        <label>
                          Account number
                          <input
                            type="text"
                            maxLength={64}
                            autoComplete="off"
                            value={edited.accountNumber}
                            disabled={saving}
                            onChange={(event) =>
                              stagePaymentMethodUpdate(setting.method, {
                                accountNumber: event.target.value,
                              })
                            }
                          />
                        </label>
                        <label>
                          Branch (optional)
                          <input
                            type="text"
                            maxLength={100}
                            value={edited.branchName}
                            disabled={saving}
                            onChange={(event) =>
                              stagePaymentMethodUpdate(setting.method, {
                                branchName: event.target.value,
                              })
                            }
                          />
                        </label>
                        <label>
                          SWIFT / BIC (optional)
                          <input
                            type="text"
                            maxLength={20}
                            autoComplete="off"
                            value={edited.swiftCode}
                            disabled={saving}
                            onChange={(event) =>
                              stagePaymentMethodUpdate(setting.method, {
                                swiftCode: event.target.value,
                              })
                            }
                          />
                        </label>
                        <label>
                          Additional transfer instructions (optional)
                          <textarea
                            maxLength={500}
                            rows={2}
                            value={edited.bankInstructions}
                            disabled={saving}
                            onChange={(event) =>
                              stagePaymentMethodUpdate(setting.method, {
                                bankInstructions: event.target.value,
                              })
                            }
                          />
                        </label>
                      </div>
                      <p>
                        Bank transfer remains pending until staff verifies the payment and approves
                        the booking.
                      </p>
                    </div>
                  )}
                  <div className="admin-payment-method-actions">
                    {hasDraft && <span className="admin-unsaved-label">Unsaved changes</span>}
                    <button
                      className="admin-small-action"
                      type="button"
                      disabled={saving || !hasDraft}
                      onClick={() => void savePaymentMethod(setting.method)}
                    >
                      <Save size={15} /> Save method
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
          <p className="admin-table-footnote">
            PayPal transactions are verified by the payment provider. Bank transfers must be checked
            by staff before a booking is approved.
          </p>
        </section>
      );
    }

    if (view === "inventory") {
      const today = currentCaymanDate();
      return (
        <section className="admin-panel admin-requests-panel">
          <div className="admin-panel-heading">
            <div>
              <h2>Gear inventory</h2>
              <p>Edit gear details, images, stock, and daily rental prices.</p>
            </div>
            <span className="admin-section-tag">{filteredInventory.length} gear types</span>
          </div>
          <div className="admin-table-tools">
            <label>
              <span>Filter gear</span>
              <input
                type="search"
                aria-label="Filter gear"
                placeholder="Search gear..."
                value={inventoryQuery}
                onChange={(event) => {
                  setInventoryQuery(event.target.value);
                  setInventoryPage(1);
                }}
              />
            </label>
            <label>
              <span>Listing</span>
              <select
                aria-label="Filter gear by listing"
                value={inventoryStatus}
                onChange={(event) => {
                  setInventoryStatus(event.target.value);
                  setInventoryPage(1);
                }}
              >
                <option value="all">All gear</option>
                <option value="listed">Listed</option>
                <option value="coming">Coming soon</option>
              </select>
            </label>
          </div>
          <div className="admin-table-wrap">
            <table className="admin-requests-table admin-inventory-table">
              <thead>
                <tr>
                  <th>GEAR</th>
                  <th>ON HAND</th>
                  <th>UNAVAILABLE</th>
                  <th>AVAILABLE</th>
                  <th>LOW STOCK AT</th>
                  <th>RATE / DAY (USD)</th>
                  <th>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {filteredInventory.length === 0 && (
                  <tr>
                    <td colSpan={7}>
                      <div className="admin-empty-state">
                        <Package size={24} />
                        <strong>No matching gear items</strong>
                        <span>Try changing or clearing the filters.</span>
                      </div>
                    </td>
                  </tr>
                )}
                {pagedInventory.map((item) => {
                  const edited = { ...item, ...inventoryDrafts[item.id] };
                  const imagePreview =
                    inventoryImageDrafts[item.id]?.previewUrl ??
                    (edited.imagePath && supabase
                      ? supabase.storage.from(GEAR_IMAGE_BUCKET).getPublicUrl(edited.imagePath).data
                          .publicUrl
                      : (fallbackGearImages[item.id]?.src ?? ""));
                  const reservedNow = data.bookings
                    .filter((booking) => isReserved(booking.status))
                    .flatMap((booking) => booking.items)
                    .filter(
                      (entry) =>
                        entry.gearId === item.id &&
                        entry.dropoffDate <= today &&
                        entry.pickupDate >= today,
                    )
                    .reduce((sum, entry) => sum + entry.quantity, 0);
                  const available = Math.max(
                    0,
                    edited.onHandQuantity - edited.unavailableQuantity - reservedNow,
                  );
                  return (
                    <tr key={item.id}>
                      <td>
                        <div className="admin-gear-editor">
                          {imagePreview ? <img src={imagePreview} alt="" /> : <Package size={32} />}
                          <div className="admin-gear-editor-fields">
                            <input
                              className="admin-gear-name-input"
                              type="text"
                              aria-label={`${item.name} gear name`}
                              value={edited.name}
                              onChange={(event) =>
                                stageInventoryUpdate(item.id, { name: event.target.value })
                              }
                            />
                            <input
                              className="admin-gear-description-input"
                              type="text"
                              aria-label={`${item.name} description`}
                              value={edited.description}
                              onChange={(event) =>
                                stageInventoryUpdate(item.id, { description: event.target.value })
                              }
                            />
                            <div className="admin-gear-meta">
                              <small className="admin-cell-subtitle">
                                {edited.bookable
                                  ? `Per ${edited.unitLabel}`
                                  : "Not currently bookable"}
                              </small>
                              <button
                                className={`admin-bookable-toggle ${edited.bookable ? "is-listed" : ""}`}
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                  stageInventoryUpdate(item.id, { bookable: !edited.bookable })
                                }
                              >
                                {edited.bookable ? "Listed" : "Mark available"}
                              </button>
                            </div>
                            <label className="admin-image-upload">
                              <Upload size={13} />
                              <span>
                                {inventoryImageDrafts[item.id] ? "Image selected" : "Change image"}
                              </span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                aria-label={`Upload ${item.name} image`}
                                disabled={saving}
                                onChange={(event) =>
                                  stageInventoryImage(item.id, event.currentTarget.files?.[0])
                                }
                              />
                            </label>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="admin-stock-control">
                          <button
                            type="button"
                            disabled={saving}
                            aria-label={`Decrease ${item.name} stock`}
                            onClick={() =>
                              stageInventoryUpdate(item.id, {
                                onHandQuantity: Math.max(
                                  edited.unavailableQuantity + reservedNow,
                                  edited.onHandQuantity - 1,
                                ),
                              })
                            }
                          >
                            −
                          </button>
                          <strong>{edited.onHandQuantity}</strong>
                          <button
                            type="button"
                            disabled={saving}
                            aria-label={`Increase ${item.name} stock`}
                            onClick={() =>
                              stageInventoryUpdate(item.id, {
                                onHandQuantity: edited.onHandQuantity + 1,
                              })
                            }
                          >
                            +
                          </button>
                        </div>
                      </td>
                      <td>
                        <div className="admin-stock-control">
                          <button
                            type="button"
                            disabled={saving}
                            aria-label={`Decrease unavailable ${item.name}`}
                            onClick={() =>
                              stageInventoryUpdate(item.id, {
                                unavailableQuantity: Math.max(0, edited.unavailableQuantity - 1),
                              })
                            }
                          >
                            −
                          </button>
                          <strong>{edited.unavailableQuantity}</strong>
                          <button
                            type="button"
                            disabled={
                              saving ||
                              edited.unavailableQuantity >= edited.onHandQuantity - reservedNow
                            }
                            aria-label={`Increase unavailable ${item.name}`}
                            onClick={() =>
                              stageInventoryUpdate(item.id, {
                                unavailableQuantity: Math.min(
                                  edited.onHandQuantity - reservedNow,
                                  edited.unavailableQuantity + 1,
                                ),
                              })
                            }
                          >
                            +
                          </button>
                        </div>
                      </td>
                      <td>
                        <span
                          className={`admin-availability ${available <= edited.lowStockThreshold ? "is-low" : ""}`}
                        >
                          {available} available today
                        </span>
                      </td>
                      <td>
                        <input
                          className="admin-inline-number"
                          type="number"
                          min="0"
                          aria-label={`${item.name} low stock threshold`}
                          value={edited.lowStockThreshold}
                          onChange={(event) =>
                            stageInventoryUpdate(item.id, {
                              lowStockThreshold: Number(event.target.value) || 0,
                            })
                          }
                        />
                      </td>
                      <td>
                        {edited.bookable ? (
                          <label className="admin-rate-input">
                            <span>$</span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              aria-label={`${item.name} daily rate in USD`}
                              placeholder="Set rate"
                              value={edited.dailyRateUsd ?? ""}
                              onChange={(event) =>
                                stageInventoryUpdate(item.id, {
                                  dailyRateUsd:
                                    event.target.value === "" ? null : Number(event.target.value),
                                })
                              }
                            />
                          </label>
                        ) : (
                          <span className="admin-unpriced">Coming soon</span>
                        )}
                      </td>
                      <td>
                        <div className="admin-row-action">
                          {(inventoryDrafts[item.id] || inventoryImageDrafts[item.id]) && (
                            <span className="admin-unsaved-label">Unsaved</span>
                          )}
                          <button
                            className="admin-small-action"
                            type="button"
                            disabled={
                              saving ||
                              (!inventoryDrafts[item.id] && !inventoryImageDrafts[item.id])
                            }
                            onClick={() => void saveInventoryItem(item.id)}
                          >
                            <Save size={15} /> Save
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <AdminPagination
            page={currentInventoryPage}
            itemCount={filteredInventory.length}
            onPageChange={setInventoryPage}
          />
          <p className="admin-table-footnote">
            Availability uses active bookings and physical stock. Stock is checked again when a
            booking is approved.
          </p>
        </section>
      );
    }

    if (view === "schedule") {
      return (
        <section className="admin-schedule-list">
          <div className="admin-panel admin-schedule-calendar">
            <div className="admin-calendar-header">
              <div>
                <h2>
                  {scheduleMonth.toLocaleDateString("en-US", {
                    month: "long",
                    year: "numeric",
                  })}
                </h2>
                <p>All drop-offs and pickups across every booking.</p>
              </div>
              <div className="admin-calendar-controls">
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() =>
                    setScheduleMonth(
                      (current) => new Date(current.getFullYear(), current.getMonth() - 1, 1),
                    )
                  }
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setScheduleMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))
                  }
                >
                  Today
                </button>
                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() =>
                    setScheduleMonth(
                      (current) => new Date(current.getFullYear(), current.getMonth() + 1, 1),
                    )
                  }
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
            <div className="admin-calendar-weekdays" aria-hidden="true">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
                <span key={day}>{day}</span>
              ))}
            </div>
            <div className="admin-calendar-grid">
              {scheduleGrid.map((date) => {
                const dateKey = calendarDateKey(date);
                const dayEvents = scheduleEventsByDate.get(dateKey) ?? [];
                const isCurrentMonth = date.getMonth() === scheduleMonth.getMonth();
                const isToday = dateKey === calendarDateKey(new Date());
                return (
                  <div
                    className={`admin-calendar-day ${isCurrentMonth ? "" : "is-outside"} ${
                      isToday ? "is-today" : ""
                    }`}
                    key={dateKey}
                  >
                    <span className="admin-calendar-date">{date.getDate()}</span>
                    <div className="admin-calendar-events">
                      {dayEvents.slice(0, 3).map((event) => (
                        <button
                          type="button"
                          className={`admin-calendar-event event-${event.side}`}
                          key={`${event.booking.id}-${event.side}`}
                          onClick={() => {
                            setSelectedBookingId(event.booking.id);
                          }}
                        >
                          <strong>
                            {event.side === "dropoff" ? "Drop" : "Pick"} ·{" "}
                            {new Date(event.scheduledAt).toLocaleTimeString("en-US", {
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                          </strong>
                          <span>{event.booking.customer.name}</span>
                        </button>
                      ))}
                      {dayEvents.length > 3 && (
                        <span className="admin-calendar-more">+{dayEvents.length - 3} more</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {upcomingScheduleEvents.length > 0 && (
            <div className="admin-panel admin-upcoming-schedule">
              <div className="admin-panel-heading">
                <div>
                  <h2>Closest upcoming</h2>
                  <p>Next handoffs, sorted by scheduled time.</p>
                </div>
              </div>
              <div className="admin-upcoming-list">
                {upcomingScheduleEvents.map((event) => (
                  <button
                    type="button"
                    key={`${event.booking.id}-${event.side}-upcoming`}
                    onClick={() => setSelectedBookingId(event.booking.id)}
                  >
                    <span
                      className={`admin-upcoming-icon ${
                        event.side === "dropoff" ? "attention-blue" : "attention-amber"
                      }`}
                    >
                      {event.side === "dropoff" ? (
                        <ArrowDownRight size={16} />
                      ) : (
                        <ArrowUpRight size={16} />
                      )}
                    </span>
                    <span>
                      <strong>
                        {event.side === "dropoff" ? "Drop-off" : "Pick-up"} ·{" "}
                        {event.booking.customer.name}
                      </strong>
                      <small>
                        {event.booking.id} ·{" "}
                        {new Date(event.scheduledAt).toLocaleString("en-US", {
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })}
                      </small>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="admin-panel admin-schedule-filters">
            <div className="admin-panel-heading">
              <div>
                <h2>Pickup & drop-off schedule</h2>
                <p>Filter upcoming handoffs and update delivery details.</p>
              </div>
            </div>
            <div className="admin-table-tools">
              <label>
                <span>Search schedule</span>
                <input
                  type="search"
                  aria-label="Search schedule"
                  placeholder="Search customer or booking..."
                  value={scheduleQuery}
                  onChange={(event) => {
                    setScheduleQuery(event.target.value);
                    setSchedulePage(1);
                  }}
                />
              </label>
              <label>
                <span>Booking status</span>
                <select
                  aria-label="Filter schedule by booking status"
                  value={scheduleStatus}
                  onChange={(event) => {
                    setScheduleStatus(event.target.value);
                    setSchedulePage(1);
                  }}
                >
                  <option value="all">All statuses</option>
                  {["pending_review", "confirmed", "in_progress", "completed", "cancelled"].map(
                    (status) => (
                      <option key={status} value={status}>
                        {status.replaceAll("_", " ")}
                      </option>
                    ),
                  )}
                </select>
              </label>
            </div>
          </div>
          {filteredSchedule.length === 0 && (
            <div className="admin-panel admin-empty-state">
              <Waves size={24} />
              <strong>No matching handoffs</strong>
              <span>Try changing or clearing the filters.</span>
            </div>
          )}
          {pagedSchedule.map((booking) => {
            const draft = fulfillmentDrafts[booking.id];
            const fulfillment = {
              dropoff: { ...booking.dropoff, ...draft?.dropoff },
              pickup: { ...booking.pickup, ...draft?.pickup },
            };
            return (
              <article className="admin-panel admin-schedule-card" key={booking.id}>
                <div className="admin-panel-heading">
                  <div>
                    <h2>
                      {booking.customer.name}{" "}
                      <span className="admin-booking-ref">{booking.id}</span>
                    </h2>
                    <p>
                      {booking.items
                        .map(
                          (entry) =>
                            `${entry.quantity} × ${data.inventory.find((item) => item.id === entry.gearId)?.name ?? entry.gearId}`,
                        )
                        .join(", ")}
                    </p>
                  </div>
                  <span
                    className={`admin-status status-${booking.status === "confirmed" || booking.status === "in_progress" ? "new" : booking.status === "cancelled" ? "waiting" : "review"}`}
                  >
                    {booking.status.replaceAll("_", " ")}
                  </span>
                </div>
                <div className="admin-fulfillment-grid">
                  {(["dropoff", "pickup"] as const).map((side) => (
                    <div className="admin-fulfillment" key={side}>
                      <div className="admin-fulfillment-title">
                        <span
                          className={`admin-attention-icon ${side === "dropoff" ? "attention-blue" : "attention-amber"}`}
                        >
                          {side === "dropoff" ? (
                            <ArrowDownRight size={17} />
                          ) : (
                            <ArrowUpRight size={17} />
                          )}
                        </span>
                        <div>
                          <strong>{side === "dropoff" ? "Drop-off" : "Pick-up / return"}</strong>
                          <small>{fulfillment[side].method.replaceAll("_", " ")}</small>
                        </div>
                      </div>
                      <label>
                        Date & time
                        <input
                          type="datetime-local"
                          disabled={saving}
                          value={localDateTimeInput(fulfillment[side].scheduledAt)}
                          onChange={(event) =>
                            event.target.value &&
                            updateFulfillment(booking, side, {
                              scheduledAt: new Date(event.target.value).toISOString(),
                            })
                          }
                        />
                      </label>
                      <label>
                        Location
                        <input
                          value={fulfillment[side].location}
                          disabled={saving}
                          onChange={(event) =>
                            updateFulfillment(booking, side, { location: event.target.value })
                          }
                        />
                      </label>
                      <label>
                        Assigned to
                        <input
                          value={fulfillment[side].assignedTo}
                          disabled={saving}
                          onChange={(event) =>
                            updateFulfillment(booking, side, {
                              assignedTo: event.target.value,
                            })
                          }
                        />
                      </label>
                      <label>
                        Status
                        <select
                          value={fulfillment[side].status}
                          disabled={saving}
                          onChange={(event) =>
                            updateFulfillment(booking, side, { status: event.target.value })
                          }
                        >
                          {(side === "dropoff"
                            ? ["scheduled", "ready_for_pickup", "delivered", "collected"]
                            : ["scheduled", "returned", "collected"]
                          ).map((status) => (
                            <option key={status} value={status}>
                              {status.replaceAll("_", " ")}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  ))}
                </div>
                <div className="admin-card-actions">
                  {draft && <span className="admin-unsaved-label">Unsaved changes</span>}
                  <button
                    className="admin-primary-action"
                    type="button"
                    disabled={saving || !draft}
                    onClick={() => void saveFulfillment(booking)}
                  >
                    <Save size={16} /> Save handoff details
                  </button>
                </div>
              </article>
            );
          })}
          <AdminPagination
            page={currentSchedulePage}
            itemCount={filteredSchedule.length}
            onPageChange={setSchedulePage}
          />
        </section>
      );
    }

    if (view === "payments") {
      return (
        <section className="admin-panel admin-requests-panel">
          <div className="admin-panel-heading">
            <div>
              <h2>Payments</h2>
              <p>Review verified online payments and record offline payments.</p>
            </div>
            <select
              className="admin-filter-button"
              value={paymentMethod}
              onChange={(event) => setPaymentMethod(event.target.value)}
            >
              <option value="cash">Cash</option>
              <option value="card_in_person">Card in person</option>
              <option value="bank_transfer">Bank transfer</option>
            </select>
          </div>
          <div className="admin-table-tools">
            <label>
              <span>Search payments</span>
              <input
                type="search"
                aria-label="Search payments"
                placeholder="Search customer or booking..."
                value={paymentQuery}
                onChange={(event) => {
                  setPaymentQuery(event.target.value);
                  setPaymentPage(1);
                }}
              />
            </label>
            <label>
              <span>Payment status</span>
              <select
                aria-label="Filter payments by status"
                value={paymentStatus}
                onChange={(event) => {
                  setPaymentStatus(event.target.value);
                  setPaymentPage(1);
                }}
              >
                <option value="all">All payments</option>
                <option value="pending">Pending</option>
                <option value="paid">Paid</option>
                <option value="failed">Failed</option>
                <option value="refunded">Refunded</option>
              </select>
            </label>
          </div>
          <div className="admin-table-wrap">
            <table className="admin-requests-table">
              <thead>
                <tr>
                  <th>BOOKING</th>
                  <th>CUSTOMER</th>
                  <th>METHOD</th>
                  <th>AMOUNT</th>
                  <th>STATUS</th>
                  <th>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {filteredPayments.length === 0 && (
                  <tr>
                    <td colSpan={6}>
                      <div className="admin-empty-state">
                        <MessageSquareText size={24} />
                        <strong>No matching payments</strong>
                        <span>Try changing or clearing the filters.</span>
                      </div>
                    </td>
                  </tr>
                )}
                {pagedPayments.map((booking) => {
                  const quote = booking.payment.amount ?? bookingQuote(booking);
                  return (
                    <tr key={booking.id}>
                      <td>{booking.id}</td>
                      <td>{booking.customer.name}</td>
                      <td>
                        {(booking.payment.method ?? booking.payment.preference).replaceAll(
                          "_",
                          " ",
                        )}
                      </td>
                      <td>
                        {quote === null ? (
                          <span className="admin-unpriced">Set gear rates</span>
                        ) : (
                          new Intl.NumberFormat("en-US", {
                            style: "currency",
                            currency: "USD",
                          }).format(quote)
                        )}
                      </td>
                      <td>
                        <span
                          className={`admin-status ${booking.payment.status === "paid" ? "status-new" : "status-waiting"}`}
                        >
                          {booking.payment.status}
                        </span>
                      </td>
                      <td>
                        {booking.payment.status === "paid" ? (
                          <span className="admin-paid-label">
                            <Check size={14} /> Recorded
                          </span>
                        ) : (
                          <button
                            className="admin-small-action"
                            type="button"
                            disabled={saving}
                            onClick={() => recordOfflinePayment(booking)}
                          >
                            {booking.payment.preference === "bank_transfer"
                              ? "Verify transfer"
                              : "Record payment"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <AdminPagination
            page={currentPaymentPage}
            itemCount={filteredPayments.length}
            onPageChange={setPaymentPage}
          />
          <p className="admin-table-footnote">
            Online payments are marked paid only after the provider confirms the transaction.
          </p>
        </section>
      );
    }

    if (view === "overview") {
      const recentBookings = data.bookings.slice(0, 3);

      return (
        <section className="admin-home-grid" aria-label="Dashboard overview">
          <article className="admin-panel admin-home-panel admin-recent-panel">
            <header className="admin-home-panel-heading">
              <h2>
                <CalendarDays size={23} />
                Recent Bookings
              </h2>
              <button type="button" onClick={() => setView("bookings")}>
                View All <ArrowUpRight size={17} />
              </button>
            </header>
            <div className="admin-recent-bookings">
              {recentBookings.length === 0 ? (
                <div className="admin-home-empty">
                  <CalendarDays size={24} />
                  <strong>No bookings yet</strong>
                  <span>New website and staff bookings will appear here.</span>
                </div>
              ) : (
                recentBookings.map((booking) => {
                  const isConfirmed =
                    booking.status === "confirmed" || booking.status === "in_progress";
                  const statusLabel =
                    booking.status === "pending_review"
                      ? "Pending"
                      : booking.status.replaceAll("_", " ");
                  return (
                    <button
                      className="admin-recent-booking"
                      type="button"
                      key={booking.databaseId}
                      onClick={() => setSelectedBookingId(booking.id)}
                    >
                      <span className="admin-recent-avatar">
                        <UserRound size={23} />
                      </span>
                      <span className="admin-recent-booking-copy">
                        <strong>{booking.id}</strong>
                        <small>{bookingDateTime(booking.createdAt)}</small>
                      </span>
                      <span
                        className={`admin-home-status ${isConfirmed ? "is-confirmed" : booking.status === "cancelled" ? "is-cancelled" : "is-pending"}`}
                      >
                        {statusLabel}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </article>
          <article className="admin-panel admin-home-panel admin-quick-actions">
            <header className="admin-home-panel-heading">
              <h2>
                <Waves size={26} />
                Quick Actions
              </h2>
            </header>
            <div className="admin-quick-action-list">
              <button type="button" onClick={() => setShowNewBooking(true)}>
                <CalendarPlus size={36} />
                <span>Add Booking</span>
                <span className="admin-quick-action-arrow" aria-hidden="true">
                  <ChevronRight size={18} />
                </span>
              </button>
              <button type="button" onClick={() => setView("inventory")}>
                <LifeBuoy size={38} />
                <span>Manage Gear</span>
                <span className="admin-quick-action-arrow" aria-hidden="true">
                  <ChevronRight size={18} />
                </span>
              </button>
              <button type="button" onClick={() => setView("schedule")}>
                <CarFront size={38} />
                <span>Schedule Pickup</span>
                <span className="admin-quick-action-arrow" aria-hidden="true">
                  <ChevronRight size={18} />
                </span>
              </button>
            </div>
            <div className="admin-quick-actions-waves" aria-hidden="true" />
          </article>
        </section>
      );
    }

    const rows = pagedBookings;
    return (
      <>
        <section className="admin-panel admin-requests-panel" id="requests">
          <div className="admin-panel-heading">
            <div>
              <h2>Bookings</h2>
              <p>
                Admin-created bookings and website requests. Requests stay unconfirmed until
                approved or paid.
              </p>
            </div>
            <button
              className="admin-primary-action"
              type="button"
              onClick={() => setShowNewBooking(true)}
            >
              <Plus size={16} /> New booking
            </button>
          </div>
          <div className="admin-table-tools">
            <label>
              <span>Booking status</span>
              <select
                aria-label="Filter bookings by status"
                value={bookingStatus}
                onChange={(event) => {
                  setBookingStatus(event.target.value);
                  setBookingPage(1);
                }}
              >
                <option value="all">All statuses</option>
                {["pending_review", "confirmed", "in_progress", "completed", "cancelled"].map(
                  (status) => (
                    <option key={status} value={status}>
                      {status.replaceAll("_", " ")}
                    </option>
                  ),
                )}
              </select>
            </label>
          </div>
          <div className="admin-table-wrap">
            <table className="admin-requests-table">
              <thead>
                <tr>
                  <th>BOOKING / CUSTOMER</th>
                  <th>GEAR</th>
                  <th>DATES</th>
                  <th>STATUS</th>
                  <th>PAYMENT</th>
                  <th>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {filteredBookings.length === 0 && (
                  <tr>
                    <td colSpan={6}>
                      <div className="admin-empty-state">
                        <CalendarDays size={24} />
                        <strong>No matching bookings</strong>
                        <span>Try changing or clearing the search and status filters.</span>
                      </div>
                    </td>
                  </tr>
                )}
                {rows.map((booking) => (
                  <tr key={booking.id} onClick={() => setSelectedBookingId(booking.id)}>
                    <td>
                      <div className="admin-customer-cell">
                        <span className="admin-customer-avatar avatar-new">
                          {booking.customer.name
                            .split(/\s+/)
                            .filter((part) => /^[A-Za-z]/.test(part))
                            .map((part) => part[0])
                            .slice(0, 2)
                            .join("")}
                        </span>
                        <span>
                          <strong>{booking.customer.name}</strong>
                          <small>
                            {booking.id} · {booking.source}
                          </small>
                        </span>
                      </div>
                    </td>
                    <td>
                      {booking.items
                        .map(
                          (item) =>
                            `${data.inventory.find((gear) => gear.id === item.gearId)?.name ?? item.gearId} ×${item.quantity}`,
                        )
                        .join(", ")}
                    </td>
                    <td>
                      {shortDate(booking.rentalPeriod.startDate)} –{" "}
                      {shortDate(booking.rentalPeriod.endDate)}
                    </td>
                    <td>
                      <span
                        className={`admin-status ${booking.status === "confirmed" || booking.status === "in_progress" ? "status-new" : booking.status === "cancelled" ? "status-waiting" : "status-review"}`}
                      >
                        {booking.status.replaceAll("_", " ")}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`admin-status ${booking.payment.status === "paid" ? "status-new" : "status-waiting"}`}
                      >
                        {booking.payment.status}
                      </span>
                    </td>
                    <td>
                      <div className="admin-row-action">
                        {booking.status === "pending_review" &&
                          (booking.payment.preference === "bank_transfer" &&
                          booking.payment.status !== "paid" ? (
                            <span className="admin-bank-transfer-pending">
                              Verify transfer first
                            </span>
                          ) : (
                            <button
                              className="admin-small-action"
                              type="button"
                              disabled={saving}
                              onClick={(event) => {
                                event.stopPropagation();
                                confirmBooking(booking);
                              }}
                            >
                              Approve
                            </button>
                          ))}
                        <button
                          className="admin-small-action"
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelectedBookingId(booking.id);
                          }}
                        >
                          View
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <AdminPagination
            page={currentBookingPage}
            itemCount={filteredBookings.length}
            onPageChange={setBookingPage}
          />
        </section>
      </>
    );
  }

  if (recoveryMode) {
    return (
      <main className="admin-setup-page">
        <div className="admin-setup-shell">
          <section className="admin-setup-card">
            <a className="admin-login-brand" href="/" aria-label="Royal Adventures Cayman home">
              <img src={logo} alt="Royal Adventures Cayman" />
            </a>
            <h1>Set a new password</h1>
            <p className="admin-setup-description">
              Choose a new password for your administrator account.
            </p>
            <form className="admin-setup-form" onSubmit={handlePasswordUpdate}>
              <label htmlFor="admin-new-password">New password</label>
              <input
                id="admin-new-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                required
              />
              <label htmlFor="admin-confirm-new-password">Confirm new password</label>
              <input
                id="admin-confirm-new-password"
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={confirmNewPassword}
                onChange={(event) => setConfirmNewPassword(event.target.value)}
                required
              />
              <button className="admin-primary-action" type="submit" disabled={authSubmitting}>
                {authSubmitting ? "Updating password…" : "Update password"}
              </button>
            </form>
            {accessError && (
              <p className="admin-setup-error" role="alert">
                {accessError}
              </p>
            )}
          </section>
        </div>
      </main>
    );
  }

  if (accessState !== "ready") {
    const statusMessage: Partial<Record<AccessState, string>> = {
      checking: "Preparing your admin workspace…",
      not_configured: "Admin access is not available right now. Please contact site support.",
      checking_admin: "Verifying administrator permissions…",
      loading_data: "Loading live bookings and inventory…",
      not_admin: "This account is signed in but does not have administrator access.",
      database_setup_required:
        "The admin workspace is not fully set up yet. Please contact support.",
      error: "Could not load your records. Please try again.",
    };

    return (
      <main className="admin-setup-page">
        <div className="admin-setup-shell">
          <section className="admin-setup-card">
            <a className="admin-login-brand" href="/" aria-label="Royal Adventures Cayman home">
              <img src={logo} alt="Royal Adventures Cayman" />
            </a>
            <p className="admin-setup-description">
              Sign in with an administrator account to manage live bookings, inventory, handoffs,
              and payments.
            </p>
            {accessState === "sign_in" ? (
              <form className="admin-setup-form" onSubmit={handleSignIn}>
                <label htmlFor="admin-login-email">Email</label>
                <input
                  id="admin-login-email"
                  type="email"
                  autoComplete="username"
                  value={loginEmail}
                  onChange={(event) => setLoginEmail(event.target.value)}
                  required
                />
                <label htmlFor="admin-login-password">Password</label>
                <input
                  id="admin-login-password"
                  type="password"
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(event) => setLoginPassword(event.target.value)}
                  required
                />
                <button className="admin-primary-action" type="submit" disabled={authSubmitting}>
                  {authSubmitting ? "Signing in…" : "Sign in"}
                </button>
                <button
                  className="admin-setup-back"
                  type="button"
                  disabled={authSubmitting}
                  onClick={() => void handlePasswordResetRequest()}
                >
                  Forgot password?
                </button>
              </form>
            ) : (
              <p className="admin-setup-message" role="status">
                {statusMessage[accessState]}
              </p>
            )}
            {accessError && (
              <p className="admin-setup-error" role="alert">
                {accessError}
              </p>
            )}
            {resetEmailSent && (
              <p className="admin-setup-message" role="status">
                If an account exists for that address, a password reset link has been sent. Check
                your inbox and spam folder.
              </p>
            )}
            {accessState === "not_admin" && (
              <button
                className="admin-primary-action"
                type="button"
                onClick={() => void handleSignOut()}
              >
                <LogOut size={16} /> Sign out
              </button>
            )}
          </section>
        </div>
      </main>
    );
  }

  return (
    <div className="admin-preview">
      {mobileNavOpen && (
        <button
          type="button"
          className="admin-mobile-nav-backdrop"
          aria-label="Close admin navigation"
          onClick={() => setMobileNavOpen(false)}
        />
      )}
      <aside
        className={`admin-sidebar ${mobileNavOpen ? "is-mobile-open" : ""}`}
        aria-label="Admin navigation"
      >
        <button
          type="button"
          className="admin-mobile-nav-close"
          aria-label="Close admin navigation"
          onClick={() => setMobileNavOpen(false)}
        >
          <X size={20} />
        </button>
        <a className="admin-brand" href="/" aria-label="Royal Adventures Cayman website">
          <img src={logo} alt="Royal Adventures Cayman" />
        </a>
        <nav className="admin-nav">
          {navigation.map((item) => (
            <button
              className={view === item.id ? "is-active" : ""}
              type="button"
              key={item.id}
              onClick={() => {
                setView(item.id);
                setNotice("");
                setMobileNavOpen(false);
              }}
            >
              <item.icon size={18} />
              {item.label}
              {item.id === "bookings" && pendingCount > 0 && (
                <span className="admin-nav-count">{pendingCount}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="admin-sidebar-bottom">
          <a className="admin-view-site" href="/">
            <Globe2 size={19} />
            Back to Website
          </a>
          <div className="admin-profile">
            <span className="admin-profile-avatar">
              <UserRound size={22} />
            </span>
            <strong>Admin</strong>
            <ChevronRight className="admin-profile-chevron" size={17} />
          </div>
        </div>
      </aside>
      <div className="admin-workspace">
        <header className="admin-topbar">
          <button
            type="button"
            className="admin-mobile-menu-button"
            aria-label="Open admin navigation"
            aria-expanded={mobileNavOpen}
            onClick={() => setMobileNavOpen(true)}
          >
            <LayoutDashboard size={21} />
          </button>
          <div className="admin-breadcrumb">
            <Home size={21} />
            <strong>
              {view === "overview"
                ? "Dashboard"
                : navigation.find((item) => item.id === view)?.label}
            </strong>
          </div>
          <div className="admin-topbar-actions">
            {installPrompt && (
              <button
                className="admin-install-button"
                type="button"
                onClick={() => void installAdminPwa()}
              >
                <Download size={16} />
                Install Royal Admin
              </button>
            )}
            {view === "bookings" && (
              <label className="admin-search">
                <Search size={17} />
                <input
                  aria-label="Search bookings"
                  placeholder="Search bookings..."
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setBookingPage(1);
                  }}
                />
              </label>
            )}
            <span className="admin-online-pill">
              <span />
              Online
            </span>
            <button
              className="admin-topbar-icon-button"
              type="button"
              onClick={() => void enableAdminNotifications()}
              disabled={notificationPermission === "unsupported"}
              aria-label={
                notificationPermission === "granted"
                  ? "Admin notifications enabled"
                  : "Enable admin notifications"
              }
              title={
                notificationPermission === "granted"
                  ? "Admin notifications enabled"
                  : "Enable browser notifications"
              }
            >
              <Bell size={19} />
            </button>
            <span className="admin-topbar-divider" aria-hidden="true" />
            <button
              className="admin-topbar-icon-button"
              type="button"
              disabled={saving}
              onClick={() => void refreshRecords()}
              aria-label="Refresh records"
              title="Refresh records"
            >
              <RefreshCw size={19} />
            </button>
            <button
              className="admin-signout-button"
              type="button"
              onClick={() => void handleSignOut()}
            >
              <LogOut size={17} /> Sign Out
            </button>
          </div>
        </header>
        <div className="admin-content">
          {notice && (
            <div className="admin-notice" role="status">
              {notice}
              <button type="button" onClick={() => setNotice("")} aria-label="Dismiss message">
                <X size={15} />
              </button>
            </div>
          )}
          {view === "overview" && (
            <section
              className="admin-welcome"
              id="overview"
              style={{
                backgroundImage: `linear-gradient(90deg, rgba(225, 240, 255, 0.96) 0%, rgba(225, 240, 255, 0.82) 42%, rgba(225, 240, 255, 0.06) 76%), url(${kayakHero})`,
              }}
            >
              <div>
                <h1>Welcome Back, Admin!</h1>
                <p>Your island operations at a glance.</p>
              </div>
            </section>
          )}
          {view === "overview" && (
            <section className="admin-stats" aria-label="Dashboard metrics">
              <article className="admin-stat-card admin-stat-horizontal">
                <span className="admin-stat-icon icon-blue">
                  <CalendarDays size={34} />
                </span>
                <span className="admin-stat-copy">
                  <strong className="admin-stat-number">{data.bookings.length}</strong>
                  <span>Total Bookings</span>
                </span>
                <span className="admin-stat-progress progress-blue" aria-hidden="true" />
              </article>
              <article className="admin-stat-card admin-stat-horizontal">
                <span className="admin-stat-icon icon-amber">
                  <Clock3 size={36} />
                </span>
                <span className="admin-stat-copy">
                  <strong className="admin-stat-number">{pendingCount}</strong>
                  <span>Pending Requests</span>
                </span>
                <span className="admin-stat-progress progress-amber" aria-hidden="true" />
              </article>
              <article className="admin-stat-card admin-stat-horizontal">
                <span className="admin-stat-icon icon-blue">
                  <LifeBuoy size={36} />
                </span>
                <span className="admin-stat-copy">
                  <strong className="admin-stat-number">{data.inventory.length}</strong>
                  <span>Gear Types</span>
                </span>
                <span className="admin-stat-progress progress-blue" aria-hidden="true" />
              </article>
              <article className="admin-stat-card admin-stat-horizontal">
                <span className="admin-stat-icon icon-amber">
                  <CreditCard size={35} />
                </span>
                <span className="admin-stat-copy">
                  <strong className="admin-stat-number">{formattedPayments}</strong>
                  <span>Payments Received</span>
                </span>
                <span className="admin-stat-progress progress-amber" aria-hidden="true" />
              </article>
            </section>
          )}
          {viewContent()}
        </div>
      </div>
      {selectedBooking && (
        <div
          className="admin-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelectedBookingId(null);
          }}
        >
          <section
            className="admin-detail-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-detail-title"
          >
            <div className="admin-detail-heading">
              <div>
                <p className="admin-eyebrow">
                  {selectedBooking.id} · {selectedBooking.source}
                </p>
                <h2 id="admin-detail-title">{selectedBooking.customer.name}</h2>
              </div>
              <button
                type="button"
                className="admin-close-button"
                aria-label="Close booking details"
                onClick={() => setSelectedBookingId(null)}
              >
                <X size={18} />
              </button>
            </div>
            <p className="admin-detail-line">
              {selectedBooking.customer.email} ·{" "}
              {selectedBooking.customer.phone || "No phone provided"}
            </p>
            <div className="admin-detail-group">
              <strong>Rental</strong>
              <span>
                {selectedBooking.items
                  .map(
                    (item) =>
                      `${item.quantity} × ${data.inventory.find((gear) => gear.id === item.gearId)?.name ?? item.gearId}`,
                  )
                  .join(", ")}
              </span>
              <span>
                {shortDate(selectedBooking.rentalPeriod.startDate)} –{" "}
                {shortDate(selectedBooking.rentalPeriod.endDate)}
              </span>
            </div>
            <div className="admin-detail-group">
              <strong>Payment</strong>
              <span>
                {selectedBooking.payment.status} ·{" "}
                {selectedBooking.payment.method ?? "no method selected"}
              </span>
              <span>
                {bookingQuote(selectedBooking) === null
                  ? "Set rates in inventory to quote this booking."
                  : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
                      selectedBooking.payment.amount ?? bookingQuote(selectedBooking) ?? 0,
                    )}
              </span>
            </div>
            <div className="admin-detail-group">
              <strong>Handoffs</strong>
              <span>
                Drop-off: {selectedBooking.dropoff.location} · {selectedBooking.dropoff.status}
              </span>
              <span>
                Return: {selectedBooking.pickup.location} · {selectedBooking.pickup.status}
              </span>
            </div>
            <div className="admin-detail-actions">
              {selectedBooking.status === "pending_review" && (
                <button
                  className="admin-primary-action"
                  type="button"
                  disabled={saving}
                  onClick={() => confirmBooking(selectedBooking)}
                >
                  Approve & reserve
                </button>
              )}
              {selectedBooking.status !== "cancelled" && (
                <button
                  className="admin-cancel-action"
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    if (
                      window.confirm(
                        `Cancel ${selectedBooking.id}? Its gear reservation will be released.`,
                      )
                    ) {
                      cancelBooking(selectedBooking);
                    }
                  }}
                >
                  Cancel booking
                </button>
              )}
              {selectedBooking.status === "pending_review" &&
                selectedBooking.payment.status === "pending" && (
                  <button
                    className="admin-delete-action"
                    type="button"
                    disabled={saving}
                    onClick={() => deletePendingBooking(selectedBooking)}
                  >
                    <Trash2 size={16} /> Delete request
                  </button>
                )}
            </div>
            <p className="admin-table-footnote">
              Approval checks availability before reserving gear. Only unpaid requests awaiting
              review can be permanently deleted.
            </p>
          </section>
        </div>
      )}
      {passwordDialogOpen && (
        <div
          className="admin-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPasswordDialogOpen(false);
          }}
        >
          <section
            className="admin-detail-dialog admin-password-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-password-title"
          >
            <div className="admin-detail-heading">
              <div>
                <p className="admin-eyebrow">Administrator security</p>
                <h2 id="admin-password-title">Update password</h2>
              </div>
              <button
                type="button"
                className="admin-close-button"
                aria-label="Close password update"
                onClick={() => setPasswordDialogOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            <form className="admin-password-form" onSubmit={updateCurrentAdminPassword}>
              <label>
                New password
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={passwordUpdateValue}
                  onChange={(event) => setPasswordUpdateValue(event.target.value)}
                />
              </label>
              <label>
                Confirm new password
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={passwordConfirmValue}
                  onChange={(event) => setPasswordConfirmValue(event.target.value)}
                />
              </label>
              <button className="admin-primary-action" type="submit" disabled={saving}>
                {saving ? "Updating…" : "Update password"}
              </button>
            </form>
          </section>
        </div>
      )}
      {showNewBooking && (
        <div
          className="admin-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowNewBooking(false);
          }}
        >
          <section
            className="admin-detail-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-booking-title"
          >
            <div className="admin-detail-heading">
              <div>
                <p className="admin-eyebrow">STAFF WORKFLOW</p>
                <h2 id="new-booking-title">Create a booking</h2>
              </div>
              <button
                type="button"
                className="admin-close-button"
                aria-label="Close new booking form"
                onClick={() => setShowNewBooking(false)}
              >
                <X size={18} />
              </button>
            </div>
            <form className="admin-new-booking-form" onSubmit={handleCreateBooking}>
              <label>
                Customer name
                <input name="name" required />
              </label>
              <label>
                Email
                <input name="email" type="email" required />
              </label>
              <label>
                Gear
                <select name="gearId">
                  {data.inventory
                    .filter((item) => item.bookable)
                    .map((item) => (
                      <option value={item.id} key={item.id}>
                        {item.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Quantity
                <input name="quantity" type="number" min="1" defaultValue="1" required />
              </label>
              <label>
                Drop-off date
                <input name="startDate" type="date" min={dateDays(0)} required />
              </label>
              <label>
                Return date
                <input name="endDate" type="date" min={dateDays(0)} required />
              </label>
              <label>
                Delivery / collection location
                <input name="location" required />
              </label>
              <button className="admin-primary-action" type="submit" disabled={saving}>
                Add booking request
              </button>
            </form>
            <p className="admin-table-footnote">
              New requests remain unconfirmed until approved. Payment is recorded separately.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
