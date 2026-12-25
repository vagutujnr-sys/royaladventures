import { useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { LockKeyhole, ShieldCheck } from "lucide-react";
import logo from "@/assets/logo.png";
import { createInitialAdmin, getInitialAdminSetupState } from "@/lib/admin-setup";

export const Route = createFileRoute("/admin_/setup")({
  head: () => ({
    meta: [
      { title: "Initial Admin Setup | Royal Adventures Cayman" },
      {
        name: "description",
        content: "One-time setup for the Royal Adventures Cayman administrator account.",
      },
    ],
  }),
  loader: () => getInitialAdminSetupState(),
  component: AdminSetupPage,
});

function AdminSetupPage() {
  const initialState = Route.useLoaderData();
  const [setupToken, setSetupToken] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [setupState, setSetupState] = useState(initialState.state);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setErrorMessage("");

    try {
      const result = await createInitialAdmin({ data: { setupToken } });
      setInviteEmail(result.email);
      setSetupToken("");
      setSetupState("closed");
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Admin setup could not be completed.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="admin-setup-page">
      <div className="admin-setup-shell">
        <a className="admin-setup-brand" href="/" aria-label="Royal Adventures Cayman home">
          <img src={logo} alt="Royal Adventures Cayman" />
        </a>
        <section className="admin-setup-card" aria-labelledby="admin-setup-title">
          <span className="admin-setup-icon">
            {setupState === "closed" ? <ShieldCheck size={20} /> : <LockKeyhole size={20} />}
          </span>
          <p className="admin-eyebrow">SECURE ACCOUNT SETUP</p>
          <h1 id="admin-setup-title">Create the initial admin</h1>
          <p className="admin-setup-description">
            This one-time setup sends an account invitation. The administrator chooses their
            password through Supabase Auth.
          </p>

          {setupState === "open" && !inviteEmail && (
            <form className="admin-setup-form" onSubmit={handleSubmit}>
              <label htmlFor="admin-setup-token">One-time setup token</label>
              <input
                id="admin-setup-token"
                type="password"
                autoComplete="off"
                required
                minLength={32}
                value={setupToken}
                onChange={(event) => setSetupToken(event.target.value)}
              />
              <button className="admin-primary-action" type="submit" disabled={submitting}>
                {submitting ? "Sending invitation..." : "Create admin invitation"}
              </button>
            </form>
          )}

          {setupState === "not_configured" && (
            <p className="admin-setup-message" role="status">
              Server setup is not configured. Add the private Supabase service key and one-time
              setup token to the server environment.
            </p>
          )}
          {setupState === "database_setup_required" && (
            <p className="admin-setup-message" role="status">
              Apply the Supabase booking and initial-admin migrations before using this page.
            </p>
          )}
          {setupState === "closed" && (
            <p className="admin-setup-message" role="status">
              {inviteEmail
                ? `Invitation sent to ${inviteEmail}. Follow the email link to finish account setup.`
                : "Initial admin setup has already been completed."}
            </p>
          )}
          {errorMessage && (
            <p className="admin-setup-error" role="alert">
              {errorMessage}
            </p>
          )}
          <a className="admin-setup-back" href="/">
            Back to website
          </a>
        </section>
      </div>
    </div>
  );
}
