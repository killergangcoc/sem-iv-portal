import { errorResponse, json, logFailure, methodError, readJson } from "../_shared/http.ts";
import {
  createInternalAuthEmail,
  createTemporaryPassword,
  enforceRateLimit,
  normalizeStudentId,
  requireActiveAdmin,
  writeAudit,
} from "../_shared/platform.ts";

Deno.serve(async (req) => {
  const methodFailure = methodError(req);
  if (methodFailure) return methodFailure;

  try {
    const { service, actorId } = await requireActiveAdmin(req);
    if (!(await enforceRateLimit(service, `admin:${actorId}`, 60, 30))) {
      return json(req, { error: "too_many_attempts" }, 429);
    }
    const body = await readJson(req);
    if ("role" in body || "accountStatus" in body || "status" in body || "email" in body) {
      return json(req, { error: "invalid_request" }, 400);
    }

    const studentId = normalizeStudentId(body.studentId);
    const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    const rollNumber = typeof body.rollNumber === "string" ? body.rollNumber.trim() : null;
    if (!fullName || fullName.length > 160 || (rollNumber && rollNumber.length > 80)) {
      return json(req, { error: "invalid_student_details" }, 400);
    }

    const { data: existing, error: lookupError } = await service
      .from("profiles")
      .select("id")
      .eq("student_id", studentId)
      .maybeSingle();
    if (lookupError) throw new Error("profile_lookup_failed");
    if (existing) return json(req, { error: "student_id_unavailable" }, 409);

    const temporaryPassword = createTemporaryPassword();
    const { data: authData, error: authError } = await service.auth.admin.createUser({
      email: createInternalAuthEmail(),
      password: temporaryPassword,
      email_confirm: true,
    });
    if (authError || !authData.user) {
      logFailure("admin_create_auth_user_failed", authError);
      return json(req, { error: "student_creation_failed" }, 503);
    }

    const profileId = authData.user.id;
    const { error: profileError } = await service.from("profiles").insert({
      id: profileId,
      student_id: studentId,
      full_name: fullName,
      roll_number: rollNumber || null,
      role: "student",
      account_status: "pending",
      must_change_password: true,
      email: null,
      created_by: actorId,
    });

    if (profileError) {
      const { error: cleanupError } = await service.auth.admin.deleteUser(profileId);
      if (cleanupError) logFailure("admin_create_compensation_failed", cleanupError);
      if (profileError.code === "23505") {
        return json(req, { error: "student_id_unavailable" }, 409);
      }
      logFailure("admin_create_profile_failed", profileError);
      return json(req, { error: "student_creation_failed" }, 503);
    }

    try {
      await writeAudit(service, actorId, "student_account_created", "Student account created", {
        target_profile_id: profileId,
        student_id: studentId,
        initial_status: "pending",
      });
    } catch (error) {
      logFailure("admin_create_audit_failed", error);
      return json(req, { error: "student_creation_audit_failed" }, 503);
    }

    return json(req, {
      profileId,
      studentId,
      accountStatus: "pending",
      mustChangePassword: true,
      temporaryPassword,
    }, 201);
  } catch (error) {
    logFailure("admin_create_student_failed", error);
    return errorResponse(req, error);
  }
});