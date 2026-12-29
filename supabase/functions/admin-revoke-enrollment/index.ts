import { errorResponse, json, logFailure, methodError, readJson } from "../_shared/http.ts";
import { enforceRateLimit, requireActiveAdmin, writeAudit } from "../_shared/platform.ts";

Deno.serve(async (req) => {
  const methodFailure = methodError(req);
  if (methodFailure) return methodFailure;

  try {
    const { service, actorId } = await requireActiveAdmin(req);
    if (!(await enforceRateLimit(service, `admin:${actorId}`, 60, 30))) {
      return json(req, { error: "too_many_attempts" }, 429);
    }
    const body = await readJson(req);

    const studentId = typeof body.studentId === "string" ? body.studentId.trim() : "";
    const subjectId = typeof body.subjectId === "string" ? body.subjectId.trim() : "";

    // Validate UUID formats
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(studentId)) {
      return json(req, { error: "invalid_student_id" }, 400);
    }
    if (!uuidRegex.test(subjectId)) {
      return json(req, { error: "invalid_subject_id" }, 400);
    }

    // Verify the student exists and has role = 'student'
    const { data: student, error: studentError } = await service
      .from("profiles")
      .select("id, student_id, role, account_status")
      .eq("id", studentId)
      .maybeSingle();
    if (studentError) throw new Error("student_lookup_failed");
    if (!student) return json(req, { error: "student_not_found" }, 404);
    if (student.role !== "student") return json(req, { error: "not_a_student" }, 403);
    if (student.account_status !== "active") return json(req, { error: "student_inactive" }, 403);

    // Verify the subject exists (allow revocation even if soft-deleted)
    const { data: subject, error: subjectError } = await service
      .from("subjects")
      .select("id, name, subject_code, is_visible, deleted_at")
      .eq("id", subjectId)
      .maybeSingle();
    if (subjectError) throw new Error("subject_lookup_failed");
    if (!subject) return json(req, { error: "subject_not_found" }, 404);

    // Delete only the specified student-subject pair
    // This is idempotent - no error if no rows match (repeated revocation)
    const { error: deleteError } = await service.from("student_subjects")
      .delete()
      .eq("student_profile_id", studentId)
      .eq("subject_id", subjectId);

    if (deleteError) throw new Error("enrollment_delete_failed");

    // If no rows were deleted, it's still idempotent - not an error
    // Audit successful revocation using writeAudit()
    try {
      await writeAudit(service, actorId, "enrollment_revoked", "Student revoked subject enrollment", {
        student_id: studentId,
        subject_id: subjectId,
      });
    } catch (auditError) {
      logFailure("admin_revoke_enrollment_audit_failed", auditError);
      // Per requirements: do not silently report success if audit fails
      return json(req, {
        error: "enrollment_audit_failed",
        message: "Enrollment revoked but audit logging failed.",
        student_id: studentId,
        subject_id: subjectId
      }, 503);
    }

    return json(req, {
      message: "Enrollment revoked successfully",
      student_id: studentId,
      subject_id: subjectId,
      idempotent: true
    }, 200);
  } catch (error) {
    logFailure("admin_revoke_enrollment_operation_failed", error);
    return errorResponse(req, error);
  }
});