import { describe, expect, it } from "vitest";

import { mapAdminDashboardData } from "@/lib/admin-dashboard-data";

describe("mapAdminDashboardData", () => {
  it("maps Supabase inventory, booking items, payment, and handoff fields", () => {
    const data = mapAdminDashboardData(
      [
        {
          id: "kayaks",
          name: "Kayak Rentals",
          unit_label: "kayak",
          on_hand_quantity: 6,
          unavailable_quantity: 1,
          low_stock_threshold: 2,
          daily_rate_usd: "80.00",
          bookable: true,
        },
      ],
      [
        {
          id: "booking-uuid",
          reference: "RA-12345678",
          source: "website",
          status: "pending_review",
          customer_name: "Test Customer",
          customer_email: "customer@example.test",
          customer_phone: "",
          dropoff_method: "delivery",
          pickup_method: "staff_pickup",
          location: "Seven Mile Beach",
          payment_preference: "cash",
          payment_status: "pending",
          payment_method: null,
          payment_amount: null,
          payment_currency: null,
          created_at: "2026-01-01T10:00:00.000Z",
          booking_items: [
            {
              gear_id: "kayaks",
              quantity: 2,
              dropoff_date: "2026-02-01",
              pickup_date: "2026-02-03",
              daily_rate_usd: "80.00",
              dropoff_scheduled_at: "2026-02-01T14:00:00.000Z",
              dropoff_status: "scheduled",
              dropoff_location: "Seven Mile Beach",
              dropoff_assigned_to: "Alex Morgan",
              pickup_scheduled_at: "2026-02-03T21:00:00.000Z",
              pickup_status: "scheduled",
              pickup_location: "Seven Mile Beach",
              pickup_assigned_to: "",
            },
          ],
        },
      ],
    );

    expect(data.inventory[0]?.dailyRateUsd).toBe(80);
    expect(data.bookings[0]).toMatchObject({
      databaseId: "booking-uuid",
      id: "RA-12345678",
      rentalPeriod: { startDate: "2026-02-01", endDate: "2026-02-03" },
      payment: { status: "pending", method: null, amount: null },
      dropoff: { scheduledAt: "2026-02-01T14:00:00.000Z", assignedTo: "Alex Morgan" },
      pickup: { scheduledAt: "2026-02-03T21:00:00.000Z", assignedTo: "Unassigned" },
      items: [
        {
          gearId: "kayaks",
          quantity: 2,
          dropoffDate: "2026-02-01",
          pickupDate: "2026-02-03",
          dailyRateUsd: 80,
        },
      ],
    });
  });

  it("rejects malformed database results instead of replacing them with fixture data", () => {
    expect(() => mapAdminDashboardData([], null)).toThrow("invalid booking list");
  });
});
