import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { sendBookingNotificationOnServer } from "@/lib/booking-email";

const checkoutSchema = z.object({
  bookingReference: z.string().min(1).max(32),
  checkoutToken: z.string().regex(/^[a-f0-9]{64}$/),
});

function getPaypalConfig() {
  const clientId = process.env["PAYPAL_CLIENT_ID"]?.trim();
  const clientSecret = process.env["PAYPAL_CLIENT_SECRET"]?.trim();
  const siteUrl = process.env["PUBLIC_SITE_URL"]?.trim();
  const environment = process.env["PAYPAL_ENVIRONMENT"] || "sandbox";
  if (!clientId || !clientSecret || !siteUrl) {
    const missingSettings = [
      ...(!clientId ? ["PAYPAL_CLIENT_ID"] : []),
      ...(!clientSecret ? ["PAYPAL_CLIENT_SECRET"] : []),
      ...(!siteUrl ? ["PUBLIC_SITE_URL"] : []),
    ];
    throw new Error(
      `PayPal checkout is not configured on the server. Missing: ${missingSettings.join(", ")}.`,
    );
  }
  if (environment !== "sandbox" && environment !== "live") {
    throw new Error("The online payment service is not configured correctly.");
  }
  return {
    clientId,
    clientSecret,
    siteUrl: siteUrl.replace(/\/+$/, ""),
    apiUrl:
      environment === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com",
  };
}

