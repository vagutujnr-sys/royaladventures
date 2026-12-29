import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: (handler: (...args: never[]) => unknown) => handler,
  createServerFn: () => ({
    validator: () => ({
      handler: (handler: (input: { data: Record<string, unknown> }) => Promise<unknown>) => handler,
    }),
  }),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: createClientMock }));

import { sendAdminBookingNotification, sendBookingEmail } from "@/lib/booking-email";

function createQuery(data: unknown) {
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    maybeSingle: vi.fn(),
  };
  query.select.mockReturnValue(query);
  query.eq.mockReturnValue(query);
  query.maybeSingle.mockResolvedValue({ data, error: null });
  return query;
}

const booking = {
  reference: "RA-A1B2C3D4",
  source: "website",
  status: "pending_review",
  payment_status: "pending",
  payment_method: null,
  payment_amount: null,
  payment_currency: null,
  customer_name: "<script>alert(1)</script>",
  customer_email: "customer@example.com",
  customer_phone: "",
  dropoff_method: "customer_pickup",
  pickup_method: "customer_dropoff",
  location: "",
  notes: "",
  payment_preference: "bank_transfer",
  created_at: new Date().toISOString(),
  booking_items: [
    {
      quantity: 2,
      dropoff_date: "2027-01-01",
      pickup_date: "2027-01-02",
      gear_inventory: { name: "Kayak" },
    },
  ],
};

const bankDetails = {
  bank_name: "Island Bank",
  account_name: "Royal Adventures Cayman",
  account_number: "123456789",
  branch_name: "George Town",
  swift_code: "ISLDCYKY",
  bank_instructions: "Use your booking number as the reference.",
};

const mailerFetchMock = vi.fn();
let bookingRecord: typeof booking;

