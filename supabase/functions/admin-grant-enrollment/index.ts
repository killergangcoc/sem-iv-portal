import { errorResponse, json, logFailure, methodError, readJson } from "../_shared/http.ts";
import { enforceRateLimit, normalizeStudentId, requireActiveAdmin, writeAudit } from "../_shared/platform.ts";

Deno.serve(async (req) => {

// Deno.serve(async (req) => {
import { enforceRateLimit, normalizeStudentId, requireActiveAdmin, writeAudit } from "../_shared/platform.ts";



Deno.serve(async (req) => {
  const methodFailure = methodError(req);
  if (methodFailure) return methodFailure;

  try {
    const { service, actorId } = await requireActiveAdmin(req);
    if (!(await enforceRateLimit(service, `admin:${actorId}`, 60, 30))) {
      return json(req, { error: "too_many_attempts" }, 429);
    }
    const body = await readJson(req);

    const studentId = normalizeStudentId(body.studentId);
    const subjectId = typeof body.subjectId === "string" ? body.subjectId.trim() : "";

    // Validate subjectId as UUID before database query.
// studentId is a custom student identifier, not a UUID.
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(subjectId)) {
    // Verify student exists and is active.
    const { data: studentProfile, error: studentProfileError } = await service
      .from("profiles")
      .select("id, role, account_status")
      .eq("student_id", studentId)
      .maybeSingle();

    if (studentProfileError) throw new Error("profile_lookup_failed");

    if (!studentProfile || studentProfile.role !== "student") {
      return json(req, { error: "student_not_found" }, 404);
    }

    if (studentProfile.account_status !== "active") {
      return json(req, { error: "student_not_active" }, 403);
    }

    // Verify subject exists and is visible.
    const { data: subject, error: subjectError } = await service
      .from("subjects")
      .select("id, is_visible, deleted_at")
      .eq("id", subjectId)
      .maybeSingle();

    if (subjectError) throw new Error("subject_lookup_failed");

    if (!subject || subject.deleted_at) {
      return json(req, { error: "subject_unavailable" }, 404);
    }

    if (!subject.is_visible) {
      return json(req, { error: "subject_hidden" }, 404);
    }

    // Insert enrollment using the verified composite unique constraint.
      // Insert enrollment using the verified composite unique constraint.
      const { data: enrollment, error: enrollmentError } = await service
        .from("student_subjects")
      .upsert(
        {
          student_profile_id: studentProfileId,
          subject_id: subjectId,
        },
        {
          onConflict: "student_profile_id,subject_id",
          ignoreDuplicates: true,
        }
      )
      .select()
      .maybeSingle();

      if (enrollmentError) {
      logFailure("admin_grant_enrollment_failed", enrollmentError);
      return json(req, { error: "enrollment_failed" }, 503);
    }

    // Audit only when a new enrollment was actually inserted.
    if (enrollment) {
      try {
        await writeAudit(
          service,
          actorId,
          "student_enrollment_granted",
          "Enrollment granted",
          {
            target_profile_id: studentProfileId,
            student_id: studentId,
            subject_id: subjectId,
          }
        );
      } catch (auditError) {
        logFailure("admin_grant_enrollment_audit_failed", auditError);
      }
    }
        //
    }
    return json(req, {
      studentId,
      subjectId,
      enrolled: true,
    }, 200);
  } catch (error) {
//
        //
        return json(req, { error: "enrollment_audit_failed" }, 503);
      }

      return json(req, {
        message: "Enrollment granted successfully",
        student_id: studentId,
        subject_id: subjectId
      }, 201);
    }

    //
      // Delete only the specified student-subject pair
      const { error: deleteError } = await service.from("student_subjects")
        .delete()
        .eq("student_profile_id", studentId)
        .eq("subject_id", subjectId);

      if (deleteError) throw new Error("enrollment_delete_failed");

      // Audit successful revocation using writeAudit()
      try {
        await writeAudit(service, actorId, "enrollment_revoked", "Student revoked subject enrollment", {
          student_id: studentId,
          subject_id: subjectId,
        });
      } catch (auditError) {
        logFailure("admin_revoke_enrollment_audit_failed", auditError);
        // Note: We do not rollback the delete on audit failure per requirements
        // The operation was performed; audit failure is logged and reported
        return json(req, {
          error: "enrollment_audit_failed",
          message: "Enrollment revoked but audit logging failed."
        }, 503);
      }

      // Repeated revocation is idempotent - no error if no rows deleted
      return json(req, {
        message: "Enrollment revoked successfully",
        student_id: studentId,
        subject_id: subjectId,
        idempotent: true
      }, 200);
    }

    //
  } catch (error) {
    logFailure("admin_grant_enrollment_failed", error);
    return errorResponse(req, error);
  }
});