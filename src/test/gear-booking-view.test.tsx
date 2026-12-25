import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GearBookingView } from "@/components/gear-booking-view";
import type { GearItem } from "@/lib/site-content";

const {
  getSupabaseBrowserClientMock,
  createBookingRequestMock,
  usePublicGearMock,
  createPaypalOrderMock,
  capturePaypalOrderMock,
  bookingEmailFetchMock,
} = vi.hoisted(() => ({
  getSupabaseBrowserClientMock: vi.fn(),
  createBookingRequestMock: vi.fn(),
  usePublicGearMock: vi.fn(),
  createPaypalOrderMock: vi.fn(),
  capturePaypalOrderMock: vi.fn(),
  bookingEmailFetchMock: vi.fn(),
}));

vi.mock("@/lib/supabase-client", () => ({
  getSupabaseBrowserClient: getSupabaseBrowserClientMock,
}));
vi.mock("@/hooks/use-public-gear", () => ({ usePublicGear: usePublicGearMock }));
vi.mock("@/lib/paypal-checkout", () => ({
  createPaypalOrder: createPaypalOrderMock,
  capturePaypalOrder: capturePaypalOrderMock,
}));

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
  window.history.replaceState({}, "", "/");
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const items: GearItem[] = [
  {
    id: "snorkel-gear-sets",
    title: "Snorkel Gear Sets",
    description: "Snorkel gear",
    image: "/snorkel.jpg",
    label: "Snorkel gear",
    dailyRateUsd: null,
    comingSoon: false,
  },
  {
    id: "kayaks",
    title: "Kayak Rentals",
    description: "Kayak",
    image: "/kayak.jpg",
    label: "Kayak",
    dailyRateUsd: 80,
    comingSoon: false,
  },
];

beforeEach(() => {
  bookingEmailFetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({ ok: true }),
  });
  vi.stubGlobal("fetch", bookingEmailFetchMock);
  usePublicGearMock.mockReturnValue({
    items,
    isLoading: false,
    error: "",
    refresh: vi.fn(),
  });
});

