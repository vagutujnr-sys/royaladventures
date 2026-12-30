import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

async function getAdminClient() {
  const url = process.env["SUPABASE_URL"];
  const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !serviceRoleKey) return null;

  const payloadSegment = serviceRoleKey.split(".")[1];
  if (payloadSegment) {
    try {
      const payload = JSON.parse(
        Buffer.from(payloadSegment.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"),
      ) as { role?: string };
      if (payload.role !== "service_role") {
        throw new Error("SUPABASE_SERVICE_ROLE_KEY must be the Supabase service-role key.");
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes("service-role")) throw error;
    }
  }

  const { createClient } = await import("@supabase/supabase-js");
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function setupTokenMatches(supplied: string, expected: string) {
  const { createHash, timingSafeEqual } = await import("node:crypto");
  const suppliedHash = createHash("sha256").update(supplied).digest();
  const expectedHash = createHash("sha256").update(expected).digest();
  return timingSafeEqual(suppliedHash, expectedHash);
}

async function sendAdminInvitationEmail(email: string, actionLink: string) {
  const apiKey = process.env["RESEND_API_KEY"]?.trim();
  const from = process.env["RESEND_FROM_EMAIL"]?.trim();
  if (!apiKey || !from) {
    throw new Error("RESEND_API_KEY and RESEND_FROM_EMAIL must be configured on the server.");
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: email,
      subject: "Set up your Royal Admin account",
      html: `<!doctype html><html><body style="margin:0;padding:24px;background:#f3f6f8;font-family:Arial,sans-serif;color:#374151;"><div style="max-width:560px;margin:0 auto;padding:32px;background:#fff;border-radius:14px;"><h1 style="color:#0b2942;">Welcome to Royal Admin</h1><p>You have been invited to manage Royal Adventures Cayman.</p><p><a href="${actionLink}" style="display:inline-block;padding:13px 18px;border-radius:8px;background:#087e8b;color:#fff;text-decoration:none;font-weight:bold;">Set up my administrator account</a></p><p>If the button does not work, use this link:</p><p style="word-break:break-all;">${actionLink}</p></div></body></html>`,
      tags: [{ name: "email_type", value: "admin_invitation" }],
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const responseBody = await response.text();
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const result = JSON.parse(responseBody) as { message?: string };
      detail = result.message ?? detail;
    } catch {}
    throw new Error(`Resend rejected the administrator invitation (HTTP ${response.status}): ${detail}`);
  }
}

async function sendTemporaryPasswordEmail(email: string, temporaryPassword: string) {
  const apiKey = process.env["RESEND_API_KEY"]?.trim();
  const from = process.env["RESEND_FROM_EMAIL"]?.trim();
  if (!apiKey || !from) {
    throw new Error("RESEND_API_KEY and RESEND_FROM_EMAIL must be configured on the server.");
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: email,
      subject: "Your temporary Royal Adventures password",
      html: `<!doctype html><html><body style="margin:0;padding:24px;background:#f3f6f8;font-family:Arial,sans-serif;color:#374151;"><div style="max-width:560px;margin:0 auto;padding:32px;background:#fff;border-radius:14px;"><h1 style="color:#0b2942;">Temporary password</h1><p>A temporary password was created for your Royal Adventures account.</p><p style="padding:14px;background:#eef5f8;border-radius:8px;font-size:18px;font-weight:bold;letter-spacing:1px;">${temporaryPassword}</p><p>Sign in with this password, then change it immediately from your account area.</p><p>If you did not request this, contact the team immediately.</p></div></body></html>`,
      tags: [{ name: "email_type", value: "temporary_password" }],
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const responseBody = await response.text();
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const result = JSON.parse(responseBody) as { message?: string };
      detail = result.message ?? detail;
    } catch {}
    throw new Error(`Resend rejected the temporary password email (HTTP ${response.status}): ${detail}`);
  }
}

