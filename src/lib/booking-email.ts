import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { z } from "zod";

const OPERATIONS_EMAIL = "adventures@royaladventurescayman.com";
const LOGO_URL = "https://royaladventurescayman.com/logo.png";
const bookingReferenceSchema = z.string().regex(/^RA-[A-F0-9]{8}$/);
const notificationEventSchema = z.enum([
  "booking_request",
  "booking_confirmed",
  "payment_received",
  "booking_cancelled",
]);

const savedBookingSchema = z.object({
  reference: bookingReferenceSchema,
  source: z.string(),
  status: z.string(),
  payment_status: z.string(),
  payment_method: z.string().nullable(),
  payment_amount: z.coerce.number().nullable(),
  payment_currency: z.string().nullable(),
  customer_name: z.string(),
  customer_email: z.string().email(),
  customer_phone: z.string(),
  dropoff_method: z.enum(["delivery", "customer_pickup"]),
  pickup_method: z.enum(["staff_pickup", "customer_dropoff"]),
  location: z.string(),
  notes: z.string(),
  payment_preference: z.enum(["paypal", "cash", "card_in_person", "bank_transfer"]),
  created_at: z.string(),
  booking_items: z.array(
    z.object({
      quantity: z.number().int().positive(),
      dropoff_date: z.string(),
      pickup_date: z.string(),
      gear_inventory: z.object({ name: z.string() }).nullable(),
    }),
  ),
});

const bankDetailsSchema = z.object({
  bank_name: z.string(),
  account_name: z.string(),
  account_number: z.string(),
  branch_name: z.string(),
  swift_code: z.string(),
  bank_instructions: z.string(),
});

type EmailDetails = Array<[string, string]>;

async function getServiceClient() {
  const url = process.env["SUPABASE_URL"];
  const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !serviceRoleKey)
    throw new Error("Booking email requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");

  const payloadSegment = serviceRoleKey.split(".")[1];
  if (payloadSegment) {
    try {
      const payload = JSON.parse(
        Buffer.from(payloadSegment.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"),
      ) as { role?: string };
      if (payload.role !== "service_role") {
        throw new Error("SUPABASE_SERVICE_ROLE_KEY is not a Supabase service-role key.");
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes("service-role")) throw error;
    }
  }

  const { createClient } = await import("@supabase/supabase-js");
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function requireAdminAccess(accessToken: string) {
  const supabase = await getServiceClient();
  const { data: userData, error: userError } = await supabase.auth.getUser(accessToken);
  if (userError || !userData.user) {
    throw new Error("Your administrator session could not be verified. Sign in again.");
  }

  const { data: adminEntry, error: adminError } = await supabase
    .from("admin_users")
    .select("user_id")
    .eq("user_id", userData.user.id)
    .maybeSingle();
  if (adminError) throw new Error(`Could not verify admin access: ${adminError.message}`);
  if (!adminEntry) throw new Error("Admin access is required to send this booking notification.");
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };
    return entities[character] ?? character;
  });
}