beforeEach(() => {
  bookingRecord = structuredClone(booking);
  vi.stubEnv("RESEND_API_KEY", "test-resend-api-key");
  vi.stubEnv("RESEND_FROM_EMAIL", "bookings@royaladventurescayman.com");
  vi.stubEnv("SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-key");
  vi.stubGlobal(
    "fetch",
    mailerFetchMock.mockImplementation(
      async () => new Response(JSON.stringify({ id: "email-123" }), { status: 200 }),
    ),
  );

  const bookingQuery = createQuery(bookingRecord);
  const bankDetailsQuery = createQuery(bankDetails);
  const adminQuery = createQuery({ user_id: "admin-id" });
  createClientMock.mockReturnValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: { id: "admin-id" } },
        error: null,
      }),
    },
    from: vi.fn((table: string) => {
      if (table === "bookings") return bookingQuery;
      if (table === "payment_method_settings") return bankDetailsQuery;
      return adminQuery;
    }),
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("sendBookingEmail", () => {
  it("sends trusted booking and bank details through Resend", async () => {
    const sent = await sendBookingEmail({ data: { bookingReference: "RA-A1B2C3D4" } });

    expect(sent).toBe(true);
    expect(mailerFetchMock).toHaveBeenCalledTimes(2);
    const requests = mailerFetchMock.mock.calls.map(([url, init]) => {
      const request = init as RequestInit;
      return {
        url,
        headers: request.headers as Record<string, string>,
        body: JSON.parse(String(request.body)) as Record<string, unknown>,
      };
    });

    expect(requests.map(({ url }) => url)).toEqual([
      "https://api.resend.com/emails",
      "https://api.resend.com/emails",
    ]);
    expect(requests.map(({ headers }) => headers.Authorization)).toEqual([
      "Bearer test-resend-api-key",
      "Bearer test-resend-api-key",
    ]);
    expect(requests.map(({ body }) => body["to"])).toEqual([
      "adventures@royaladventurescayman.com",
      "customer@example.com",
    ]);
    expect(requests.map(({ body }) => body["from"])).toEqual([
      "bookings@royaladventurescayman.com",
      "bookings@royaladventurescayman.com",
    ]);
    expect(requests[0]?.body["html"]).toContain("Island Bank");
    expect(requests[0]?.body["html"]).toContain("&lt;script&gt;");
    expect(requests[0]?.body["html"]).not.toContain("<script>");
    expect(requests[0]?.body["html"]).toContain("https://royaladventurescayman.com/logo.png");
  });

  it("sends approval, payment, and cancellation notices to both recipients", async () => {
    bookingRecord.status = "confirmed";
    expect(
      await sendAdminBookingNotification({
        data: {
          bookingReference: "RA-A1B2C3D4",
          event: "booking_confirmed",
          accessToken: "verified-test-access-token",
        },
      }),
    ).toBe(true);

    bookingRecord.payment_status = "paid";
    bookingRecord.payment_method = "cash";
    bookingRecord.payment_amount = 160;
    bookingRecord.payment_currency = "USD";

    expect(
      await sendAdminBookingNotification({
        data: {
          bookingReference: "RA-A1B2C3D4",
          event: "payment_received",
          accessToken: "verified-test-access-token",
        },
      }),
    ).toBe(true);

    bookingRecord.status = "cancelled";
    expect(
      await sendAdminBookingNotification({
        data: {
          bookingReference: "RA-A1B2C3D4",
          event: "booking_cancelled",
          accessToken: "verified-test-access-token",
        },
      }),
    ).toBe(true);

    expect(mailerFetchMock).toHaveBeenCalledTimes(6);
    const bodies = mailerFetchMock.mock.calls.map(([, init]) => {
      const request = init as RequestInit;
      return JSON.parse(String(request.body)) as Record<string, unknown>;
    });
    expect(bodies[0]?.["subject"]).toBe("Booking confirmed");
    expect(bodies[2]?.["subject"]).toBe("Payment received");
    expect(bodies[2]?.["html"]).toContain("USD 160.00");
    expect(bodies[4]?.["subject"]).toBe("Booking cancelled");
    expect(bodies[5]?.["subject"]).toBe("Your booking was cancelled");
  });

  it("sends an approval notice after a booking payment has already confirmed it", async () => {
    bookingRecord.status = "confirmed";
    bookingRecord.payment_status = "paid";
    bookingRecord.payment_method = "cash";
    bookingRecord.payment_amount = 160;
    bookingRecord.payment_currency = "USD";

    await expect(
      sendAdminBookingNotification({
        data: {
          bookingReference: "RA-A1B2C3D4",
          event: "booking_confirmed",
          accessToken: "verified-test-access-token",
        },
      }),
    ).resolves.toBe(true);

    expect(mailerFetchMock).toHaveBeenCalledTimes(2);
  });

  it("reports Resend rejections as a failed best-effort notification", async () => {
    mailerFetchMock.mockImplementation(
      async () =>
        new Response(JSON.stringify({ message: "Resend rejected the email." }), {
          status: 502,
        }),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});

    const sent = await sendBookingEmail({ data: { bookingReference: "RA-A1B2C3D4" } });

    expect(sent).toBe(false);
    expect(console.error).toHaveBeenCalled();
  });

  it("sends a manual admin booking email even when it was created outside the frontend age window", async () => {
    bookingRecord.source = "admin";
    bookingRecord.created_at = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    await expect(
      sendBookingEmail({ data: { bookingReference: "RA-A1B2C3D4" } }),
    ).resolves.toBe(true);
  });

  it("reports success when either recipient email is accepted", async () => {
    mailerFetchMock
      .mockImplementationOnce(
        async () =>
          new Response(JSON.stringify({ message: "Resend rejected the email." }), {
            status: 502,
          }),
      )
      .mockImplementationOnce(
        async () => new Response(JSON.stringify({ id: "email-123" }), { status: 200 }),
      );
    vi.spyOn(console, "error").mockImplementation(() => {});

    const sent = await sendBookingEmail({ data: { bookingReference: "RA-A1B2C3D4" } });

    expect(sent).toBe(true);
    expect(console.error).toHaveBeenCalledTimes(1);
  });
});
