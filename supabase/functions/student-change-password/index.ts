import { errorResponse, json, logFailure, methodError, readJson } from "../_shared/http.ts";
import { bearerToken, createPublicClient, createServiceClient, enforceRateLimit, writeAudit } from "../_shared/platform.ts";

function requiredEnv(name: string): string {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new Error("server_configuration_error");
  return value;
}

Deno.serve(async (req) => {
  const methodFailure = methodError(req);
  if (methodFailure) return methodFailure;

  try {
    const token = bearerToken(req);
    const publicClient = createPublicClient();
    const { data: authData, error: authError } = await publicClient.auth.getUser(token);
    if (authError || !authData.user) return json(req, { error: "unauthorized" }, 401);

    const service = createServiceClient();
    const { data: profile, error: profileError } = await service
      .from("profiles")
      .select("id, role, account_status")
      .eq("id", authData.user.id)
      .maybeSingle();
    if (profileError) throw new Error("profile_lookup_failed");
    if (!profile || profile.role !== "student" || profile.account_status !== "active") {
      return json(req, { error: "account_unavailable" }, 403);
    }
    if (!(await enforceRateLimit(service, `password-change:${profile.id}`, 3600, 10))) {
      return json(req, { error: "too_many_attempts" }, 429);
    }

    const body = await readJson(req);
    const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
    if (!currentPassword || newPassword.length < 12 || newPassword.length > 72) {
      return json(req, { error: "invalid_password" }, 400);
    }

    const passwordResponse = await fetch(new URL("/auth/v1/user", requiredEnv("SUPABASE_URL")), {
      method: "PUT",
      headers: {
        apikey: requiredEnv("SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEY"),
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ password: newPassword, current_password: currentPassword }),
    });
    if (!passwordResponse.ok) {
      const status = passwordResponse.status >= 500 ? 503 : 400;
      return json(req, { error: "password_change_failed" }, status);
    }

    const { error: clearError } = await service
      .from("profiles")
      .update({ must_change_password: false })
      .eq("id", profile.id)
      .eq("role", "student")
      .eq("account_status", "active");
    if (clearError) {
      logFailure("student_password_flag_update_failed", clearError);
      return json(req, { error: "password_changed_access_refresh_required" }, 503);
    }

    try {
      await writeAudit(service, profile.id, "student_password_changed", "Student changed password", {});
    } catch (error) {
      logFailure("student_password_change_audit_failed", error);
    }

    return json(req, { passwordChanged: true, mustChangePassword: false });
  } catch (error) {
    logFailure("student_change_password_failed", error);
    return errorResponse(req, error);
  }
});