function buildHtmlEmail(heading: string, intro: string, details: EmailDetails, footer: string) {
  const rows = details
    .map(
      ([label, value]) =>
        `<tr><th align="left" style="padding:12px 14px;border-bottom:1px solid #e5e7eb;color:#16324f;font-size:14px;vertical-align:top;">${escapeHtml(label)}</th><td style="padding:12px 14px;border-bottom:1px solid #e5e7eb;color:#374151;font-size:14px;line-height:1.5;vertical-align:top;word-break:break-word;">${escapeHtml(value).replace(/\n/g, "<br>")}</td></tr>`,
    )
    .join("");

  return `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>${escapeHtml(heading)}</title></head><body style="margin:0;padding:24px 12px;background:#f3f6f8;font-family:Arial,Helvetica,sans-serif;color:#374151;"><div style="display:none;max-height:0;overflow:hidden;opacity:0;">Royal Adventures Cayman booking update</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;"><tr><td align="center"><table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;border-collapse:collapse;background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 8px 24px rgba(11,41,66,0.12);"><tr><td align="center" style="padding:22px 24px;background:#0b2942;"><a href="https://royaladventurescayman.com" style="display:inline-block;text-decoration:none;"><img src="${LOGO_URL}" alt="Royal Adventures Cayman" width="180" style="display:block;width:180px;max-width:100%;height:auto;border:0;"></a></td></tr><tr><td style="padding:30px 24px 10px;"><div style="height:4px;width:52px;margin-bottom:18px;border-radius:999px;background:#087e8b;"></div><h1 style="margin:0 0 12px;color:#0b2942;font-size:26px;line-height:1.25;">${escapeHtml(heading)}</h1><p style="margin:0;font-size:15px;line-height:1.7;">${escapeHtml(intro)}</p></td></tr><tr><td style="padding:14px 24px 22px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border:1px solid #dbe4ea;border-radius:10px;overflow:hidden;">${rows}</table></td></tr><tr><td style="padding:0 24px 28px;font-size:14px;line-height:1.7;"><p style="margin:0 0 18px;">${escapeHtml(footer)}</p><a href="https://royaladventurescayman.com" style="display:inline-block;padding:11px 16px;border-radius:8px;background:#087e8b;color:#ffffff;font-weight:bold;text-decoration:none;">Visit Royal Adventures Cayman</a></td></tr><tr><td align="center" style="padding:18px 24px;background:#eaf2f4;color:#536b78;font-size:12px;line-height:1.5;"><strong style="color:#0b2942;">Royal Adventures Cayman</strong><br>Grand Cayman, Cayman Islands</td></tr></table></td></tr></table></body></html>`;
}

