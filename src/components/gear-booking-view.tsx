import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUpFromLine,
  Check,
  Minus,
  Plus,
  Trash2,
} from "lucide-react";
import { AccountLoginDialog, type AccountAccessMode } from "@/components/account-login-dialog";
import { PaypalCheckoutButtons } from "@/components/paypal-checkout-buttons";
import { usePublicGear } from "@/hooks/use-public-gear";
import { usePaymentMethods } from "@/hooks/use-payment-methods";
import { getSupabaseBrowserClient } from "@/lib/supabase-client";
import { capturePaypalOrder, createPaypalOrder } from "@/lib/paypal-checkout";
import { sendBookingEmail } from "@/lib/booking-email";
import type { PaymentMethodKey } from "@/lib/payment-methods";

type GearSelection = {
  quantity: number;
  dropoffDate: string;
  pickupDate: string;
};

type GuestDetails = {
  name: string;
  email: string;
  phone: string;
  dropoffMethod: "delivery" | "customer_pickup";
  pickupMethod: "staff_pickup" | "customer_dropoff";
  location: string;
  notes: string;
};

type PaypalRetry = {
  bookingReference: string;
  checkoutToken: string;
  orderId?: string;
  clientId?: string;
};
type StepIndex = 0 | 1 | 2;

const steps = ["Choose gear", "Your details", "Payment"];
const checkoutTokenKey = (reference: string) => `paypal-checkout:${reference}`;
const bookingEmailWarningKey = (reference: string) => `booking-email-warning:${reference}`;
const bookingEmailWarning =
  "The booking is saved, but the team email notification could not be sent. Please contact the team if you do not hear back.";

function getLocalDateValue(date: Date) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 10);
}

