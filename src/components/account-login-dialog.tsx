import { useEffect, useState, type FormEvent } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getSupabaseBrowserClient } from "@/lib/supabase-client";
import { createClientAccount, recoverAccountPassword } from "@/lib/admin-setup";
import logo from "@/assets/logo.png";

export type AccountAccessMode = "sign_in" | "create_account";

type AccountLoginDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialMode?: AccountAccessMode;
  onAdminAuthenticated?: () => void;
};

export function AccountLoginDialog({
  open,
  onOpenChange,
  initialMode = "sign_in",
  onAdminAuthenticated,
}: AccountLoginDialogProps) {
  const [mode, setMode] = useState<AccountAccessMode>(initialMode);
  const [notice, setNotice] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isCreatingAccount = mode === "create_account";

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setNotice("");
    }
  }, [open, initialMode]);

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) setNotice("");
    onOpenChange(nextOpen);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);

    if (isCreatingAccount) {
      if (formData.get("password") !== formData.get("confirmPassword")) {
        setNotice("Passwords do not match.");
        return;
      }

      async function handleForgotPassword() {
        const email = (document.querySelector(
          'input[name="email"]',
        ) as HTMLInputElement | null)?.value.trim();
        if (!email) {
          setNotice("Enter your email address first.");
          return;
        }
        setIsSubmitting(true);
        setNotice("");
        try {
          await recoverAccountPassword({ data: { email } });
          setNotice("If an account exists for that email, a temporary password has been sent.");
        } catch (error) {
          setNotice(error instanceof Error ? error.message : "Password recovery could not be completed.");
        } finally {
          setIsSubmitting(false);
        }
      }

      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        setNotice("Account creation is temporarily unavailable. Please try again later.");
        return;
      }

      setIsSubmitting(true);
      setNotice("");
      try {
        const email = String(formData.get("email") ?? "").trim();
        const name = String(formData.get("name") ?? "").trim();
        const phone = String(formData.get("phone") ?? "").trim();
        await createClientAccount({
          data: {
            email,
            password: String(formData.get("password") ?? ""),
            name,
            phone,
          },
        });
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password: String(formData.get("password") ?? ""),
        });
        if (signInError) throw signInError;
        form.reset();
        handleOpenChange(false);
        window.location.assign("/account");
      } catch (error) {
        setNotice(
          error instanceof Error
            ? error.message.replace(/\bSupabase\b/gi, "account service")
            : "Account creation could not be completed.",
        );
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setNotice("Sign-in is temporarily unavailable. Please try again later.");
      return;
    }

    setIsSubmitting(true);
    setNotice("");
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: String(formData.get("email") ?? "").trim(),
        password: String(formData.get("password") ?? ""),
      });
      if (signInError) {
        setNotice(
          signInError.message === "Invalid login credentials"
            ? "Email or password is incorrect."
            : signInError.message.replace(/\bSupabase\b/gi, "account service"),
        );
        return;
      }

      const { data: isAdmin, error: accessError } = await supabase.rpc("is_admin");
      if (accessError) {
        const { error: signOutError } = await supabase.auth.signOut();
        if (signOutError) {
          setNotice(
            `Staff access could not be verified and sign-out failed: ${signOutError.message}`,
          );
          return;
        }
        setNotice(
          accessError.message.replace(/\bSupabase\b/gi, "account service") ||
            "Staff access could not be verified.",
        );
        return;
      }
      form.reset();
      handleOpenChange(false);
      if (isAdmin && onAdminAuthenticated) {
        onAdminAuthenticated();
      } else if (isAdmin) {
        window.location.assign("/admin");
      } else {
        window.location.assign("/account");
      }
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message.replace(/\bSupabase\b/gi, "account service")
          : "Sign-in could not be completed. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="account-login-dialog">
        <DialogHeader>
          <img
            className="account-login-logo"
            src={logo}
            alt="Royal Adventures Cayman"
            width="174"
            height="94"
          />
          <DialogTitle className="account-login-title">
            {isCreatingAccount ? "Create your account" : "Account login"}
          </DialogTitle>
          <DialogDescription>
            Sign in to view your bookings and rental schedules, or create an account to manage
            future rentals.
          </DialogDescription>
        </DialogHeader>

        <div className="account-access-options" role="group" aria-label="Account access">
          <button
            type="button"
            aria-pressed={!isCreatingAccount}
            disabled={isSubmitting}
            onClick={() => {
              setMode("sign_in");
              setNotice("");
            }}
          >
            Sign in
          </button>
          <button
            type="button"
            aria-pressed={isCreatingAccount}
            disabled={isSubmitting}
            onClick={() => {
              setMode("create_account");
              setNotice("");
            }}
          >
            Create account
          </button>
        </div>

        <form
          className="account-login-form"
          aria-label={isCreatingAccount ? "Create account form" : "Sign-in form"}
          onSubmit={handleSubmit}
        >
          {isCreatingAccount && (
            <label>
              Full name
              <input type="text" name="name" autoComplete="name" required />
            </label>
          )}
          {isCreatingAccount ? (
            <div className="account-registration-contact">
              <label>
                Email address
                <input type="email" name="email" autoComplete="email" required />
              </label>
              <label>
                <span className="account-login-label-copy">
                  Mobile <span className="account-login-optional">(optional)</span>
                </span>
                <input type="tel" name="phone" autoComplete="tel" />
              </label>
            </div>
          ) : (
            <label>
              Email address
              <input type="email" name="email" autoComplete="username" required />
            </label>
          )}
          {isCreatingAccount && (
            <div className="account-registration-passwords">
              <label>
                Password
                <input type="password" name="password" autoComplete="new-password" required />
              </label>
              <label>
                Confirm password
                <input
                  type="password"
                  name="confirmPassword"
                  autoComplete="new-password"
                  required
                />
              </label>
            </div>
          )}
          {!isCreatingAccount && (
            <label>
              Password
              <input type="password" name="password" autoComplete="current-password" required />
            </label>
          )}
          {notice && (
            <p className="account-login-notice" role="status">
              {notice}
            </p>
          )}
          <button className="button button-primary" type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Signing in…" : isCreatingAccount ? "Create account" : "Sign in"}
          </button>
          {!isCreatingAccount && (
            <button
              className="account-login-forgot"
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleForgotPassword()}
            >
              Forgot password?
            </button>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