function dateAfter(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function completeBookingCheckout() {
  fireEvent.click(screen.getByRole("button", { name: "Add Kayak Rentals to booking" }));
  fireEvent.change(screen.getByLabelText("Kayak Rentals drop-off date"), {
    target: { value: dateAfter(1) },
  });
  fireEvent.change(screen.getByLabelText("Kayak Rentals pick-up date"), {
    target: { value: dateAfter(2) },
  });
  fireEvent.click(screen.getByRole("button", { name: "Continue to your details" }));
  fireEvent.change(screen.getByLabelText("Full name"), {
    target: { value: "Taylor Guest" },
  });
  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value: "taylor@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Delivery and collection address"), {
    target: { value: "Seven Mile Beach" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Continue to payment" }));
}

describe("Gear booking flow", () => {
  it("requires dates per selected item and keeps each item's dates separate", () => {
    render(<GearBookingView />);

    fireEvent.click(screen.getByRole("button", { name: "Add Snorkel Gear Sets to booking" }));
    fireEvent.click(screen.getByRole("button", { name: "Add Kayak Rentals to booking" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue to your details" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Add a drop-off and pick-up date for each selected gear item.",
    );

    const snorkelDropoff = dateAfter(1);
    const snorkelPickup = dateAfter(2);
    const kayakDropoff = dateAfter(3);
    const kayakPickup = dateAfter(5);
    fireEvent.change(screen.getByLabelText("Snorkel Gear Sets drop-off date"), {
      target: { value: snorkelDropoff },
    });
    fireEvent.change(screen.getByLabelText("Snorkel Gear Sets pick-up date"), {
      target: { value: snorkelPickup },
    });
    fireEvent.change(screen.getByLabelText("Kayak Rentals drop-off date"), {
      target: { value: kayakDropoff },
    });
    fireEvent.change(screen.getByLabelText("Kayak Rentals pick-up date"), {
      target: { value: kayakPickup },
    });

    fireEvent.click(screen.getByRole("button", { name: "Continue to your details" }));

    expect(screen.getByRole("heading", { name: "Your details" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to gear" }));
    expect(screen.getByLabelText("Snorkel Gear Sets drop-off date")).toHaveValue(snorkelDropoff);
    expect(screen.getByLabelText("Snorkel Gear Sets pick-up date")).toHaveValue(snorkelPickup);
    expect(screen.getByLabelText("Kayak Rentals drop-off date")).toHaveValue(kayakDropoff);
    expect(screen.getByLabelText("Kayak Rentals pick-up date")).toHaveValue(kayakPickup);
  });

  it("offers client sign-in and account creation during checkout", () => {
    render(<GearBookingView />);

    fireEvent.click(screen.getByRole("button", { name: "Add Kayak Rentals to booking" }));
    fireEvent.change(screen.getByLabelText("Kayak Rentals drop-off date"), {
      target: { value: dateAfter(1) },
    });
    fireEvent.change(screen.getByLabelText("Kayak Rentals pick-up date"), {
      target: { value: dateAfter(2) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue to your details" }));

    expect(screen.getByRole("region", { name: "Client account access" })).toBeInTheDocument();
    expect(screen.getByText(/you can also continue as a guest/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(screen.getByRole("dialog", { name: "Create your account" })).toBeInTheDocument();
    expect(screen.getByLabelText("Confirm password")).toBeInTheDocument();
  });

  it("submits a booking request without confirming a reservation or payment", async () => {
    createBookingRequestMock.mockResolvedValue({
      data: [{ booking_reference: "RA-12345678" }],
      error: null,
    });
    getSupabaseBrowserClientMock.mockReturnValue({ rpc: createBookingRequestMock });

    render(<GearBookingView />);

    completeBookingCheckout();

    fireEvent.click(screen.getByRole("radio", { name: /Cash at handoff/ }));

    expect(screen.getByText("Taylor Guest · taylor@example.com")).toBeInTheDocument();
    expect(
      screen.getByText(/The team will record this payment at the handoff/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Kayak Rentals × 1/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Send booking request" }));

    await waitFor(() =>
      expect(createBookingRequestMock).toHaveBeenCalledWith(
        "create_booking_request_with_paypal_token",
        expect.objectContaining({
          p_request: expect.objectContaining({
            name: "Taylor Guest",
            email: "taylor@example.com",
            dropoffMethod: "delivery",
            pickupMethod: "staff_pickup",
            paymentMethod: "cash",
            website: "",
            items: [
              {
                title: "Kayak Rentals",
                quantity: 1,
                dropoffDate: dateAfter(1),
                pickupDate: dateAfter(2),
              },
            ],
          }),
        }),
      ),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "RA-12345678 was submitted. It is not confirmed until staff approval or verified payment.",
    );
    expect(bookingEmailFetchMock).toHaveBeenCalledWith(
      "https://royaladventures.codemathphp.co.za/api",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
      }),
    );
  });

  it("keeps a saved booking when the email notification fails and tells the customer", async () => {
    bookingEmailFetchMock.mockResolvedValue({
      ok: false,
      json: async () => ({ ok: false, error: "Email service unavailable." }),
    });
    createBookingRequestMock.mockResolvedValue({
      data: [{ booking_reference: "RA-EMAIL-FAIL" }],
      error: null,
    });
    getSupabaseBrowserClientMock.mockReturnValue({ rpc: createBookingRequestMock });

    render(<GearBookingView />);
    completeBookingCheckout();
    fireEvent.click(screen.getByRole("radio", { name: /Cash at handoff/ }));
    fireEvent.click(screen.getByRole("button", { name: "Send booking request" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Request RA-EMAIL-FAIL was submitted. It is not confirmed until staff approval or verified payment.",
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "The booking is saved, but the team email notification could not be sent.",
    );
    expect(createBookingRequestMock).toHaveBeenCalledTimes(1);
  });

  it("continues PayPal checkout when the booking email notification fails", async () => {
    bookingEmailFetchMock.mockResolvedValue({
      ok: false,
      json: async () => ({ ok: false, error: "Email service unavailable." }),
    });
    createBookingRequestMock.mockResolvedValue({
      data: [
        {
          booking_reference: "RA-PAYPAL-EMAIL-FAIL",
          paypal_checkout_token: "checkout-token",
        },
      ],
      error: null,
    });
    createPaypalOrderMock.mockRejectedValue(new Error("PayPal is temporarily unavailable."));
    getSupabaseBrowserClientMock.mockReturnValue({ rpc: createBookingRequestMock });

    render(<GearBookingView />);
    completeBookingCheckout();
    fireEvent.click(screen.getByRole("button", { name: "Send booking request" }));

    expect(await screen.findAllByRole("alert")).toHaveLength(2);
    expect(screen.getAllByRole("alert")[0]).toHaveTextContent(
      "Booking RA-PAYPAL-EMAIL-FAIL was saved, but online checkout could not start.",
    );
    expect(createPaypalOrderMock).toHaveBeenCalledWith({
      data: {
        bookingReference: "RA-PAYPAL-EMAIL-FAIL",
        checkoutToken: "checkout-token",
      },
    });
  });

  it("shows the backend error when a booking request is rejected", async () => {
    createBookingRequestMock.mockResolvedValue({
      data: null,
      error: { message: "This gear item is not currently bookable." },
    });
    getSupabaseBrowserClientMock.mockReturnValue({ rpc: createBookingRequestMock });

    render(<GearBookingView />);

    completeBookingCheckout();
    fireEvent.click(screen.getByRole("button", { name: "Send booking request" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This gear item is not currently bookable.",
    );
  });

  it("does not submit requests outside Supabase when the database client is unavailable", async () => {
    getSupabaseBrowserClientMock.mockReturnValue(null);

    render(<GearBookingView />);
    completeBookingCheckout();
    fireEvent.click(screen.getByRole("button", { name: "Send booking request" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The booking service is not configured. Booking requests cannot be submitted.",
    );
    expect(bookingEmailFetchMock).not.toHaveBeenCalled();
    expect(createBookingRequestMock).not.toHaveBeenCalled();
  });

  it("retries server verification for a PayPal capture that could not be recorded", async () => {
    const bookingReference = "RA-RETURN";
    const checkoutToken = "a".repeat(64);
    window.sessionStorage.setItem(`paypal-checkout:${bookingReference}`, checkoutToken);
    window.history.replaceState(
      {},
      "",
      `/?paypal=return&booking=${bookingReference}&token=ORDER-123`,
    );
    capturePaypalOrderMock
      .mockRejectedValueOnce(new Error("Payment verification is temporarily unavailable."))
      .mockResolvedValueOnce({ bookingReference });

    render(<GearBookingView />);

    const retryButton = await screen.findByRole("button", { name: "Verify PayPal payment again" });
    await waitFor(() => expect(retryButton).toBeEnabled());
    fireEvent.click(retryButton);
    await waitFor(() => expect(capturePaypalOrderMock).toHaveBeenCalledTimes(2));
    expect(createPaypalOrderMock).not.toHaveBeenCalled();
    expect(await screen.findByRole("status")).toHaveTextContent(
      `Payment received for booking ${bookingReference}.`,
    );
  });
});
