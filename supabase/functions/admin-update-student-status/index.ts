import { errorResponse, json, logFailure, methodError, readJson } from "../_shared/http.ts";
import { enforceRateLimit, normalizeStudentId, requireActiveAdmin, studentProfileById, writeAudit } from "../_shared/platform.ts";

const validStatuses = new Set(["pending", "active", "inactive"]);
// Existing JWT tokens remain valid until their expiry after deactivation.
// Immediate session revocation would require service-role keys, never placed in frontend.
const blockedDuration = "876000h";

Deno.serve(async (req) => {
  const methodFailure = methodError(req);
  if (methodFailure) return methodFailure;

  try {
    const { service, actorId } = await requireActiveAdmin(req);
    if (!(await enforceRateLimit(service, `admin:${actorId}`, 60, 30))) {
      return json(req, { error: "too_many_attempts" }, 429);
    }
    const body = await readJson(req);
    if ("role" in body || !validStatuses.has(String(body.status))) {
      return json(req, { error: "invalid_status" }, 400);
    }

    const studentId = normalizeStudentId(body.studentId);
    const profile = await studentProfileById(service, studentId);
    if (!profile || profile.role !== "student") return json(req, { error: "student_not_found" }, 404);

    const nextStatus = body.status as "pending" | "active" | "inactive";
    const { error: authError } = await service.auth.admin.updateUserById(profile.id, {
      ban_duration: nextStatus === "active" ? "none" : blockedDuration,
    });
    if (authError) {
      logFailure("admin_status_auth_update_failed", authError);
      return json(req, { error: "status_update_failed" }, 503);
    }

    const { data: updated, error: profileError } = await service
      .from("profiles")
      .update({ account_status: nextStatus })
      .eq("id", profile.id)
      .eq("role", "student")
      .select("id, student_id, account_status, must_change_password, updated_at")
      .maybeSingle();
    if (profileError || !updated) {
      logFailure("admin_status_profile_update_failed", profileError);
      return json(req, { error: "status_update_failed" }, 503);
    }

    await writeAudit(service, actorId, "student_status_changed", "Student account status changed", {
      target_profile_id: profile.id,
      student_id: studentId,
      account_status: nextStatus,
    });

    return json(req, {
      studentId,
      accountStatus: updated.account_status,
      mustChangePassword: updated.must_change_password,
      updatedAt: updated.updated_at,
    });
  } catch (error) {
    logFailure("admin_update_student_status_failed", error);
    return errorResponse(req, error);
  }
});