async function getServiceClient() {
  const url = process.env["SUPABASE_URL"];
  const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !serviceRoleKey) {
    throw new Error("Online payment is not available right now. Please contact the team.");
  }
  const { createClient } = await import("@supabase/supabase-js");
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function getAccessToken(config: ReturnType<typeof getPaypalConfig>) {
  const { Buffer } = await import("node:buffer");
  const response = await fetch(`${config.apiUrl}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  if (!response.ok) {
    throw new Error("The online payment service could not be reached. Please try again later.");
  }
  const result: unknown = await response.json();
  if (
    typeof result !== "object" ||
    result === null ||
    !("access_token" in result) ||
    typeof result.access_token !== "string"
  ) {
    throw new Error("The online payment service returned an invalid response.");
  }
  return result.access_token;
}

async function paypalRequest(
  url: string,
  accessToken: string,
  method: "GET" | "POST",
  payload?: Record<string, unknown>,
) {
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    ...(payload ? { body: JSON.stringify(payload) } : {}),
  });
  const result: unknown = await response.json();
  if (!response.ok) {
    throw new Error("The online payment could not be completed. Please try again.");
  }
  if (typeof result !== "object" || result === null) {
    throw new Error("The online payment service returned an invalid response.");
  }
  return result as Record<string, unknown>;
}

function getApprovalUrl(links: unknown) {
  if (!Array.isArray(links)) return null;
  const link = links.find(
    (entry): entry is Record<string, unknown> & { href: string } =>
      typeof entry === "object" &&
      entry !== null &&
      "rel" in entry &&
      (entry.rel === "approve" || entry.rel === "payer-action") &&
      "href" in entry &&
      typeof entry.href === "string",
  );
  return link?.href ?? null;
}

async function loadPendingBooking(reference: string, checkoutToken: string, allowPaid = false) {
  const supabase = await getServiceClient();
  const { data: booking, error } = await supabase
    .from("bookings")
    .select(
      "id, reference, status, payment_preference, payment_status, payment_method, paypal_order_id, booking_items(quantity, daily_rate_usd, dropoff_date, pickup_date)",
    )
    .eq("reference", reference)
    .maybeSingle();
  if (error) throw new Error(`Could not load the booking: ${error.message}`);
  if (
    !booking ||
    booking.status === "cancelled" ||
    booking.payment_preference !== "paypal" ||
    (booking.payment_status !== "pending" &&
      !(allowPaid && booking.payment_status === "paid" && booking.payment_method === "paypal"))
  ) {
    throw new Error("This booking is not available for online payment.");
  }

  const { data: session, error: sessionError } = await supabase
    .from("paypal_checkout_sessions")
    .select("token_hash")
    .eq("booking_id", booking.id)
    .maybeSingle();
  if (sessionError) throw new Error(`Could not verify the checkout: ${sessionError.message}`);
  const { createHash, timingSafeEqual } = await import("node:crypto");
  const { Buffer } = await import("node:buffer");
  const suppliedHash = createHash("sha256").update(checkoutToken).digest();
  const storedHash =
    session && typeof session.token_hash === "string"
      ? Buffer.from(session.token_hash, "hex")
      : Buffer.alloc(0);
  if (storedHash.length !== suppliedHash.length || !timingSafeEqual(storedHash, suppliedHash)) {
    throw new Error("This checkout link is not valid. Please submit your booking again.");
  }

  const items = booking.booking_items;
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("This booking has no items to pay for.");
  }
  const amount = items.reduce((total, item) => {
    const quantity = Number(item.quantity);
    const rate = Number(item.daily_rate_usd);
    const dropoff = Date.parse(`${item.dropoff_date}T00:00:00Z`);
    const pickup = Date.parse(`${item.pickup_date}T00:00:00Z`);
    if (
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      !Number.isFinite(rate) ||
      rate <= 0 ||
      !Number.isFinite(dropoff) ||
      !Number.isFinite(pickup) ||
      pickup < dropoff
    ) {
      throw new Error("This booking does not have a valid online payment total.");
    }
    return total + quantity * rate * (Math.round((pickup - dropoff) / 86_400_000) + 1);
  }, 0);
  const roundedAmount = Math.round(amount * 100) / 100;
  if (!Number.isFinite(roundedAmount) || roundedAmount <= 0) {
    throw new Error("This booking does not have a valid online payment total.");
  }
  return { supabase, booking, amount: roundedAmount };
}

export const createPaypalOrder = createServerFn({ method: "POST" })
  .validator(checkoutSchema)
  .handler(async ({ data }) => {
    const config = getPaypalConfig();
    const { supabase, booking, amount } = await loadPendingBooking(
      data.bookingReference,
      data.checkoutToken,
    );
    if (booking.paypal_order_id) {
      const accessToken = await getAccessToken(config);
      const existingOrder = await paypalRequest(
        `${config.apiUrl}/v2/checkout/orders/${encodeURIComponent(booking.paypal_order_id)}`,
        accessToken,
        "GET",
      );
      const existingApprovalUrl = getApprovalUrl(existingOrder["links"]);
      if (existingOrder["status"] === "VOIDED") {
        const { data: cleared, error } = await supabase
          .from("bookings")
          .update({ paypal_order_id: null })
          .eq("id", booking.id)
          .eq("paypal_order_id", booking.paypal_order_id)
          .eq("payment_status", "pending")
          .select("id")
          .maybeSingle();
        if (error) throw new Error(`Could not restart the online payment: ${error.message}`);
        if (!cleared) throw new Error("The online payment could not be restarted.");
      } else if (existingApprovalUrl && existingOrder["status"] !== "COMPLETED") {
        return { approvalUrl: existingApprovalUrl };
      } else {
        throw new Error("An online payment is already in progress for this booking.");
      }
    }

    const accessToken = await getAccessToken(config);
    const order = await paypalRequest(`${config.apiUrl}/v2/checkout/orders`, accessToken, "POST", {
      intent: "CAPTURE",
      purchase_units: [
        {
          reference_id: booking.reference,
          custom_id: booking.reference,
          amount: { currency_code: "USD", value: amount.toFixed(2) },
        },
      ],
      application_context: {
        return_url: `${config.siteUrl}/rental-gear?paypal=return&booking=${encodeURIComponent(booking.reference)}`,
        cancel_url: `${config.siteUrl}/rental-gear?paypal=cancelled&booking=${encodeURIComponent(booking.reference)}`,
      },
    });
    const approvalUrl = getApprovalUrl(order["links"]);
    const orderId = order["id"];
    if (!approvalUrl || typeof orderId !== "string") {
      throw new Error("The online payment service did not provide a checkout link.");
    }

    const { data: attached, error: attachError } = await supabase
      .from("bookings")
      .update({ paypal_order_id: orderId })
      .eq("id", booking.id)
      .is("paypal_order_id", null)
      .eq("payment_status", "pending")
      .select("id")
      .maybeSingle();
    if (attachError)
      throw new Error(`Could not attach the payment to this booking: ${attachError.message}`);
    if (!attached) throw new Error("An online payment is already in progress for this booking.");
    return { approvalUrl };
  });

export const capturePaypalOrder = createServerFn({ method: "POST" })
  .validator(checkoutSchema.extend({ orderId: z.string().min(1).max(128) }))
  .handler(async ({ data }) => {
    const config = getPaypalConfig();
    const { supabase, booking, amount } = await loadPendingBooking(
      data.bookingReference,
      data.checkoutToken,
      true,
    );
    if (booking.paypal_order_id !== data.orderId) {
      throw new Error("The payment does not match this booking.");
    }

    const accessToken = await getAccessToken(config);
    let order = await paypalRequest(
      `${config.apiUrl}/v2/checkout/orders/${encodeURIComponent(data.orderId)}`,
      accessToken,
      "GET",
    );
    if (order["status"] !== "COMPLETED") {
      order = await paypalRequest(
        `${config.apiUrl}/v2/checkout/orders/${encodeURIComponent(data.orderId)}/capture`,
        accessToken,
        "POST",
      );
    }
    if (order["status"] !== "COMPLETED" || order["id"] !== data.orderId) {
      throw new Error("PayPal has not confirmed this payment.");
    }

    const units = order["purchase_units"];
    const unit =
      Array.isArray(units) && units.length === 1 && typeof units[0] === "object"
        ? (units[0] as Record<string, unknown>)
        : null;
    const payments = unit?.["payments"];
    const captures =
      typeof payments === "object" && payments !== null && "captures" in payments
        ? payments.captures
        : null;
    const capture =
      Array.isArray(captures) && captures.length === 1 && typeof captures[0] === "object"
        ? (captures[0] as Record<string, unknown>)
        : null;
    const captureAmount = capture?.["amount"];
    const value =
      typeof captureAmount === "object" && captureAmount !== null && "value" in captureAmount
        ? Number(captureAmount.value)
        : NaN;
    const currency =
      typeof captureAmount === "object" &&
      captureAmount !== null &&
      "currency_code" in captureAmount
        ? captureAmount.currency_code
        : null;
    if (
      unit?.["reference_id"] !== booking.reference ||
      capture?.["status"] !== "COMPLETED" ||
      typeof capture?.["id"] !== "string" ||
      currency !== "USD" ||
      !Number.isFinite(value) ||
      Math.round(value * 100) !== Math.round(amount * 100)
    ) {
      throw new Error("The verified payment does not match this booking total.");
    }

    const { error } = await supabase.rpc("confirm_verified_paypal_payment", {
      p_booking_reference: booking.reference,
      p_order_id: data.orderId,
      p_capture_id: capture["id"],
      p_amount: value,
      p_currency: currency,
    });
    if (error) throw new Error(`Payment was received but could not be recorded: ${error.message}`);
    const emailSent = await sendBookingNotificationOnServer(booking.reference, "payment_received");
    return { bookingReference: booking.reference, emailSent };
  });
