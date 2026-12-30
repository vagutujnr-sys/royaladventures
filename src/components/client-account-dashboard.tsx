import { useCallback, useEffect, useState } from "react";
import {
  CalendarDays,
  CreditCard,
  Home,
  LogOut,
  Bell,
  PackageCheck,
  RefreshCw,
  ShoppingBag,
  UserRound,
} from "lucide-react";
import { AccountLoginDialog } from "@/components/account-login-dialog";
import { getSupabaseBrowserClient } from "@/lib/supabase-client";
import { usePublicGear } from "@/hooks/use-public-gear";
import { GearBookingView } from "@/components/gear-booking-view";
import logo from "@/assets/logo.png";

type BookingRow = {
  id: string;
  reference: string;
  status: string;
  payment_status: string;
  payment_method: string | null;
  payment_amount: number | null;
  payment_currency: string | null;
  payment_preference: string;
  created_at: string;
  location: string;
  dropoff_method: string;
  pickup_method: string;
  booking_items: Array<{
    quantity: number;
    dropoff_date: string;
    pickup_date: string;
    dropoff_scheduled_at: string | null;
    dropoff_status: string;
    dropoff_location: string;
    pickup_scheduled_at: string | null;
    pickup_status: string;
    pickup_location: string;
    gear_inventory: { name: string } | null;
  }>;
};

const statusLabels: Record<string, string> = {
  pending_review: "Pending review",
  confirmed: "Confirmed",
  in_progress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

function showClientBrowserNotification(title: string, body: string) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const notification = new Notification(title, {
    body,
    icon: "/logo.png",
    tag: "royal-adventures-client",
  });
  notification.onclick = () => {
    window.focus();
    notification.close();
  };
}

function formatDate(value: string) {
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(
        date,
      );
}

function formatDateTime(value: string | null) {
  if (!value) return "To be scheduled";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(date);
}

