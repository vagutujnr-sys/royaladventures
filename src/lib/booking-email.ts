import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const RESEND_API_URL = "https://api.resend.com/emails";
const OPERATIONS_EMAIL = "adventures@royaladventurescayman.com";
const SENDER_EMAIL = "Royal Adventures Cayman <adventures@royaladventurescayman.com>";
const bookingReferenceSchema = z.string().regex(/^RA-[A-F0-9]{8}$/);

const savedBookingSchema = z.object({
  reference: bookingReferenceSchema,
  source: z.string(),
  status: z.string(),
  payment_status: z.string(),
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
  if (!url || !serviceRoleKey) {
    throw new Error("Booking email service requires server-side Supabase configuration.");
  }

  const { createClient } = await import("@supabase/supabase-js");
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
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

  return `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>${escapeHtml(heading)}</title></head><body style="margin:0;padding:24px 12px;background-color:#f3f6f8;font-family:Arial,Helvetica,sans-serif;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;"><tr><td align="center"><table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;border-collapse:collapse;background:#ffffff;border-radius:12px;overflow:hidden;"><tr><td align="center" style="padding:24px;background:#0b2942;"><a href="https://royaladventurescayman.com" style="color:#ffffff;font-size:18px;font-weight:bold;text-decoration:none;">Royal Adventures Cayman</a></td></tr><tr><td style="padding:28px 24px 12px;"><h1 style="margin:0 0 12px;color:#0b2942;font-size:24px;line-height:1.25;">${escapeHtml(heading)}</h1><p style="margin:0;color:#374151;font-size:15px;line-height:1.6;">${escapeHtml(intro)}</p></td></tr><tr><td style="padding:12px 24px 20px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border:1px solid #e5e7eb;">${rows}</table></td></tr><tr><td style="padding:0 24px 24px;color:#374151;font-size:14px;line-height:1.6;"><p style="margin:0 0 16px;">${escapeHtml(footer)}</p><a href="https://royaladventurescayman.com" style="color:#087e8b;font-weight:bold;text-decoration:none;">Visit Royal Adventures Cayman</a></td></tr><tr><td align="center" style="padding:16px;background:#f3f6f8;color:#6b7280;font-size:12px;">Royal Adventures Cayman</td></tr></table></td></tr></table></body></html>`;
}

async function sendResendEmail(
  apiKey: string,
  bookingReference: string,
  kind: "customer" | "operations",
  recipient: string,
  replyTo: string,
  subject: string,
  html: string,
) {
  const response = await fetch(RESEND_API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `booking-request/${bookingReference}/${kind}`,
    },
    body: JSON.stringify({
      from: SENDER_EMAIL,
      to: [recipient],
      reply_to: replyTo,
      subject,
      html,
    }),
  });
  const result: unknown = await response.json();
  if (!response.ok) {
    const detail =
      typeof result === "object" &&
      result !== null &&
      "message" in result &&
      typeof result.message === "string"
        ? result.message
        : `HTTP ${response.status}`;
    throw new Error(`Resend rejected the ${kind} booking email: ${detail}`);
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

async function sendBookingNotifications(bookingReference: string) {
  const apiKey = process.env["RESEND_API_KEY"];
  if (!apiKey) throw new Error("RESEND_API_KEY is not configured on the server.");

  const supabase = await getServiceClient();
  const { data, error } = await supabase
    .from("bookings")
    .select(
      "reference, source, status, payment_status, customer_name, customer_email, customer_phone, dropoff_method, pickup_method, location, notes, payment_preference, created_at, booking_items(quantity, dropoff_date, pickup_date, gear_inventory(name))",
    )
    .eq("reference", bookingReference)
    .maybeSingle();
  if (error) throw new Error(`Could not load booking for email: ${error.message}`);

  const booking = savedBookingSchema.parse(data);
  const bookingAge = Date.now() - Date.parse(booking.created_at);
  if (
    booking.source !== "website" ||
    booking.status !== "pending_review" ||
    booking.payment_status !== "pending" ||
    !Number.isFinite(bookingAge) ||
    bookingAge < -60_000 ||
    bookingAge > 15 * 60_000
  ) {
    throw new Error("Booking is not eligible for an email notification.");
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

  const operationsHtml = buildHtmlEmail(
    "New gear booking request",
    "A new request has been submitted through the Royal Adventures Cayman website.",
    details,
    "This is a request only; it is not a confirmed reservation or payment.",
  );
  const customerHtml = buildHtmlEmail(
    "We received your booking request",
    `Hi ${booking.customer_name}, our team will review your request and follow up with you.`,
    details,
    "Your request is not confirmed until staff approval or verified payment.",
  );
  const results = await Promise.allSettled([
    sendResendEmail(
      apiKey,
      booking.reference,
      "operations",
      OPERATIONS_EMAIL,
      booking.customer_email,
      "New gear booking request",
      operationsHtml,
    ),
    sendResendEmail(
      apiKey,
      booking.reference,
      "customer",
      booking.customer_email,
      OPERATIONS_EMAIL,
      "We received your gear booking request",
      customerHtml,
    ),
  ]);

  let allSent = true;
  for (const result of results) {
    if (result.status === "rejected") {
      console.error("Booking email notification failed:", result.reason);
      allSent = false;
    }
  }
  return allSent;
}

export const sendBookingEmail = createServerFn({ method: "POST" })
  .validator(z.object({ bookingReference: bookingReferenceSchema }))
  .handler(async ({ data }) => {
    try {
      return await sendBookingNotifications(data.bookingReference);
    } catch (error) {
      console.error(
        "Booking email notification failed:",
        error instanceof Error ? error.message : error,
      );
      return false;
    }
  });
