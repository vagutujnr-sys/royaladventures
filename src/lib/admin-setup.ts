import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

async function getAdminClient() {
  const url = process.env["SUPABASE_URL"];
  const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !serviceRoleKey) return null;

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
      await supabase.auth.admin.inviteUserByEmail(initialAdminEmail);
    if (inviteError) throw new Error(`Could not invite the initial admin: ${inviteError.message}`);
    if (!invitation.user) throw new Error("Supabase returned no user for the admin invitation.");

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
    const supabase = await getAdminClient();
    if (!supabase) throw new Error("Admin invitations are not configured on the server.");

    const { data: userData, error: userError } = await supabase.auth.getUser(data.accessToken);
    if (userError || !userData.user) {
      throw new Error("Your administrator session could not be verified. Sign in again.");
    }

    const { data: adminEntry, error: adminError } = await supabase
      .from("admin_users")
      .select("user_id")
      .eq("user_id", userData.user.id)
      .maybeSingle();
    if (adminError) throw new Error(`Could not verify admin access: ${adminError.message}`);
    if (!adminEntry) throw new Error("Admin access is required to invite another administrator.");

    if (userData.user.email?.toLowerCase() === data.email.toLowerCase()) {
      throw new Error("Enter a different email address for the new administrator.");
    }

    const { data: invitation, error: inviteError } = await supabase.auth.admin.inviteUserByEmail(
      data.email,
    );
    if (inviteError) throw new Error(`Could not invite the administrator: ${inviteError.message}`);
    if (!invitation.user) throw new Error("Supabase returned no user for the admin invitation.");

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
