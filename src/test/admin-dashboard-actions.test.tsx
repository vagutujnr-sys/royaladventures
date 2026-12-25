import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AdminDashboard } from "@/components/admin-dashboard";

const { getSupabaseBrowserClientMock, inviteAdditionalAdminMock } = vi.hoisted(() => ({
  getSupabaseBrowserClientMock: vi.fn(),
  inviteAdditionalAdminMock: vi.fn(),
}));

vi.mock("@/lib/supabase-client", () => ({
  getSupabaseBrowserClient: getSupabaseBrowserClientMock,
}));

vi.mock("@/lib/admin-setup", () => ({
  inviteAdditionalAdmin: inviteAdditionalAdminMock,
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  getSupabaseBrowserClientMock.mockReturnValue(null);
});

describe("Admin dashboard record actions", () => {
  it("saves bank transfer details and enables them for website checkout", async () => {
    const records = {
      gear_inventory: [],
      bookings: [],
      payment_method_settings: [
        {
          method: "bank_transfer",
          display_name: "Bank transfer",
          description: "Transfer payment to our bank account.",
          enabled: false,
          sort_order: 4,
          bank_name: "",
          account_name: "",
          account_number: "",
          branch_name: "",
          swift_code: "",
          bank_instructions: "",
        },
      ],
    };
    const updateEq = vi.fn(async (_column: string, value: string) => {
      const current = records.payment_method_settings[0];
      if (!current) throw new Error("Bank transfer settings were not loaded.");
      Object.assign(current, updateValues);
      expect(value).toBe("bank_transfer");
      return { error: null };
    });
    let updateValues: Record<string, unknown> = {};
    const update = vi.fn((values: Record<string, unknown>) => {
      updateValues = values;
      return { eq: updateEq };
    });
    const client = {
      auth: {
        onAuthStateChange: () => ({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
        getSession: vi.fn().mockResolvedValue({
          data: { session: { user: { id: "admin-id" } } },
          error: null,
        }),
      },
      rpc: vi.fn().mockResolvedValue({ data: true, error: null }),
      from: vi.fn((table: keyof typeof records) => ({
        select: vi.fn(() => ({
          order: vi.fn().mockResolvedValue({ data: records[table], error: null }),
        })),
        update,
      })),
    };
    getSupabaseBrowserClientMock.mockReturnValue(client);

    render(<AdminDashboard />);
    const navigation = await screen.findByRole("complementary", { name: "Admin navigation" });
    fireEvent.click(within(navigation).getByRole("button", { name: "Payment Methods" }));

    fireEvent.change(screen.getByLabelText("Bank name"), {
      target: { value: "Island Bank" },
    });
    fireEvent.change(screen.getByLabelText("Account name"), {
      target: { value: "Royal Adventures Cayman" },
    });
    fireEvent.change(screen.getByLabelText("Account number"), {
      target: { value: "123456789" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Available at checkout" }));
    fireEvent.click(screen.getByRole("button", { name: "Save method" }));

    await waitFor(() => {
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({
          enabled: true,
          bank_name: "Island Bank",
          account_name: "Royal Adventures Cayman",
          account_number: "123456789",
        }),
      );
      expect(updateEq).toHaveBeenCalledWith("method", "bank_transfer");
    });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Bank transfer checkout settings saved.",
    );
    expect(screen.getByRole("checkbox", { name: "Available at checkout" })).toBeChecked();
  });

  it("sends a server-verified invitation to create another admin account", async () => {
    inviteAdditionalAdminMock.mockResolvedValue({
      email: "new-admin@example.com",
    });
    const records = {
      gear_inventory: [],
      bookings: [],
      payment_method_settings: [],
    };
    const client = {
      auth: {
        onAuthStateChange: () => ({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
        getSession: vi.fn().mockResolvedValue({
          data: {
            session: {
              access_token: "verified-test-access-token",
              user: { id: "admin-id" },
            },
          },
          error: null,
        }),
      },
      rpc: vi.fn().mockResolvedValue({ data: true, error: null }),
      from: vi.fn((table: keyof typeof records) => ({
        select: vi.fn(() => ({
          order: vi.fn().mockResolvedValue({ data: records[table], error: null }),
        })),
      })),
    };
    getSupabaseBrowserClientMock.mockReturnValue(client);

    render(<AdminDashboard />);
    const navigation = await screen.findByRole("complementary", { name: "Admin navigation" });
    fireEvent.click(within(navigation).getByRole("button", { name: "Admin Accounts" }));
    fireEvent.change(screen.getByLabelText("Administrator email address"), {
      target: { value: "new-admin@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send admin invitation" }));

    await waitFor(() => {
      expect(inviteAdditionalAdminMock).toHaveBeenCalledWith({
        data: {
          email: "new-admin@example.com",
          accessToken: "verified-test-access-token",
        },
      });
    });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Invitation sent to new-admin@example.com.",
    );
    expect(screen.getByLabelText("Administrator email address")).toHaveValue("");
  });

  it("keeps inventory edits as drafts until Save is clicked", async () => {
    const inventory = [
      {
        id: "chairs",
        name: "Beach Chairs",
        unit_label: "chair",
        on_hand_quantity: 12,
        unavailable_quantity: 1,
        low_stock_threshold: 3,
        daily_rate_usd: 15,
        bookable: true,
      },
    ];
    const updateEq = vi.fn().mockResolvedValue({ error: null });
    const update = vi.fn(() => ({ eq: updateEq }));
    const client = {
      auth: {
        onAuthStateChange: () => ({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
        getSession: vi.fn().mockResolvedValue({
          data: { session: { user: { id: "admin-id" } } },
          error: null,
        }),
      },
      rpc: vi.fn().mockResolvedValue({ data: true, error: null }),
      from: vi.fn((table: string) => ({
        select: vi.fn(() => ({
          order: vi.fn().mockResolvedValue({
            data: table === "gear_inventory" ? inventory : [],
            error: null,
          }),
        })),
        update,
      })),
    };
    getSupabaseBrowserClientMock.mockReturnValue(client);

    render(<AdminDashboard />);
    const navigation = await screen.findByRole("complementary", { name: "Admin navigation" });
    expect(screen.getByRole("heading", { name: "Welcome Back, Admin!" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Recent Bookings" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Quick Actions" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Manage Gear" })).toBeInTheDocument();
    fireEvent.click(await within(navigation).findByRole("button", { name: "Gear Inventory" }));

    const thresholdInput = await screen.findByLabelText("Beach Chairs low stock threshold");
    const row = thresholdInput.closest("tr");
    if (!row) throw new Error("Inventory row was not rendered.");
    fireEvent.change(thresholdInput, { target: { value: "5" } });

    expect(update).not.toHaveBeenCalled();
    expect(within(row).getByText("Unsaved")).toBeInTheDocument();

    fireEvent.click(within(row).getByRole("button", { name: /Save/ }));

    await waitFor(() => {
      expect(update).toHaveBeenCalledWith({ low_stock_threshold: 5 });
      expect(updateEq).toHaveBeenCalledWith("id", "chairs");
    });
    await waitFor(() => {
      expect(within(row).queryByText("Unsaved")).not.toBeInTheDocument();
    });
  });

  it("filters inventory and paginates six rows at a time", async () => {
    const inventory = Array.from({ length: 7 }, (_, index) => ({
      id: `gear-${index + 1}`,
      name: `Product ${index + 1}`,
      description: `Description ${index + 1}`,
      image_path: null,
      unit_label: "item",
      on_hand_quantity: 8,
      unavailable_quantity: 0,
      low_stock_threshold: 2,
      daily_rate_usd: 10,
      bookable: true,
    }));
    const client = {
      auth: {
        onAuthStateChange: () => ({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
        getSession: vi.fn().mockResolvedValue({
          data: { session: { user: { id: "admin-id" } } },
          error: null,
        }),
      },
      rpc: vi.fn().mockResolvedValue({ data: true, error: null }),
      from: vi.fn((table: string) => ({
        select: vi.fn(() => ({
          order: vi.fn().mockResolvedValue({
            data: table === "gear_inventory" ? inventory : [],
            error: null,
          }),
        })),
      })),
    };
    getSupabaseBrowserClientMock.mockReturnValue(client);

    render(<AdminDashboard />);
    const navigation = await screen.findByRole("complementary", { name: "Admin navigation" });
    fireEvent.click(within(navigation).getByRole("button", { name: "Gear Inventory" }));

    expect(await screen.findByLabelText("Product 1 low stock threshold")).toBeInTheDocument();
    expect(screen.queryByLabelText("Product 7 low stock threshold")).not.toBeInTheDocument();
    expect(screen.getByText("1–6 of 7")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByLabelText("Product 7 low stock threshold")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("searchbox", { name: "Filter gear" }), {
      target: { value: "Product 7" },
    });
    expect(screen.getByText("1–1 of 1")).toBeInTheDocument();
    expect(screen.getByLabelText("Product 7 low stock threshold")).toBeInTheDocument();
  });
});