export const createClientAccount = createServerFn({ method: "POST" })
  .validator(
    z.object({
      email: z.string().trim().email().max(254),
      password: z.string().min(8).max(128),
      name: z.string().trim().min(1).max(100),
      phone: z.string().trim().max(30).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const supabase = await getAdminClient();
    if (!supabase) {
      throw new Error("Account creation is temporarily unavailable. Please try again later.");
    }

    const { data: created, error } = await supabase.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: {
        full_name: data.name,
        phone: data.phone ?? "",
      },
    });
    if (error) {
      if (/already/i.test(error.message)) {
        throw new Error("An account already exists for this email address.");
      }
      throw new Error(`Could not create the account: ${error.message}`);
    }
    if (!created.user) throw new Error("The account service did not return a new account.");
    return { email: data.email };
  });

export const recoverAccountPassword = createServerFn({ method: "POST" })
  .validator(z.object({ email: z.string().trim().email().max(254) }))
  .handler(async ({ data }) => {
    const supabase = await getAdminClient();
    if (!supabase) return { sent: false };

    const { data: usersData, error: listError } = await supabase.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
    if (listError) throw new Error(`Could not look up the account: ${listError.message}`);
    const target = usersData.users.find(
      (user) => user.email?.toLowerCase() === data.email.toLowerCase(),
    );
    if (!target) return { sent: false };

    const { randomBytes } = await import("node:crypto");
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
    const temporaryPassword = Array.from(randomBytes(18), (byte) =>
      alphabet.charAt(byte % alphabet.length),
    ).join("");
    const { error: updateError } = await supabase.auth.admin.updateUserById(target.id, {
      password: temporaryPassword,
    });
    if (updateError) throw new Error(`Could not update the account password: ${updateError.message}`);

    await sendTemporaryPasswordEmail(target.email ?? data.email, temporaryPassword);
    return { sent: true };
  });

async function requireCurrentAdmin(accessToken: string) {
  const supabase = await getAdminClient();
  if (!supabase) throw new Error("Admin account management is not configured on the server.");

  const url = process.env["SUPABASE_URL"];
  const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !serviceRoleKey) throw new Error("Admin account management is not configured.");

  const { createClient } = await import("@supabase/supabase-js");
  const requester = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  const { data: userData, error: userError } = await requester.auth.getUser(accessToken);
  if (userError || !userData.user) {
    throw new Error("Your administrator session could not be verified. Sign in again.");
  }

  const { data: isAdmin, error: adminError } = await requester.rpc("is_admin");
  if (adminError) throw new Error(`Could not verify admin access: ${adminError.message}`);
  if (isAdmin !== true) throw new Error("Admin access is required.");
  return { supabase, userId: userData.user.id };
}

export const getInitialAdminSetupState = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = await getAdminClient();
  const setupToken = process.env["ADMIN_SETUP_TOKEN"];
  if (!supabase || !setupToken || setupToken.length < 32) {
    return { state: "not_configured" as const };
  }

  const { data: isOpen, error } = await supabase.rpc("admin_setup_is_open");
  if (error?.code === "PGRST202") return { state: "database_setup_required" as const };
  if (error) throw new Error(`Could not check initial admin setup: ${error.message}`);

  return { state: isOpen ? ("open" as const) : ("closed" as const) };
});

export const createInitialAdmin = createServerFn({ method: "POST" })
  .validator(z.object({ setupToken: z.string().min(32).max(512) }))
  .handler(async ({ data }) => {
    const expectedToken = process.env["ADMIN_SETUP_TOKEN"];
    const initialAdminEmail = process.env["INITIAL_ADMIN_EMAIL"];
    const supabase = await getAdminClient();
    if (!expectedToken || expectedToken.length < 32 || !supabase) {
      throw new Error("Initial admin setup is not configured on the server.");
    }
    if (!initialAdminEmail || !z.string().email().safeParse(initialAdminEmail).success) {
      throw new Error("Set a valid initial admin email in the server environment.");
    }
    if (!(await setupTokenMatches(data.setupToken, expectedToken))) {
      throw new Error("The setup token is not valid.");
    }

    const { data: isOpen, error: stateError } = await supabase.rpc("admin_setup_is_open");
    if (stateError?.code === "PGRST202") {
      throw new Error("Apply the Supabase migrations before creating the initial admin.");
    }
    if (stateError) throw new Error(`Could not check initial admin setup: ${stateError.message}`);
    if (!isOpen) throw new Error("Initial admin setup has already been completed.");

    const { data: invitation, error: inviteError } =
      await supabase.auth.admin.generateLink({
        type: "invite",
        email: initialAdminEmail,
        options: {
          redirectTo: "https://royaladventurescayman.com/admin",
        },
      });
    if (inviteError) throw new Error(`Could not create the initial admin invitation: ${inviteError.message}`);
    if (!invitation.user || !invitation.properties?.action_link) {
      throw new Error("Supabase did not return an invitation link for the initial admin.");
    }
    try {
      await sendAdminInvitationEmail(initialAdminEmail, invitation.properties.action_link);
    } catch (error) {
      await supabase.auth.admin.deleteUser(invitation.user.id);
      throw error;
    }

    const { error: claimError } = await supabase.rpc("claim_initial_admin", {
      p_user_id: invitation.user.id,
    });
    if (claimError) {
      throw new Error(
        `The invitation was sent, but granting admin access failed: ${claimError.message}`,
      );
    }

    return { email: initialAdminEmail };
  });