async function sendResendEmail(
  bookingReference: string,
  kind: "customer" | "operations",
  event: z.infer<typeof notificationEventSchema>,
  recipient: string,
  replyTo: string,
  subject: string,
  html: string,
): Promise<void> {
  const apiKey = process.env["RESEND_API_KEY"]?.trim();
  const from = process.env["RESEND_FROM_EMAIL"]?.trim();
  if (!apiKey || !from) {
    throw new Error("RESEND_API_KEY and RESEND_FROM_EMAIL must be configured on the server.");
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: recipient,
      reply_to: replyTo,
      subject,
      html,
      tags: [
        { name: "booking_reference", value: bookingReference },
        { name: "event", value: event },
        { name: "recipient_type", value: kind },
      ],
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const responseBody = await response.text();
  let result: unknown = null;
  if (responseBody !== "") {
    try {
      result = JSON.parse(responseBody);
    } catch {
      result = null;
    }
  }
  if (!response.ok) {
    const detail =
      typeof result === "object" &&
      result !== null &&
      "message" in result &&
      typeof result.message === "string"
        ? result.message
        : response.statusText || "The provider returned an unreadable error response.";
    throw new Error(
      `Resend rejected the ${kind} booking email (HTTP ${response.status}): ${detail}`,
    );
  }
  if (
    typeof result !== "object" ||
    result === null ||
    !("id" in result) ||
    typeof result.id !== "string"
  ) {
    throw new Error("Resend returned an invalid email response.");
  }
}

async function sendBookingNotifications(
  bookingReference: string,
  event: z.infer<typeof notificationEventSchema>,
) {
  const supabase = await getServiceClient();
  const { data, error } = await supabase
    .from("bookings")
    .select(
      "reference, source, status, payment_status, payment_method, payment_amount, payment_currency, customer_name, customer_email, customer_phone, dropoff_method, pickup_method, location, notes, payment_preference, created_at, booking_items(quantity, dropoff_date, pickup_date, gear_inventory(name))",
    )
    .eq("reference", bookingReference)
    .maybeSingle();
  if (error) throw new Error(`Could not load booking for email: ${error.message}`);

  const booking = savedBookingSchema.parse(data);
  if (event === "booking_request") {
    const bookingAge = Date.now() - Date.parse(booking.created_at);
    if (
      !["website", "admin"].includes(booking.source) ||
      booking.status !== "pending_review" ||
      booking.payment_status !== "pending" ||
      !Number.isFinite(bookingAge) ||
      bookingAge < -60_000 ||
      bookingAge > 15 * 60_000
    ) {
      throw new Error("Booking is not eligible for a new-request notification.");
    }
  } else if (event === "booking_confirmed") {
    if (booking.status !== "confirmed" || booking.payment_status === "paid") {
      throw new Error("Booking is not eligible for a confirmation notification.");
    }
  } else if (event === "payment_received") {
    if (booking.payment_status !== "paid") {
      throw new Error("Booking has no verified payment to notify about.");
    }
  } else if (booking.status !== "cancelled") {
    throw new Error("Booking is not cancelled.");
  }
  if (booking.booking_items.length === 0) {
    throw new Error("Booking has no gear items to include in the email.");
  }

  const dropoffLabels = {
    delivery: "Delivery to customer location",
    customer_pickup: "Customer collects gear",
  };
  const pickupLabels = {
    staff_pickup: "Team collects gear",
    customer_dropoff: "Customer returns gear",
  };
  const paymentLabels = {
    paypal: "PayPal",
    cash: "Cash at handoff",
    card_in_person: "Card at handoff",
    bank_transfer: "Bank transfer",
  };
  const gearLines = booking.booking_items.map((item) => {
    if (!item.gear_inventory) {
      throw new Error("Booking item has no matching gear inventory record.");
    }
    return `${item.gear_inventory.name} x ${item.quantity} | Drop-off: ${item.dropoff_date} | Pick-up: ${item.pickup_date}`;
  });

  const details: EmailDetails = [
    ["Booking reference", booking.reference],
    ["Customer", booking.customer_name],
    ["Email", booking.customer_email],
    ["Mobile", booking.customer_phone || "Not provided"],
    ["Gear drop-off", dropoffLabels[booking.dropoff_method]],
    ["Gear return", pickupLabels[booking.pickup_method]],
    ["Address / location", booking.location || "Not provided"],
    ["Payment preference", paymentLabels[booking.payment_preference]],
    ["Requested gear", gearLines.join("\n")],
    ["Customer notes", booking.notes || "None"],
  ];

  if (booking.payment_preference === "bank_transfer") {
    const { data: rawBankDetails, error: bankDetailsError } = await supabase
      .from("payment_method_settings")
      .select("bank_name, account_name, account_number, branch_name, swift_code, bank_instructions")
      .eq("method", "bank_transfer")
      .maybeSingle();
    if (bankDetailsError) {
      throw new Error(
        `Could not load bank transfer details for email: ${bankDetailsError.message}`,
      );
    }
    const bankDetails = bankDetailsSchema.parse(rawBankDetails);
    const transferLines = [
      `Bank: ${bankDetails.bank_name}`,
      `Account name: ${bankDetails.account_name}`,
      `Account number: ${bankDetails.account_number}`,
    ];
    if (bankDetails.branch_name) transferLines.push(`Branch: ${bankDetails.branch_name}`);
    if (bankDetails.swift_code) transferLines.push(`SWIFT / BIC: ${bankDetails.swift_code}`);
    transferLines.push(`Transfer reference: ${booking.reference}`);
    if (bankDetails.bank_instructions) {
      transferLines.push(`Additional instructions: ${bankDetails.bank_instructions}`);
    }
    details.push(["Bank transfer details", transferLines.join("\n")]);
  }

  const eventCopy = {
    booking_request: {
      operationsSubject: "New gear booking request",
      operationsIntro: "A new gear booking request was submitted.",
      operationsFooter: "This is a request only; it is not a confirmed reservation or payment.",
      customerSubject: "We received your booking request",
      customerIntro: `Hi ${booking.customer_name}, our team will review your request and follow up with you.`,
      customerFooter: "Your request is not confirmed until staff approval or verified payment.",
    },
    booking_confirmed: {
      operationsSubject: "Booking confirmed",
      operationsIntro: "A booking request was approved by staff.",
      operationsFooter: "The booking is confirmed.",
      customerSubject: "Your booking is confirmed",
      customerIntro: `Hi ${booking.customer_name}, your gear booking has been approved.`,
      customerFooter: "Your booking is confirmed. Contact the team if you have questions.",
    },
    payment_received: {
      operationsSubject: "Payment received",
      operationsIntro: "Payment was recorded for a gear booking.",
      operationsFooter: "The payment has been recorded against this booking.",
      customerSubject: "Payment received for your booking",
      customerIntro: `Hi ${booking.customer_name}, we received your payment for this booking.`,
      customerFooter: "Your payment has been recorded and the booking is confirmed.",
    },
    booking_cancelled: {
      operationsSubject: "Booking cancelled",
      operationsIntro: "A gear booking was cancelled by staff.",
      operationsFooter:
        "The booking is cancelled. Check payment/refund status separately if applicable.",
      customerSubject: "Your booking was cancelled",
      customerIntro: `Hi ${booking.customer_name}, your gear booking has been cancelled.`,
      customerFooter: "If you have questions about a payment or refund, please contact our team.",
    },
  }[event];
  if (event === "payment_received") {
    details.push(
      ["Payment method", booking.payment_method ?? "Not provided"],
      [
        "Payment amount",
        booking.payment_amount !== null && booking.payment_currency
          ? `${booking.payment_currency} ${booking.payment_amount.toFixed(2)}`
          : "Recorded",
      ],
    );
  }
  const operationsHtml = buildHtmlEmail(
    eventCopy.operationsSubject,
    eventCopy.operationsIntro,
    details,
    eventCopy.operationsFooter,
  );
  const customerHtml = buildHtmlEmail(
    eventCopy.customerSubject,
    eventCopy.customerIntro,
    details,
    eventCopy.customerFooter,
  );
  const results = await Promise.allSettled([
    sendResendEmail(
      booking.reference,
      "operations",
      event,
      OPERATIONS_EMAIL,
      booking.customer_email,
      eventCopy.operationsSubject,
      operationsHtml,
    ),
    sendResendEmail(
      booking.reference,
      "customer",
      event,
      booking.customer_email,
      OPERATIONS_EMAIL,
      eventCopy.customerSubject,
      customerHtml,
    ),
  ]);

  for (const [index, result] of results.entries()) {
    const recipientType = index === 0 ? "operations" : "customer";
    if (result.status === "fulfilled") {
      console.info("Booking email accepted by Resend:", {
        bookingReference: booking.reference,
        event,
        recipientType,
      });
    } else {
      console.error("Booking email notification failed:", {
        bookingReference: booking.reference,
        event,
        recipientType,
        reason: result.reason instanceof Error ? result.reason.message : String(result.reason),
      });
    }
  }
  return results[1]?.status === "fulfilled";
}

async function sendBookingNotificationWithLogging(
  bookingReference: string,
  event: z.infer<typeof notificationEventSchema>,
) {
  try {
    return await sendBookingNotifications(bookingReference, event);
  } catch (error) {
    console.error("Booking email notification failed:", {
      bookingReference,
      event,
      reason: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

export const sendBookingNotificationOnServer = createServerOnlyFn(
  sendBookingNotificationWithLogging,
);

export const sendBookingEmail = createServerFn({ method: "POST" })
  .validator(
    z.object({
      bookingReference: bookingReferenceSchema,
      event: notificationEventSchema.optional(),
      accessToken: z.string().min(20).max(4096).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const event = data.event ?? "booking_request";
    if (event !== "booking_request") {
      if (!data.accessToken) throw new Error("Admin authentication is required.");
      await requireAdminAccess(data.accessToken);
      const sent = await sendBookingNotifications(data.bookingReference, event);
      if (!sent) throw new Error("Resend did not accept the customer booking email.");
      return true;
    }
    return sendBookingNotificationWithLogging(data.bookingReference, event);
  });

export const sendAdminBookingNotification = createServerFn({ method: "POST" })
  .validator(
    z.object({
      bookingReference: bookingReferenceSchema,
      event: notificationEventSchema,
      accessToken: z.string().min(20).max(4096),
    }),
  )
  .handler(async ({ data }) => {
    return sendBookingEmail({
      data: {
        bookingReference: data.bookingReference,
        event: data.event,
        accessToken: data.accessToken,
      },
    });
  });
