import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClientMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    validator: () => ({
      handler: (handler: (input: { data: { bookingReference: string } }) => Promise<boolean>) =>
        handler,
    }),
  }),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: createClientMock }));

import { sendBookingEmail } from "@/lib/booking-email";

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

const resendFetchMock = vi.fn();

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  vi.stubEnv("SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-key");
  vi.stubGlobal(
    "fetch",
    resendFetchMock.mockImplementation(
      async () => new Response(JSON.stringify({ id: "email-id" }), { status: 200 }),
    ),
  );

  const bookingQuery = createQuery(booking);
  const bankDetailsQuery = createQuery(bankDetails);
  createClientMock.mockReturnValue({
    from: vi.fn((table: string) => (table === "bookings" ? bookingQuery : bankDetailsQuery)),
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("sendBookingEmail", () => {
  it("sends trusted booking and bank details through Resend with idempotency keys", async () => {
    const sent = await sendBookingEmail({ data: { bookingReference: "RA-A1B2C3D4" } });

    expect(sent).toBe(true);
    expect(resendFetchMock).toHaveBeenCalledTimes(2);
    const requests = resendFetchMock.mock.calls.map(([, init]) => {
      const request = init as RequestInit;
      return {
        headers: request.headers as Record<string, string>,
        body: JSON.parse(String(request.body)) as Record<string, unknown>,
      };
    });

    expect(requests.map(({ headers }) => headers["Idempotency-Key"]).sort()).toEqual([
      "booking-request/RA-A1B2C3D4/customer",
      "booking-request/RA-A1B2C3D4/operations",
    ]);
    expect(requests.map(({ body }) => body["to"])).toEqual([
      ["adventures@royaladventurescayman.com"],
      ["customer@example.com"],
    ]);
    expect(requests[0]?.body["html"]).toContain("Island Bank");
    expect(requests[0]?.body["html"]).toContain("&lt;script&gt;");
    expect(requests[0]?.body["html"]).not.toContain("<script>");
  });

  it("reports Resend rejections as a failed best-effort notification", async () => {
    resendFetchMock.mockImplementation(
      async () =>
        new Response(JSON.stringify({ message: "Domain is not verified" }), { status: 422 }),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});

    const sent = await sendBookingEmail({ data: { bookingReference: "RA-A1B2C3D4" } });

    expect(sent).toBe(false);
    expect(console.error).toHaveBeenCalled();
  });
});