export const inviteAdditionalAdmin = createServerFn({ method: "POST" })
  .validator(
    z.object({
      email: z.string().trim().email().max(254),
      accessToken: z.string().min(20).max(4096),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, userId } = await requireCurrentAdmin(data.accessToken);
    const { data: currentUser } = await supabase.auth.admin.getUserById(userId);
    if (currentUser.user?.email?.toLowerCase() === data.email.toLowerCase()) {
      throw new Error("Enter a different email address for the new administrator.");
    }

    const { data: invitation, error: inviteError } =
      await supabase.auth.admin.generateLink({
        type: "invite",
        email: data.email,
        options: {
          redirectTo: "https://royaladventurescayman.com/admin",
        },
      });
    if (inviteError) throw new Error(`Could not create the administrator invitation: ${inviteError.message}`);
    if (!invitation.user || !invitation.properties?.action_link) {
      throw new Error("Supabase did not return an invitation link for the administrator.");
    }
    try {
      await sendAdminInvitationEmail(data.email, invitation.properties.action_link);
    } catch (error) {
      await supabase.auth.admin.deleteUser(invitation.user.id);
      throw error;
    }

    const { error: grantError } = await supabase
      .from("admin_users")
      .insert({ user_id: invitation.user.id });
    if (grantError) {
      const { error: cleanupError } = await supabase.auth.admin.deleteUser(invitation.user.id);
      if (cleanupError) {
        throw new Error(
          `Could not grant admin access: ${grantError.message}. The invited account could not be removed: ${cleanupError.message}`,
        );
      }
      throw new Error(
        `Could not grant admin access: ${grantError.message}. The invitation was canceled.`,
      );
    }

    return { email: data.email };
  });

export const createAdminAccount = createServerFn({ method: "POST" })
  .validator(
    z.object({
      email: z.string().trim().email().max(254),
      password: z.string().min(8).max(128),
      accessToken: z.string().min(20).max(4096),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase } = await requireCurrentAdmin(data.accessToken);
    const { data: created, error } = await supabase.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
    });
    if (error) throw new Error(`Could not create the administrator: ${error.message}`);
    if (!created.user) throw new Error("Supabase did not return the new administrator.");

    const { error: grantError } = await supabase.rpc("admin_grant_access", {
      p_user_id: created.user.id,
    });
    if (grantError) {
      await supabase.auth.admin.deleteUser(created.user.id);
      throw new Error(`Could not grant admin access: ${grantError.message}`);
    }

    const anonKey =
      process.env["SUPABASE_ANON_KEY"]?.trim() ??
      process.env["VITE_SUPABASE_ANON_KEY"]?.trim();
    if (anonKey) {
      const { createClient } = await import("@supabase/supabase-js");
      const verificationClient = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { error: loginError } = await verificationClient.auth.signInWithPassword({
        email: data.email,
        password: data.password,
      });
      if (loginError) {
        throw new Error(
          `The administrator account was created, but login verification failed: ${loginError.message}`,
        );
      }
    }
    return { email: data.email };
  });

