import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AdminDashboard } from "@/components/admin-dashboard";

const { getSupabaseBrowserClientMock, recoverAccountPasswordMock } = vi.hoisted(() => ({
  getSupabaseBrowserClientMock: vi.fn(),
  recoverAccountPasswordMock: vi.fn(),
}));

vi.mock("@/lib/supabase-client", () => ({
  getSupabaseBrowserClient: getSupabaseBrowserClientMock,
}));
vi.mock("@/lib/admin-setup", () => ({
  createInitialAdmin: vi.fn(),
  getInitialAdminSetupState: vi.fn(),
  inviteAdditionalAdmin: vi.fn(),
  createAdminAccount: vi.fn(),
  deleteAdminAccount: vi.fn(),
  listManagedAccounts: vi.fn(),
  updateAdminAccountPassword: vi.fn(),
  updateClientAccountPassword: vi.fn(),
  recoverAccountPassword: recoverAccountPasswordMock,
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  getSupabaseBrowserClientMock.mockReturnValue(null);
});

describe("Admin dashboard access", () => {
  it("shows a configuration error and never renders fixture records when Supabase is unavailable", async () => {
    render(<AdminDashboard />);

    expect(await screen.findByText(/Admin access is not available right now/i)).toBeInTheDocument();
    expect(screen.queryByText("LIVE RECORDS")).not.toBeInTheDocument();
    expect(screen.queryByText("Sample data only")).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "First-time administrator setup" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Back to website" })).toBeNull();
  });

  it("requests password recovery through Supabase without revealing account existence", async () => {
    recoverAccountPasswordMock.mockResolvedValue({ sent: true });
    const supabase = {
      auth: {
        onAuthStateChange: () => ({
          data: { subscription: { unsubscribe: vi.fn() } },
        }),
        getSession: vi.fn().mockResolvedValue({
          data: { session: null },
          error: null,
        }),
      },
    };
    getSupabaseBrowserClientMock.mockReturnValue(supabase);

    render(<AdminDashboard />);
    fireEvent.change(await screen.findByLabelText("Email"), {
      target: { value: "admin@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));

    await waitFor(() =>
      expect(recoverAccountPasswordMock).toHaveBeenCalledWith({
        data: { email: "admin@example.com" },
      }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "If an account exists for that address, a password reset link has been sent.",
    );
  });
});