export function GearBookingView() {
  const {
    items,
    isLoading: isLoadingGear,
    error: gearError,
    refresh: refreshGear,
  } = usePublicGear();
  const {
    methods: paymentMethods,
    isLoading: isLoadingPaymentMethods,
    error: paymentMethodsError,
    refresh: refreshPaymentMethods,
  } = usePaymentMethods();
  const [selections, setSelections] = useState<Record<string, GearSelection>>({});
  const [guest, setGuest] = useState<GuestDetails>({
    name: "",
    email: "",
    phone: "",
    dropoffMethod: "delivery",
    pickupMethod: "staff_pickup",
    location: "",
    notes: "",
  });
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodKey>("paypal");
  const [step, setStep] = useState<StepIndex>(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [accountDialogOpen, setAccountDialogOpen] = useState(false);
  const [accountDialogMode, setAccountDialogMode] = useState<AccountAccessMode>("sign_in");
  const [paypalRetry, setPaypalRetry] = useState<PaypalRetry | null>(null);
  const [paypalReturned, setPaypalReturned] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const paypalMessageRef = useRef<HTMLDivElement>(null);
  const paypalReturnHandled = useRef(false);
  const today = getLocalDateValue(new Date());
  const selectedItems = items.flatMap((item) => {
    const selection = selections[item.title];
    return selection ? [{ item, ...selection }] : [];
  });
  const selectedPaymentMethod = paymentMethods.find((method) => method.method === paymentMethod);
  const needsLocation = guest.dropoffMethod === "delivery" || guest.pickupMethod === "staff_pickup";
  const hasUnpricedSelection = selectedItems.some(
    (selection) => selection.item.dailyRateUsd == null,
  );
  const estimatedTotal = selectedItems.reduce((total, selection) => {
    if (selection.item.dailyRateUsd == null) return total;
    const rentalDays = Math.max(
      1,
      Math.round(
        (new Date(`${selection.pickupDate}T12:00:00`).getTime() -
          new Date(`${selection.dropoffDate}T12:00:00`).getTime()) /
          86_400_000,
      ) + 1,
    );
    return total + (selection.item.dailyRateUsd ?? 0) * selection.quantity * rentalDays;
  }, 0);

  useEffect(() => {
    const firstMethod = paymentMethods[0];
    if (firstMethod && !paymentMethods.some((method) => method.method === paymentMethod)) {
      setPaymentMethod(firstMethod.method);
    }
  }, [paymentMethod, paymentMethods]);

  useEffect(() => {
    if (paypalRetry?.orderId) {
      paypalMessageRef.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    }
  }, [paypalRetry?.orderId]);

  useEffect(() => {
    if (paypalReturnHandled.current) return;
    const url = new URL(window.location.href);
    const status = url.searchParams.get("paypal");
    const reference = url.searchParams.get("booking");
    if (!status || !reference) return;
    paypalReturnHandled.current = true;
    setPaypalReturned(true);

    if (status === "cancelled") {
      const emailWarning = window.sessionStorage.getItem(bookingEmailWarningKey(reference));
      setNotice(
        `Payment was not completed for booking ${reference}. You can retry checkout.${
          emailWarning ? ` ${emailWarning}` : ""
        }`,
      );
      const checkoutToken = window.sessionStorage.getItem(checkoutTokenKey(reference));
      if (checkoutToken) {
        setPaypalRetry({ bookingReference: reference, checkoutToken });
      } else {
        setError(
          "This checkout cannot be restored. Please contact the team with your booking reference.",
        );
      }
      url.searchParams.delete("paypal");
      url.searchParams.delete("booking");
      window.history.replaceState({}, "", url);
      return;
    }
    if (status !== "return") return;

    const orderId = url.searchParams.get("token");
    const checkoutToken = window.sessionStorage.getItem(checkoutTokenKey(reference));
    if (!orderId || !checkoutToken) {
      setError("The payment could not be matched to your booking. Please contact the team.");
      return;
    }
    setPaypalRetry({ bookingReference: reference, checkoutToken, orderId });
    setIsSubmitting(true);
    void capturePaypalOrder({ data: { bookingReference: reference, checkoutToken, orderId } })
      .then(({ emailSent }) => {
        if (!emailSent) {
          window.sessionStorage.setItem(bookingEmailWarningKey(reference), bookingEmailWarning);
        }
        window.sessionStorage.removeItem(checkoutTokenKey(reference));
        const emailWarning = window.sessionStorage.getItem(bookingEmailWarningKey(reference));
        window.sessionStorage.removeItem(bookingEmailWarningKey(reference));
        setPaypalRetry(null);
        setNotice(
          `Payment received for booking ${reference}. Your request is confirmed after verified payment.${
            emailWarning ? ` ${emailWarning}` : ""
          }`,
        );
        url.searchParams.delete("paypal");
        url.searchParams.delete("booking");
        url.searchParams.delete("token");
        window.history.replaceState({}, "", url);
      })
      .catch((captureError: unknown) => {
        setError(
          captureError instanceof Error
            ? captureError.message
            : "The payment could not be verified. Please contact the team.",
        );
      })
      .finally(() => setIsSubmitting(false));
  }, []);

  function openAccountDialog(mode: AccountAccessMode) {
    setAccountDialogMode(mode);
    setAccountDialogOpen(true);
  }

  async function retryPaypalCheckout() {
    if (!paypalRetry || isSubmitting) return;
    setError("");
    setIsSubmitting(true);
    try {
      if (paypalRetry.orderId) {
        const capture = await capturePaypalOrder({
          data: {
            bookingReference: paypalRetry.bookingReference,
            checkoutToken: paypalRetry.checkoutToken,
            orderId: paypalRetry.orderId,
          },
        });
        if (!capture.emailSent) {
          window.sessionStorage.setItem(
            bookingEmailWarningKey(paypalRetry.bookingReference),
            bookingEmailWarning,
          );
        }
        window.sessionStorage.removeItem(checkoutTokenKey(paypalRetry.bookingReference));
        const emailWarning = window.sessionStorage.getItem(
          bookingEmailWarningKey(paypalRetry.bookingReference),
        );
        window.sessionStorage.removeItem(bookingEmailWarningKey(paypalRetry.bookingReference));
        setPaypalRetry(null);
        setNotice(
          `Payment received for booking ${paypalRetry.bookingReference}.${
            emailWarning ? ` ${emailWarning}` : ""
          }`,
        );
        return;
      }
      const checkout = await createPaypalOrder({ data: paypalRetry });
      setPaypalRetry({ ...paypalRetry, ...checkout });
    } catch (retryError: unknown) {
      setError(
        retryError instanceof Error
          ? retryError.message
          : "Online checkout could not be started. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  function addItem(title: string) {
    setError("");
    setNotice("");
    setSelections((current) => ({
      ...current,
      [title]: current[title] ?? { quantity: 1, dropoffDate: "", pickupDate: "" },
    }));
  }

  function updateSelection(title: string, updates: Partial<GearSelection>) {
    setError("");
    setNotice("");
    setSelections((current) => {
      const selection = current[title];
      return selection ? { ...current, [title]: { ...selection, ...updates } } : current;
    });
  }

  function changeQuantity(title: string, change: number) {
    setError("");
    setNotice("");
    setSelections((current) => {
      const selection = current[title];
      if (!selection) return current;

      const quantity = selection.quantity + change;
      if (quantity <= 0) {
        const next = { ...current };
        delete next[title];
        return next;
      }

      return { ...current, [title]: { ...selection, quantity } };
    });
  }

  function continueToNextStep() {
    setError("");
    setNotice("");

    if (step === 0) {
      if (selectedItems.length === 0) {
        setError("Choose at least one gear item to continue.");
        return;
      }

      const missingDates = selectedItems.some(
        (selection) => !selection.dropoffDate || !selection.pickupDate,
      );
      if (missingDates) {
        setError("Add a drop-off and pick-up date for each selected gear item.");
        return;
      }

      const invalidDates = selectedItems.some(
        (selection) =>
          selection.dropoffDate < today || selection.pickupDate < selection.dropoffDate,
      );
      if (invalidDates) {
        setError("Check the dates for each gear item. Pick-up cannot be before drop-off.");
        return;
      }
    }

    if (!formRef.current?.reportValidity()) return;
    setStep((current) => (current === 0 ? 1 : 2));
  }

  function goBack() {
    setError("");
    setNotice("");
    setStep((current) => (current === 2 ? 1 : 0));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;
    setError("");
    setNotice("");
    if (paypalRetry) {
      setError("This booking was already submitted. Retry PayPal checkout to continue.");
      return;
    }
    if (paymentMethod === "paypal" && hasUnpricedSelection) {
      setError(
        "PayPal checkout needs confirmed prices for every selected item. Choose payment at handoff or contact us for a quote.",
      );
      return;
    }
    if (isLoadingPaymentMethods || paymentMethodsError || !selectedPaymentMethod) {
      setError(
        paymentMethodsError ||
          "Payment options are still loading or unavailable. Refresh them before submitting.",
      );
      return;
    }
    setIsSubmitting(true);
    let paypalBookingReference: string | null = null;

    try {
      const payload = {
        type: "booking_request",
        name: guest.name,
        email: guest.email,
        phone: guest.phone,
        dropoffMethod: guest.dropoffMethod,
        pickupMethod: guest.pickupMethod,
        location: guest.location,
        notes: guest.notes,
        paymentMethod,
        items: selectedItems.map(({ item, quantity, dropoffDate, pickupDate }) => ({
          title: item.title,
          quantity,
          dropoffDate,
          pickupDate,
        })),
        website: "",
      };
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        setError("The booking service is not configured. Booking requests cannot be submitted.");
        return;
      }
      const { data, error: requestError } = await supabase.rpc(
        "create_booking_request_with_paypal_token",
        {
          p_request: payload,
        },
      );
      if (requestError) {
        setError(requestError.message);
        return;
      }
      const booking = Array.isArray(data) ? data[0] : null;
      if (paymentMethod === "paypal") {
        const reference = booking?.booking_reference;
        const checkoutToken = booking?.paypal_checkout_token;
        if (typeof reference !== "string" || typeof checkoutToken !== "string") {
          setError("Your booking was submitted, but online checkout could not be started.");
          return;
        }
        paypalBookingReference = reference;
        if (!(await sendBookingEmail({ data: { bookingReference: reference } }))) {
          window.sessionStorage.setItem(bookingEmailWarningKey(reference), bookingEmailWarning);
        }
        setPaypalRetry({ bookingReference: reference, checkoutToken });
        window.sessionStorage.setItem(checkoutTokenKey(reference), checkoutToken);
        const checkout = await createPaypalOrder({
          data: { bookingReference: reference, checkoutToken },
        });
        setPaypalRetry({ bookingReference: reference, checkoutToken, ...checkout });
        return;
      }
      const bookingReference =
        typeof booking?.booking_reference === "string" ? booking.booking_reference : null;
      const emailSent = bookingReference
        ? await sendBookingEmail({ data: { bookingReference } })
        : false;
      setNotice(
        `${
          booking?.booking_reference
            ? `Request ${booking.booking_reference} was submitted. It is not confirmed until staff approval or verified payment.`
            : "Your request was submitted. It is not confirmed until staff approval or verified payment."
        } ${
          paymentMethod === "bank_transfer"
            ? emailSent
              ? "Bank transfer details have been emailed to you. Staff will verify payment before approving the booking."
              : bookingEmailWarning
            : emailSent
              ? "The team has been notified by email."
              : bookingEmailWarning
        }`,
      );
    } catch (submitError: unknown) {
      setError(
        paypalBookingReference
          ? `Booking ${paypalBookingReference} was saved, but online checkout could not start. ${
              submitError instanceof Error
                ? submitError.message
                : "Please try PayPal checkout again."
            }`
          : submitError instanceof Error
            ? submitError.message
            : "The request could not be sent. Please check your connection and try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isLoadingGear) {
    return (
      <section className="gear-booking-section">
        <div className="container">
          <p className="gear-catalog-message" role="status">
            Loading available gear…
          </p>
        </div>
      </section>
    );
  }

  if (gearError) {
    return (
      <section className="gear-booking-section">
        <div className="container gear-catalog-message" role="alert">
          <p>{gearError}</p>
          <button className="button button-outline" type="button" onClick={refreshGear}>
            Try again
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="gear-booking-section">
      <div className="container">
        <div className="gear-booking-heading">
          <span className="eyebrow">Plan your island day</span>
          <h2>Book your gear</h2>
          <p>Choose your gear and dates, add your details, then select how you’d like to pay.</p>
        </div>
        {(paypalRetry || paypalReturned) && (
          <div className="paypal-return-message" ref={paypalMessageRef}>
            {notice && <p role="status">{notice}</p>}
            {error && (
              <p className="gear-request-message is-error" role="alert">
                {error}
              </p>
            )}
            {paypalRetry && (
              <>
                {paypalRetry.orderId && paypalRetry.clientId && (
                  <PaypalCheckoutButtons
                    key={`${paypalRetry.orderId}:${paypalRetry.clientId}`}
                    clientId={paypalRetry.clientId}
                    orderId={paypalRetry.orderId}
                    onApprove={async (orderId) => {
                      if (orderId !== paypalRetry.orderId) {
                        setError("The payment does not match this booking.");
                        return;
                      }
                      setError("");
                      setIsSubmitting(true);
                      try {
                        const result = await capturePaypalOrder({
                          data: {
                            bookingReference: paypalRetry.bookingReference,
                            checkoutToken: paypalRetry.checkoutToken,
                            orderId,
                          },
                        });
                        if (!result.emailSent) {
                          window.sessionStorage.setItem(
                            bookingEmailWarningKey(paypalRetry.bookingReference),
                            bookingEmailWarning,
                          );
                        }
                        window.sessionStorage.removeItem(
                          checkoutTokenKey(paypalRetry.bookingReference),
                        );
                        const emailWarning = window.sessionStorage.getItem(
                          bookingEmailWarningKey(paypalRetry.bookingReference),
                        );
                        window.sessionStorage.removeItem(
                          bookingEmailWarningKey(paypalRetry.bookingReference),
                        );
                        setPaypalRetry(null);
                        setNotice(
                          `Payment received for booking ${paypalRetry.bookingReference}. Your request is confirmed after verified payment.${
                            emailWarning ? ` ${emailWarning}` : ""
                          }`,
                        );
                      } catch (captureError: unknown) {
                        setPaypalRetry((current) => {
                          if (!current) return null;
                          const retry = { ...current };
                          delete retry.clientId;
                          return retry;
                        });
                        setError(
                          captureError instanceof Error
                            ? captureError.message
                            : "The payment could not be verified. Please contact the team.",
                        );
                      } finally {
                        setIsSubmitting(false);
                      }
                    }}
                  />
                )}
                {(!paypalRetry.clientId || !paypalRetry.orderId) && (
                  <button
                    className="button button-outline"
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => void retryPaypalCheckout()}
                  >
                    {isSubmitting
                      ? paypalRetry.orderId
                        ? "Verifying payment…"
                        : "Connecting to PayPal…"
                      : paypalRetry.orderId
                        ? "Verify PayPal payment again"
                        : "Retry PayPal checkout"}
                  </button>
                )}
              </>
            )}
          </div>
        )}

        <form className="gear-wizard" ref={formRef} onSubmit={handleSubmit}>
          <ol className="gear-wizard-progress" aria-label="Booking steps">
            {steps.map((label, index) => (
              <li
                key={label}
                className={index === step ? "is-current" : index < step ? "is-complete" : ""}
                aria-current={index === step ? "step" : undefined}
              >
                <span className="gear-wizard-step-number">
                  {index < step ? <Check size={16} aria-hidden="true" /> : `0${index + 1}`}
                </span>
                <span>{label}</span>
              </li>
            ))}
          </ol>

          {step === 0 && (
            <section className="gear-wizard-panel" aria-labelledby="gear-step-heading">
              <div className="gear-wizard-panel-heading">
                <span className="eyebrow">Step 1 of 3</span>
                <h2 id="gear-step-heading">Choose your gear</h2>
                <p>Add each item and set its own drop-off and pick-up dates.</p>
              </div>

              <div className="gear-booking-catalog" aria-label="Available rental gear">
                {items.map((item, index) => {
                  const selection = selections[item.title];
                  return (
                    <article
                      className={`gear-booking-card${selection ? " is-selected" : ""}`}
                      key={item.title}
                    >
                      <img src={item.image} alt={item.label} loading="lazy" />
                      <div className="gear-booking-card-copy">
                        <span className="gear-booking-number">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <h3>{item.title}</h3>
                        <p className="gear-booking-description">{item.description}</p>
                        <p>
                          {item.comingSoon
                            ? "Coming soon. Contact us for updates."
                            : item.dailyRateUsd == null
                              ? "Price confirmed with your booking."
                              : `$${item.dailyRateUsd} per item, per day`}
                        </p>
                        {!selection ? (
                          <button
                            className="gear-add-button"
                            type="button"
                            aria-label={
                              item.comingSoon
                                ? `${item.title} coming soon`
                                : `Add ${item.title} to booking`
                            }
                            disabled={item.comingSoon}
                            onClick={() => addItem(item.title)}
                          >
                            {item.comingSoon ? (
                              "Coming soon"
                            ) : (
                              <>
                                <Plus size={17} /> Add to booking
                              </>
                            )}
                          </button>
                        ) : (
                          <div
                            className="gear-quantity-control"
                            role="group"
                            aria-label={`${item.title} quantity`}
                          >
                            <button
                              type="button"
                              aria-label={`Decrease ${item.title} quantity`}
                              onClick={() => changeQuantity(item.title, -1)}
                            >
                              <Minus size={16} />
                            </button>
                            <span aria-live="polite">{selection.quantity}</span>
                            <button
                              type="button"
                              aria-label={`Increase ${item.title} quantity`}
                              onClick={() => changeQuantity(item.title, 1)}
                            >
                              <Plus size={16} />
                            </button>
                            <button
                              className="gear-remove-button"
                              type="button"
                              aria-label={`Remove ${item.title}`}
                              onClick={() => changeQuantity(item.title, -selection.quantity)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        )}
                      </div>
                      {selection && (
                        <div className="gear-item-dates">
                          <label className="gear-date-field">
                            <span className="gear-date-field-heading">
                              <span
                                className={`gear-date-icon${selection.dropoffDate ? " is-complete" : ""}`}
                                aria-hidden="true"
                              >
                                <ArrowDownToLine size={17} />
                              </span>
                              <span>Drop-off date</span>
                            </span>
                            <input
                              type="date"
                              aria-label={`${item.title} drop-off date`}
                              min={today}
                              required
                              value={selection.dropoffDate}
                              onChange={(event) =>
                                updateSelection(item.title, {
                                  dropoffDate: event.target.value,
                                })
                              }
                            />
                          </label>
                          <label className="gear-date-field">
                            <span className="gear-date-field-heading">
                              <span
                                className={`gear-date-icon${selection.pickupDate ? " is-complete" : ""}`}
                                aria-hidden="true"
                              >
                                <ArrowUpFromLine size={17} />
                              </span>
                              <span>Pick-up date</span>
                            </span>
                            <input
                              type="date"
                              aria-label={`${item.title} pick-up date`}
                              min={selection.dropoffDate || today}
                              required
                              value={selection.pickupDate}
                              onChange={(event) =>
                                updateSelection(item.title, {
                                  pickupDate: event.target.value,
                                })
                              }
                            />
                          </label>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>

              <div className="gear-wizard-actions">
                {error && (
                  <p className="gear-request-message is-error" role="alert">
                    {error}
                  </p>
                )}
                <button
                  className="button button-primary"
                  type="button"
                  onClick={continueToNextStep}
                >
                  Continue to your details <ArrowRight size={17} />
                </button>
              </div>
            </section>
          )}

          {step === 1 && (
            <section className="gear-wizard-panel" aria-labelledby="details-step-heading">
              <div className="gear-wizard-panel-heading">
                <span className="eyebrow">Step 2 of 3</span>
                <h2 id="details-step-heading">Your details</h2>
                <p>Tell us who to contact and how you’d like to receive and return your gear.</p>
              </div>

              <div className="gear-details-grid">
                <label>
                  Full name
                  <input
                    type="text"
                    name="name"
                    autoComplete="name"
                    required
                    value={guest.name}
                    onChange={(event) =>
                      setGuest((current) => ({
                        ...current,
                        name: event.target.value,
                      }))
                    }
                  />
                </label>
                <label>
                  Email address
                  <input
                    type="email"
                    name="email"
                    autoComplete="email"
                    required
                    value={guest.email}
                    onChange={(event) =>
                      setGuest((current) => ({
                        ...current,
                        email: event.target.value,
                      }))
                    }
                  />
                </label>
                <label>
                  Phone number <span>(optional)</span>
                  <input
                    type="tel"
                    name="phone"
                    autoComplete="tel"
                    value={guest.phone}
                    onChange={(event) =>
                      setGuest((current) => ({
                        ...current,
                        phone: event.target.value,
                      }))
                    }
                  />
                </label>
                <label>
                  Gear drop-off
                  <select
                    value={guest.dropoffMethod}
                    onChange={(event) => {
                      const method = event.currentTarget.value;
                      if (method === "delivery" || method === "customer_pickup") {
                        setGuest((current) => ({ ...current, dropoffMethod: method }));
                      }
                    }}
                  >
                    <option value="delivery">Deliver to my location</option>
                    <option value="customer_pickup">I’ll collect the gear</option>
                  </select>
                </label>
                <label>
                  Gear pick-up / return
                  <select
                    value={guest.pickupMethod}
                    onChange={(event) => {
                      const method = event.currentTarget.value;
                      if (method === "staff_pickup" || method === "customer_dropoff") {
                        setGuest((current) => ({ ...current, pickupMethod: method }));
                      }
                    }}
                  >
                    <option value="staff_pickup">Collect from my location</option>
                    <option value="customer_dropoff">I’ll return the gear</option>
                  </select>
                </label>
                <label className="gear-details-location">
                  {needsLocation ? "Delivery and collection address" : "Location notes"}{" "}
                  {!needsLocation && <span>(optional)</span>}
                  <input
                    type="text"
                    name="location"
                    autoComplete="street-address"
                    required={needsLocation}
                    value={guest.location}
                    onChange={(event) =>
                      setGuest((current) => ({
                        ...current,
                        location: event.target.value,
                      }))
                    }
                  />
                </label>
                <label className="gear-details-notes">
                  Notes <span>(optional)</span>
                  <textarea
                    rows={3}
                    value={guest.notes}
                    onChange={(event) =>
                      setGuest((current) => ({
                        ...current,
                        notes: event.target.value,
                      }))
                    }
                  />
                </label>
              </div>

              <section className="checkout-account-panel" aria-label="Client account access">
                <div>
                  <h3>Manage your bookings online</h3>
                  <p>
                    Sign in or create a client account to view bookings and rental schedules. You
                    can also continue as a guest.
                  </p>
                </div>
                <div className="checkout-account-actions">
                  <button
                    className="button button-outline"
                    type="button"
                    onClick={() => openAccountDialog("sign_in")}
                  >
                    Sign in
                  </button>
                  <button
                    className="button button-primary"
                    type="button"
                    onClick={() => openAccountDialog("create_account")}
                  >
                    Create account
                  </button>
                </div>
              </section>

              <div className="gear-wizard-actions">
                <button className="button button-outline" type="button" onClick={goBack}>
                  <ArrowLeft size={17} /> Back to gear
                </button>
                {error && (
                  <p className="gear-request-message is-error" role="alert">
                    {error}
                  </p>
                )}
                <button
                  className="button button-primary"
                  type="button"
                  onClick={continueToNextStep}
                >
                  Continue to payment <ArrowRight size={17} />
                </button>
              </div>
            </section>
          )}

          {step === 2 && (
            <section className="gear-wizard-panel" aria-labelledby="payment-step-heading">
              <div className="gear-wizard-panel-heading">
                <span className="eyebrow">Step 3 of 3</span>
                <h2 id="payment-step-heading">Payment</h2>
                <p>
                  Select a payment method. Rates and totals will be shown once rental pricing is
                  confirmed.
                </p>
              </div>

              {isLoadingPaymentMethods && <p role="status">Loading payment options…</p>}
              {paymentMethodsError && (
                <div className="payment-method-error" role="alert">
                  <span>{paymentMethodsError}</span>
                  <button
                    type="button"
                    className="button button-outline"
                    onClick={refreshPaymentMethods}
                  >
                    Try again
                  </button>
                </div>
              )}
              {!isLoadingPaymentMethods && !paymentMethodsError && paymentMethods.length === 0 && (
                <p className="payment-method-error" role="alert">
                  No payment methods are currently available. Please contact the team.
                </p>
              )}
              <div className="payment-methods" role="radiogroup" aria-label="Payment method">
                {paymentMethods.map((method) => (
                  <label
                    className={paymentMethod === method.method ? "is-selected" : ""}
                    key={method.method}
                  >
                    <input
                      type="radio"
                      name="paymentMethod"
                      value={method.method}
                      checked={paymentMethod === method.method}
                      onChange={() => setPaymentMethod(method.method)}
                    />
                    <span>
                      <strong>{method.displayName}</strong>
                      <small>{method.description}</small>
                    </span>
                  </label>
                ))}
              </div>

              <p className="payment-information">
                {paymentMethod === "paypal"
                  ? hasUnpricedSelection
                    ? "PayPal is available after all selected gear has a confirmed daily rate. Choose payment at handoff or contact us for a quote."
                    : "Pay with PayPal or an eligible debit/credit card through PayPal. A PayPal account may not be required for card payment. Your booking is confirmed only after payment is verified."
                  : paymentMethod === "bank_transfer"
                    ? "Your request will remain pending until staff verifies your bank transfer and approves the booking."
                    : "The team will record this payment at the handoff. No payment details are collected here."}
              </p>
              {selectedPaymentMethod?.method === "bank_transfer" && (
                <div className="bank-transfer-details">
                  <h3>Bank transfer details</h3>
                  <dl>
                    <div>
                      <dt>Bank</dt>
                      <dd>{selectedPaymentMethod.bankName}</dd>
                    </div>
                    <div>
                      <dt>Account name</dt>
                      <dd>{selectedPaymentMethod.accountName}</dd>
                    </div>
                    <div>
                      <dt>Account number</dt>
                      <dd>{selectedPaymentMethod.accountNumber}</dd>
                    </div>
                    {selectedPaymentMethod.branchName && (
                      <div>
                        <dt>Branch</dt>
                        <dd>{selectedPaymentMethod.branchName}</dd>
                      </div>
                    )}
                    {selectedPaymentMethod.swiftCode && (
                      <div>
                        <dt>SWIFT / BIC</dt>
                        <dd>{selectedPaymentMethod.swiftCode}</dd>
                      </div>
                    )}
                    {selectedPaymentMethod.bankInstructions && (
                      <div>
                        <dt>Instructions</dt>
                        <dd>{selectedPaymentMethod.bankInstructions}</dd>
                      </div>
                    )}
                  </dl>
                  <p>We’ll also email these details after you submit your request.</p>
                </div>
              )}
              <div className="booking-review">
                <h3>Booking summary</h3>
                <ul>
                  {selectedItems.map((selection) => (
                    <li key={selection.item.title}>
                      <strong>
                        {selection.item.title} × {selection.quantity}
                      </strong>
                      <span>
                        Drop-off {selection.dropoffDate} · Pick-up {selection.pickupDate}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="booking-review-note">
                  {hasUnpricedSelection
                    ? "Some selected gear needs a price quote. Staff will confirm your total."
                    : `Estimated gear total: $${estimatedTotal.toFixed(2)} USD`}
                </p>
                <p>
                  {guest.name} · {guest.email}
                </p>
                <p className="booking-review-note">
                  Final availability and pricing are confirmed before the reservation is completed.
                </p>
              </div>

              <div className="gear-wizard-actions">
                <button className="button button-outline" type="button" onClick={goBack}>
                  <ArrowLeft size={17} /> Back to details
                </button>
                {error && (
                  <p className="gear-request-message is-error" role="alert">
                    {error}
                  </p>
                )}
                {notice && (
                  <p className="gear-request-message" role="status">
                    {notice}
                  </p>
                )}
                <button
                  className="button button-primary"
                  type="submit"
                  disabled={isSubmitting || !!paypalRetry}
                >
                  {isSubmitting ? "Sending request…" : "Send booking request"}
                </button>
              </div>
            </section>
          )}
        </form>
        <AccountLoginDialog
          open={accountDialogOpen}
          initialMode={accountDialogMode}
          onOpenChange={setAccountDialogOpen}
        />
      </div>
    </section>
  );
}
