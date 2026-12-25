export type AdminInventoryItem = {
  id: string;
  name: string;
  description: string;
  imagePath: string | null;
  unitLabel: string;
  onHandQuantity: number;
  unavailableQuantity: number;
  lowStockThreshold: number;
  dailyRateUsd: number | null;
  bookable: boolean;
};

export type AdminBookingItem = {
  gearId: string;
  quantity: number;
  dropoffDate: string;
  pickupDate: string;
  dailyRateUsd: number | null;
};

export type AdminBooking = {
  databaseId: string;
  id: string;
  source: string;
  status: string;
  createdAt: string;
  customer: { name: string; email: string; phone: string };
  rentalPeriod: { startDate: string; endDate: string };
  items: AdminBookingItem[];
  payment: {
    preference: string;
    status: string;
    method: string | null;
    amount: number | null;
    currency: string | null;
  };
  dropoff: {
    method: string;
    scheduledAt: string;
    status: string;
    location: string;
    assignedTo: string;
  };
  pickup: {
    method: string;
    scheduledAt: string;
    status: string;
    location: string;
    assignedTo: string;
  };
};

export type AdminDashboardData = {
  inventory: AdminInventoryItem[];
  bookings: AdminBooking[];
};

function asRow(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`Supabase returned an invalid ${label} record.`);
  }
  return value as Record<string, unknown>;
}

function asRows(value: unknown, label: string): Record<string, unknown>[] {
  if (!Array.isArray(value)) throw new Error(`Supabase returned an invalid ${label} list.`);
  return value.map((entry) => asRow(entry, label));
}

function requiredString(row: Record<string, unknown>, key: string): string {
  const value = row[key];
  if (typeof value !== "string") throw new Error(`Supabase record is missing ${key}.`);
  return value;
}

function optionalString(row: Record<string, unknown>, key: string, fallback = ""): string {
  const value = row[key];
  if (value === null || value === undefined) return fallback;
  if (typeof value !== "string") throw new Error(`Supabase record has an invalid ${key}.`);
  return value;
}

function requiredNumber(row: Record<string, unknown>, key: string): number {
  const value = Number(row[key]);
  if (!Number.isFinite(value)) throw new Error(`Supabase record has an invalid ${key}.`);
  return value;
}

function optionalNumber(row: Record<string, unknown>, key: string): number | null {
  const value = row[key];
  if (value === null || value === undefined) return null;
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error(`Supabase record has an invalid ${key}.`);
  return number;
}

function requiredBoolean(row: Record<string, unknown>, key: string): boolean {
  const value = row[key];
  if (typeof value !== "boolean") throw new Error(`Supabase record has an invalid ${key}.`);
  return value;
}

function scheduledAt(row: Record<string, unknown>, key: string, date: string, hour: number) {
  const value = optionalString(row, key);
  if (value) return value;
  return new Date(`${date}T${String(hour).padStart(2, "0")}:00:00-05:00`).toISOString();
}

export function mapAdminDashboardData(
  inventoryRecords: unknown,
  bookingRecords: unknown,
): AdminDashboardData {
  const inventory = asRows(inventoryRecords, "inventory").map((row) => ({
    id: requiredString(row, "id"),
    name: requiredString(row, "name"),
    description: optionalString(row, "description"),
    imagePath: optionalString(row, "image_path") || null,
    unitLabel: requiredString(row, "unit_label"),
    onHandQuantity: requiredNumber(row, "on_hand_quantity"),
    unavailableQuantity: requiredNumber(row, "unavailable_quantity"),
    lowStockThreshold: requiredNumber(row, "low_stock_threshold"),
    dailyRateUsd: optionalNumber(row, "daily_rate_usd"),
    bookable: requiredBoolean(row, "bookable"),
  }));

  const bookings = asRows(bookingRecords, "booking").map((row): AdminBooking => {
    const itemRecords = asRows(row["booking_items"], "booking item");
    const items = itemRecords.map((item) => ({
      gearId: requiredString(item, "gear_id"),
      quantity: requiredNumber(item, "quantity"),
      dropoffDate: requiredString(item, "dropoff_date"),
      pickupDate: requiredString(item, "pickup_date"),
      dailyRateUsd: optionalNumber(item, "daily_rate_usd"),
    }));
    const firstItemRow = itemRecords[0];
    const firstItem = items[0];
    const createdAt = requiredString(row, "created_at");
    const startDate = firstItem
      ? items.reduce(
          (date, item) => (item.dropoffDate < date ? item.dropoffDate : date),
          firstItem.dropoffDate,
        )
      : createdAt.slice(0, 10);
    const endDate = firstItem
      ? items.reduce(
          (date, item) => (item.pickupDate > date ? item.pickupDate : date),
          firstItem.pickupDate,
        )
      : startDate;
    const location = optionalString(row, "location");

    return {
      databaseId: requiredString(row, "id"),
      id: requiredString(row, "reference"),
      source: requiredString(row, "source"),
      status: requiredString(row, "status"),
      createdAt,
      customer: {
        name: requiredString(row, "customer_name"),
        email: requiredString(row, "customer_email"),
        phone: optionalString(row, "customer_phone"),
      },
      rentalPeriod: { startDate, endDate },
      items,
      payment: {
        preference: requiredString(row, "payment_preference"),
        status: requiredString(row, "payment_status"),
        method: optionalString(row, "payment_method") || null,
        amount: optionalNumber(row, "payment_amount"),
        currency: optionalString(row, "payment_currency") || null,
      },
      dropoff: {
        method: requiredString(row, "dropoff_method"),
        scheduledAt: firstItemRow
          ? scheduledAt(firstItemRow, "dropoff_scheduled_at", startDate, 9)
          : scheduledAt(row, "dropoff_scheduled_at", startDate, 9),
        status: firstItemRow
          ? optionalString(firstItemRow, "dropoff_status", "scheduled")
          : "scheduled",
        location: firstItemRow
          ? optionalString(firstItemRow, "dropoff_location", location) || location
          : location,
        assignedTo: firstItemRow
          ? optionalString(firstItemRow, "dropoff_assigned_to", "Unassigned") || "Unassigned"
          : "Unassigned",
      },
      pickup: {
        method: requiredString(row, "pickup_method"),
        scheduledAt: firstItemRow
          ? scheduledAt(firstItemRow, "pickup_scheduled_at", endDate, 16)
          : scheduledAt(row, "pickup_scheduled_at", endDate, 16),
        status: firstItemRow
          ? optionalString(firstItemRow, "pickup_status", "scheduled")
          : "scheduled",
        location: firstItemRow
          ? optionalString(firstItemRow, "pickup_location", location) || location
          : location,
        assignedTo: firstItemRow
          ? optionalString(firstItemRow, "pickup_assigned_to", "Unassigned") || "Unassigned"
          : "Unassigned",
      },
    };
  });

  return { inventory, bookings };
}
