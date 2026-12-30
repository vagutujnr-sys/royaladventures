import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountLoginDialog } from "@/components/account-login-dialog";

const { getSupabaseBrowserClientMock, createClientAccountMock } = vi.hoisted(() => ({
  getSupabaseBrowserClientMock: vi.fn(),
  createClientAccountMock: vi.fn(),
}));

vi.mock("@/lib/supabase-client", () => ({
  getSupabaseBrowserClient: getSupabaseBrowserClientMock,
}));
vi.mock("@/lib/admin-setup", () => ({
  createClientAccount: createClientAccountMock,
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  getSupabaseBrowserClientMock.mockReturnValue(null);
});

describe("Account login dialog", () => {
  it("shows a sign-in form and reports when sign-in is unavailable", () => {
    render(<AccountLoginDialog open onOpenChange={vi.fn()} />);

    expect(screen.getByRole("dialog", { name: "Account login" })).toBeInTheDocument();
    expect(
      screen.getByText(
        /sign in to view your bookings and rental schedules, or create an account to manage future rentals/i,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Staff accounts can use their credentials here/)).toBeNull();
    expect(screen.queryByText(/Staff sign-in is available here/)).toBeNull();
    expect(screen.getByLabelText("Email address")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "client@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "not-a-real-password" },
    });
    fireEvent.click(
      within(screen.getByRole("form", { name: "Sign-in form" })).getByRole("button", {
        name: "Sign in",
      }),
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      "Sign-in is temporarily unavailable. Please try again later.",
    );
  });

  it("supports creating an account and checks that the passwords match", async () => {
    const signInWithPassword = vi.fn().mockResolvedValue({ error: null });
    createClientAccountMock.mockResolvedValue({ email: "taylor@example.com" });
    getSupabaseBrowserClientMock.mockReturnValue({
      auth: { signInWithPassword },
    });
    render(<AccountLoginDialog open onOpenChange={vi.fn()} />);

    fireEvent.click(
      within(screen.getByRole("group", { name: "Account access" })).getByRole("button", {
        name: "Create account",
      }),
    );

    expect(screen.getByRole("dialog", { name: "Create your account" })).toBeInTheDocument();
    expect(
      screen.queryByText(
        "Account creation is not available yet. Your information will not be sent or saved.",
      ),
    ).toBeNull();
    fireEvent.change(screen.getByLabelText("Full name"), {
      target: { value: "Taylor Guest" },
    });
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "taylor@example.com" },
    });
    expect(screen.getByLabelText(/Mobile/)).not.toBeRequired();
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "first-password" },
    });
    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "different-password" },
    });
    fireEvent.click(
      within(screen.getByRole("form", { name: "Create account form" })).getByRole("button", {
        name: "Create account",
      }),
    );

    expect(screen.getByRole("status")).toHaveTextContent("Passwords do not match.");

    fireEvent.change(screen.getByLabelText("Confirm password"), {
      target: { value: "first-password" },
    });
    fireEvent.click(
      within(screen.getByRole("form", { name: "Create account form" })).getByRole("button", {
        name: "Create account",
      }),
    );

    await waitFor(() => {
      expect(createClientAccountMock).toHaveBeenCalledWith({
        data: {
          email: "taylor@example.com",
          password: "first-password",
          name: "Taylor Guest",
          phone: "",
        },
      });
    });
    expect(signInWithPassword).toHaveBeenCalledWith({
      email: "taylor@example.com",
      password: "first-password",
    });
  });

  it("uses the same sign-in to grant staff access and open the operations workspace", async () => {
    const signInWithPassword = vi.fn().mockResolvedValue({ error: null });
    const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
    const onAdminAuthenticated = vi.fn();
    getSupabaseBrowserClientMock.mockReturnValue({
      auth: { signInWithPassword, signOut: vi.fn() },
      rpc,
    });

    render(
      <AccountLoginDialog
        open
        onOpenChange={vi.fn()}
        onAdminAuthenticated={onAdminAuthenticated}
      />,
    );
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "staff@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "staff-password" },
    });
    fireEvent.click(
      within(screen.getByRole("form", { name: "Sign-in form" })).getByRole("button", {
        name: "Sign in",
      }),
    );

    await waitFor(() => {
      expect(signInWithPassword).toHaveBeenCalledWith({
        email: "staff@example.com",
        password: "staff-password",
      });
      expect(rpc).toHaveBeenCalledWith("is_admin");
      expect(onAdminAuthenticated).toHaveBeenCalledOnce();
    });
  });

  it("opens the client account for a valid non-admin account", async () => {
    const signOut = vi.fn().mockResolvedValue({ error: null });
    const originalAssign = window.location.assign;
    const assign = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { assign },
    });
    getSupabaseBrowserClientMock.mockReturnValue({
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({ error: null }),
        signOut,
      },
      rpc: vi.fn().mockResolvedValue({ data: false, error: null }),
    });

    render(<AccountLoginDialog open onOpenChange={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "customer@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "customer-password" },
    });
    fireEvent.click(
      within(screen.getByRole("form", { name: "Sign-in form" })).getByRole("button", {
        name: "Sign in",
      }),
    );

    await waitFor(() => {
      expect(assign).toHaveBeenCalledWith("/account");
    });
    expect(signOut).not.toHaveBeenCalled();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { assign: originalAssign },
    });
  });
});
