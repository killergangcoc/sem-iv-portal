import { errorResponse, json, logFailure, methodError, readJson } from "../_shared/http.ts";
import {
  createTemporaryPassword,
  enforceRateLimit,
  normalizeStudentId,
  requireActiveAdmin,
  studentProfileById,
  writeAudit,
} from "../_shared/platform.ts";
// Existing JWT tokens remain valid until their expiry after password change/deactivation.
// Immediate session revocation would require service-role keys, never placed in frontend.

const blockedDuration = "876000h";

Deno.serve(async (req) => {
  const methodFailure = methodError(req);
  if (methodFailure) return methodFailure;

  try {
    const { service, actorId } = await requireActiveAdmin(req);
    if (!(await enforceRateLimit(service, `admin:${actorId}`, 60, 20))) {
      return json(req, { error: "too_many_attempts" }, 429);
    }
    const body = await readJson(req);
    if ("password" in body || "temporaryPassword" in body || "role" in body || "status" in body) {
      return json(req, { error: "invalid_request" }, 400);
    }

    const studentId = normalizeStudentId(body.studentId);
    const profile = await studentProfileById(service, studentId);
    if (!profile || profile.role !== "student") return json(req, { error: "student_not_found" }, 404);

    const { error: gateError } = await service
      .from("profiles")
      .update({ must_change_password: true })
      .eq("id", profile.id)
      .eq("role", "student");
    if (gateError) {
      logFailure("admin_reset_gate_failed", gateError);
      return json(req, { error: "password_reset_failed" }, 503);
    }

    const temporaryPassword = createTemporaryPassword();
    const { error: authError } = await service.auth.admin.updateUserById(profile.id, {
      password: temporaryPassword,
      ban_duration: profile.account_status === "active" ? "none" : blockedDuration,
    });
    if (authError) {
      logFailure("admin_reset_auth_update_failed", authError);
      return json(req, { error: "password_reset_failed" }, 503);
    }

    try {
      await writeAudit(service, actorId, "student_password_reset", "Student password reset", {
        target_profile_id: profile.id,
        student_id: studentId,
        must_change_password: true,
      });
    } catch (error) {
      logFailure("admin_reset_audit_failed", error);
      return json(req, { error: "password_reset_audit_failed" }, 503);
    }

    return json(req, {
      studentId,
      temporaryPassword,
      mustChangePassword: true,
    });
  } catch (error) {
    logFailure("admin_reset_student_password_failed", error);
    return errorResponse(req, error);
  }
});