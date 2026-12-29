import { errorResponse, json, logFailure, methodError, readJson } from "../_shared/http.ts";
import {
  createDummyAuthEmail,
  createPublicClient,
  createServiceClient,
  enforceRateLimit,
  normalizeStudentId,
  requestIp,
  studentProfileById,
  writeAudit,
} from "../_shared/platform.ts";

const genericFailure = { error: "invalid_credentials_or_account_unavailable" };

Deno.serve(async (req) => {
  const methodFailure = methodError(req);
  if (methodFailure) return methodFailure;

  try {
    const body = await readJson(req);
    const studentId = normalizeStudentId(body.studentId);
    const password = typeof body.password === "string" ? body.password : "";
    if (!password || password.length > 72) return json(req, genericFailure, 401);

    const service = createServiceClient();
    const ip = requestIp(req);
    const ipAllowed = await enforceRateLimit(service, `ip:${ip}`, 300, 20);
    if (!ipAllowed) return json(req, { error: "too_many_attempts" }, 429);

    const profile = await studentProfileById(service, studentId);
    if (profile) {
      const accountAllowed = await enforceRateLimit(
        service,
        `student:${profile.id}`,
        900,
        8,
      );
      if (!accountAllowed) return json(req, { error: "too_many_attempts" }, 429);
    }

    let email = createDummyAuthEmail();
    if (profile?.role === "student") {
      const { data: authData, error: authLookupError } = await service.auth.admin.getUserById(profile.id);
      if (authLookupError) throw new Error("auth_identity_lookup_failed");
      email = authData.user.email ?? email;
    }

    const publicClient = createPublicClient();
    const { data: loginData, error: loginError } = await publicClient.auth.signInWithPassword({
      email,
      password,
    });
    if (loginError || !loginData.session) return json(req, genericFailure, 401);

    if (!profile || profile.role !== "student") {
      await service.auth.admin.signOut(loginData.session.access_token, "global");
      return json(req, genericFailure, 401);
    }
    if (profile.account_status !== "active") {
      await service.auth.admin.signOut(loginData.session.access_token, "global");
      if (profile.account_status === "pending") {
        return json(req, { error: "approval_pending" }, 403);
      }
      return json(req, genericFailure, 401);
    }

    try {
      await writeAudit(service, profile.id, "student_login", "Student signed in", {});
    } catch (error) {
      logFailure("student_login_audit_failed", error);
    }

    return json(req, {
      access_token: loginData.session.access_token,
      refresh_token: loginData.session.refresh_token,
      expires_at: loginData.session.expires_at,
      expires_in: loginData.session.expires_in,
      token_type: loginData.session.token_type,
      mustChangePassword: profile.must_change_password === true,
    });
  } catch (error) {
    logFailure("student_login_failed", error);
    return errorResponse(req, error);
  }
});