export const deleteAdminAccount = createServerFn({ method: "POST" })
  .validator(
    z.object({
      userId: z.string().uuid(),
      accessToken: z.string().min(20).max(4096),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, userId } = await requireCurrentAdmin(data.accessToken);
    if (data.userId === userId) throw new Error("You cannot delete your own administrator account.");

    const { error: deleteError } = await supabase.auth.admin.deleteUser(data.userId);
    if (deleteError) throw new Error(`Could not delete the administrator account: ${deleteError.message}`);
  });

export const updateAdminAccountPassword = createServerFn({ method: "POST" })
  .validator(
    z.object({
      userId: z.string().uuid(),
      password: z.string().min(8).max(128),
      accessToken: z.string().min(20).max(4096),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase, userId } = await requireCurrentAdmin(data.accessToken);
    const { data: adminRows, error: adminError } = await supabase.rpc("admin_list_ids");
    if (adminError) throw new Error(`Could not verify the administrator account: ${adminError.message}`);
    const adminIds = Array.isArray(adminRows)
      ? adminRows.map((row: { user_id: string }) => row.user_id)
      : [];
    if (!adminIds.includes(data.userId)) {
      throw new Error("The selected account is not an administrator.");
    }
    if (data.userId === userId) {
      throw new Error("Use the current-account password form to update your own password.");
    }

    const { error } = await supabase.auth.admin.updateUserById(data.userId, {
      password: data.password,
    });
    if (error) throw new Error(`Could not update the administrator password: ${error.message}`);
  });

export const updateClientAccountPassword = createServerFn({ method: "POST" })
  .validator(
    z.object({
      userId: z.string().uuid(),
      password: z.string().min(8).max(128),
      accessToken: z.string().min(20).max(4096),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase } = await requireCurrentAdmin(data.accessToken);
    const { data: adminRows, error: adminError } = await supabase.rpc("admin_list_ids");
    if (adminError) throw new Error(`Could not verify the account type: ${adminError.message}`);
    const adminIds = Array.isArray(adminRows)
      ? adminRows.map((row: { user_id: string }) => row.user_id)
      : [];
    if (adminIds.includes(data.userId)) {
      throw new Error("Administrator passwords must be updated from Admin Accounts.");
    }

    const { error } = await supabase.auth.admin.updateUserById(data.userId, {
      password: data.password,
    });
    if (error) throw new Error(`Could not update the client password: ${error.message}`);
  });

export const listManagedAccounts = createServerFn({ method: "POST" })
  .validator(z.object({ accessToken: z.string().min(20).max(4096) }))
  .handler(async ({ data }) => {
    const { supabase } = await requireCurrentAdmin(data.accessToken);
    const [{ data: authData, error: authError }, { data: adminRows, error: adminError }] =
      await Promise.all([
        supabase.auth.admin.listUsers({ page: 1, perPage: 1000 }),
        supabase.rpc("admin_list_ids"),
      ]);
    if (authError) throw new Error(`Could not load account users: ${authError.message}`);
    if (adminError) throw new Error(`Could not load administrator accounts: ${adminError.message}`);
    const adminIds = new Set(
      (Array.isArray(adminRows) ? adminRows : []).map((row: { user_id: string }) => row.user_id),
    );
    return (authData.users ?? []).map((user) => ({
      id: user.id,
      email: user.email ?? "",
      createdAt: user.created_at,
      lastSignInAt: user.last_sign_in_at,
      isAdmin: adminIds.has(user.id),
    }));
  });

export const deleteClientAccount = createServerFn({ method: "POST" })
  .validator(
    z.object({
      userId: z.string().uuid(),
      accessToken: z.string().min(20).max(4096),
    }),
  )
  .handler(async ({ data }) => {
    const { supabase } = await requireCurrentAdmin(data.accessToken);
    const { data: adminRows, error: adminError } = await supabase.rpc("admin_list_ids");
    if (adminError) throw new Error(`Could not verify the account type: ${adminError.message}`);
    const adminIds = Array.isArray(adminRows)
      ? adminRows.map((row: { user_id: string }) => row.user_id)
      : [];
    if (adminIds.includes(data.userId)) {
      throw new Error("Administrator accounts must be deleted from Admin Accounts.");
    }

    const { error } = await supabase.auth.admin.deleteUser(data.userId);
    if (error) throw new Error(`Could not delete the client account: ${error.message}`);
  });