export function ClientAccountDashboard() {
  const supabase = getSupabaseBrowserClient();
  const [email, setEmail] = useState("");
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [loginOpen, setLoginOpen] = useState(false);
  const [mobileSection, setMobileSection] = useState<
    "home" | "bookings" | "schedule" | "payments"
  >("home");
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const { items: gearItems, isLoading: gearLoading, error: gearError } = usePublicGear();
  const [bookingOpen, setBookingOpen] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | "unsupported"
  >("unsupported");

  const loadBookings = useCallback(async () => {
    if (!supabase) {
      setError("Account services are unavailable right now.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();
    if (sessionError || !session) {
      setLoading(false);
      setLoginOpen(true);
      return;
    }
    setEmail(session.user.email ?? "");
    const { data, error: bookingsError } = await supabase
      .from("bookings")
      .select(
        "id, reference, status, payment_status, payment_method, payment_amount, payment_currency, payment_preference, created_at, location, dropoff_method, pickup_method, booking_items(quantity, dropoff_date, pickup_date, dropoff_scheduled_at, dropoff_status, dropoff_location, pickup_scheduled_at, pickup_status, pickup_location, gear_inventory(name))",
      )
      .order("created_at", { ascending: false });
    if (bookingsError) {
      setError(bookingsError.message);
    } else {
      setBookings((data ?? []) as BookingRow[]);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    void loadBookings();
  }, [loadBookings]);

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => {
      setIsAuthenticated(Boolean(data.session));
    });
  }, [supabase]);

  useEffect(() => {
    setNotificationPermission(
      "Notification" in window ? Notification.permission : "unsupported",
    );
  }, []);

  async function enableClientNotifications() {
    if (!("Notification" in window)) {
      setError("Browser notifications are not supported here.");
      return;
    }
    const permission = await Notification.requestPermission();
    setNotificationPermission(permission);
    if (permission === "granted") {
      showClientBrowserNotification(
        "Notifications enabled",
        "We will notify you about booking and payment updates.",
      );
    }
  }

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    void navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((registration) => registration.update())
      .catch((error: unknown) => {
        console.error("Could not register the Adventures Cayman service worker:", error);
      });
  }, []);

  useEffect(() => {
    if (!supabase || !email) return;
    const channel = supabase
      .channel(`client-booking-events-${email}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "bookings",
          filter: `customer_email=eq.${email}`,
        },
        (payload) => {
          const current = payload.new as {
            reference?: string;
            status?: string;
            payment_status?: string;
          };
          const previous = bookings.find((booking) => booking.id === payload.old.id);
          let title = "";
          let body = "";
          if (previous && previous.status !== current.status && current.status === "confirmed") {
            title = "Booking confirmed";
            body = `${current.reference ?? "Your booking"} was approved and reserved.`;
          } else if (
            previous &&
            previous.payment_status !== current.payment_status &&
            current.payment_status === "paid"
          ) {
            title = "Payment received";
            body = `${current.reference ?? "Your booking"} payment was received.`;
          } else if (
            previous &&
            previous.status !== current.status &&
            current.status === "cancelled"
          ) {
            title = "Booking cancelled";
            body = `${current.reference ?? "Your booking"} was cancelled.`;
          }
          if (!title) return;
          showClientBrowserNotification(title, body);
          void loadBookings();
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [bookings, email, loadBookings, supabase]);

  async function signOut() {
    await supabase?.auth.signOut();
    window.location.assign("/");
  }

  const pendingPayments = bookings.filter((booking) => booking.payment_status === "pending").length;
  const completePayments = bookings.filter((booking) => booking.payment_status === "paid").length;
  const schedule = bookings.flatMap((booking) =>
    booking.booking_items.map((item) => ({
      booking,
      item,
    })),
  );

  return (
    <div className="client-account-page mobile-account-app">
      <header
        className="client-mobile-appbar"
        hidden={!isAuthenticated}
        aria-hidden={!isAuthenticated}
      >
        <a href="/" aria-label="Royal Adventures Cayman home">
          <img src={logo} alt="Royal Adventures Cayman" />
        </a>
        <div className="client-mobile-appbar-actions">
          <button
            type="button"
            aria-label={
              notificationPermission === "granted"
                ? "Client notifications enabled"
                : "Enable client notifications"
            }
            onClick={() => void enableClientNotifications()}
          >
            <Bell size={20} />
          </button>
          <button
            type="button"
            aria-label="Open account menu"
            aria-expanded={accountMenuOpen}
            onClick={() => setAccountMenuOpen((open) => !open)}
          >
            <UserRound size={20} />
          </button>
        </div>
      </header>
      {accountMenuOpen && (
        <div className="client-account-menu">
          <span>{email || "Signed-in customer"}</span>
          <button type="button" onClick={() => void loadBookings()}>
            <RefreshCw size={16} /> Refresh
          </button>
          <button type="button" onClick={() => void signOut()}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      )}
      <section className="client-account-hero">
        <span className="eyebrow">Royal Adventures Cayman</span>
        <h1>My bookings</h1>
        <p>Manage your rentals, delivery and collection schedule, and payment status.</p>
        {email && (
          <div className="client-account-user">
            <UserRound size={18} />
            <span>{email}</span>
          </div>
        )}
        <div className="client-account-actions">
          <button
            className="button button-outline"
            type="button"
            onClick={() => void loadBookings()}
          >
            <RefreshCw size={16} /> Refresh
          </button>
          <button className="button button-outline" type="button" onClick={() => void signOut()}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </section>

      <AccountLoginDialog open={loginOpen} onOpenChange={setLoginOpen} />

      {loading && <p role="status">Loading your bookings…</p>}
      {error && (
        <p className="client-account-error" role="alert">
          {error}
        </p>
      )}

      {!loading && !error && (
        <>
          <section className="client-account-stats" aria-label="Booking summary">
            <div>
              <PackageCheck size={22} />
              <strong>{bookings.length}</strong>
              <span>Total bookings</span>
            </div>
            <div>
              <CreditCard size={22} />
              <strong>{pendingPayments}</strong>
              <span>Pending payments</span>
            </div>
            <div>
              <CreditCard size={22} />
              <strong>{completePayments}</strong>
              <span>Completed payments</span>
            </div>
          </section>

          <section
            className="client-account-section client-mobile-bookings"
            data-mobile-section="bookings"
            hidden={mobileSection !== "home" && mobileSection !== "bookings"}
          >
            <div className="client-account-section-heading">
              <ShoppingBag size={22} />
              <div>
                <h2>Bookings</h2>
                <p>Browse available gear and choose items for your island booking.</p>
              </div>
            </div>
            {gearLoading ? (
              <p role="status">Loading available gear…</p>
            ) : gearError ? (
              <p role="alert">{gearError}</p>
            ) : gearItems.length === 0 ? (
              <p>No rental gear is currently available.</p>
            ) : (
              <div className="client-mobile-gear-grid">
                {gearItems.map((item) => (
                  <article key={item.id}>
                    <img src={item.image} alt={item.label} loading="lazy" />
                    <div>
                      <h3>{item.title}</h3>
                      <p>{item.description}</p>
                      <button
                        type="button"
                        className="button button-primary"
                        onClick={() => setBookingOpen(true)}
                      >
                        Book gear
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section
            className="client-account-section"
            data-mobile-section="schedule"
            hidden={mobileSection !== "home" && mobileSection !== "schedule"}
          >
            <div className="client-account-section-heading">
              <CalendarDays size={22} />
              <div>
                <h2>Delivery & collection schedule</h2>
                <p>Dates and locations for the gear attached to your bookings.</p>
              </div>
            </div>
            {schedule.length === 0 ? (
              <p>No rental schedule is available yet.</p>
            ) : (
              <div className="client-schedule-list">
                {schedule.map(({ booking, item }, index) => (
                  <article key={`${booking.id}-${index}`}>
                    <div>
                      <strong>
                        {item.gear_inventory?.name ?? "Rental gear"} × {item.quantity}
                      </strong>
                      <span>{booking.reference}</span>
                    </div>
                    <dl>
                      <div>
                        <dt>Rental dates</dt>
                        <dd>
                          {formatDate(item.dropoff_date)} – {formatDate(item.pickup_date)}
                        </dd>
                      </div>
                      <div>
                        <dt>Drop-off</dt>
                        <dd>
                          {formatDateTime(item.dropoff_scheduled_at)} · {item.dropoff_status}
                        </dd>
                        {item.dropoff_location && <dd>{item.dropoff_location}</dd>}
                      </div>
                      <div>
                        <dt>Collection</dt>
                        <dd>
                          {formatDateTime(item.pickup_scheduled_at)} · {item.pickup_status}
                        </dd>
                        {item.pickup_location && <dd>{item.pickup_location}</dd>}
                      </div>
                    </dl>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section
            className="client-account-section"
            data-mobile-section="payments"
            hidden={mobileSection !== "home" && mobileSection !== "payments"}
          >
            <div className="client-account-section-heading">
              <PackageCheck size={22} />
              <div>
                <h2>My bookings</h2>
                <p>Track approval, fulfillment and payment status.</p>
              </div>
            </div>
            {bookings.length === 0 ? (
              <p>You do not have any bookings yet.</p>
            ) : (
              <div className="client-booking-list">
                {bookings.map((booking) => (
                  <article key={booking.id}>
                    <div className="client-booking-heading">
                      <div>
                        <strong>{booking.reference}</strong>
                        <span>Submitted {formatDate(booking.created_at.slice(0, 10))}</span>
                      </div>
                      <span className={`client-status status-${booking.status}`}>
                        {statusLabels[booking.status] ?? booking.status}
                      </span>
                    </div>
                    <dl>
                      <div>
                        <dt>Payment</dt>
                        <dd>
                          {booking.payment_status === "paid" ? "Complete" : "Pending"} ·{" "}
                          {booking.payment_method ?? booking.payment_preference}
                          {booking.payment_amount !== null &&
                            ` · ${booking.payment_currency ?? "USD"} ${Number(booking.payment_amount).toFixed(2)}`}
                        </dd>
                      </div>
                      <div>
                        <dt>Location</dt>
                        <dd>{booking.location || "Not provided"}</dd>
                      </div>
                    </dl>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
      <nav className="mobile-account-nav" aria-label="Client account navigation">
        <button
          type="button"
          aria-current={mobileSection === "home" ? "page" : undefined}
          onClick={() => setMobileSection("home")}
        >
          <Home size={20} />
          <span>Home</span>
        </button>
        <button
          type="button"
          aria-current={mobileSection === "schedule" ? "page" : undefined}
          onClick={() => setMobileSection("schedule")}
        >
          <CalendarDays size={20} />
          <span>Schedule</span>
        </button>
        <button
          type="button"
          aria-current={mobileSection === "bookings" ? "page" : undefined}
          onClick={() => setMobileSection("bookings")}
        >
          <ShoppingBag size={20} />
          <span>Bookings</span>
        </button>
        <button
          type="button"
          aria-current={mobileSection === "payments" ? "page" : undefined}
          onClick={() => setMobileSection("payments")}
        >
          <CreditCard size={20} />
          <span>Payments</span>
        </button>
        <button type="button" onClick={() => void signOut()}>
          <LogOut size={20} />
          <span>Sign out</span>
        </button>
      </nav>
      {bookingOpen && (
        <div
          className="client-mobile-booking-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Book gear"
        >
          <div className="client-mobile-booking-sheet">
            <div className="client-mobile-booking-sheet-header">
              <div>
                <span className="eyebrow">Adventures Cayman</span>
                <h2>Book your gear</h2>
              </div>
              <button type="button" aria-label="Close booking" onClick={() => setBookingOpen(false)}>
                ×
              </button>
            </div>
            <GearBookingView />
          </div>
        </div>
      )}
    </div>
  );
}
