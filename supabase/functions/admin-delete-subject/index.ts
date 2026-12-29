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
    const subjectId = typeof body.subjectId === "string" ? body.subjectId : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(subjectId)) {
      return json(req, { error: "subject_unavailable" }, 404);
    }

    const { error } = await service.from("subjects").update({ deleted_at: new Date().toISOString() }).eq("id", subjectId);
    if (error) throw new Error("subject_deletion_failed");

    try {
      await writeAudit(service, actorId, "subject_deleted", "Subject deleted", {
        target_subject_id: subjectId,
      });
    } catch (error) {
      logFailure("admin_delete_subject_audit_failed", error);
    }

    return json(req, { deleted: true });
  } catch (error) {
    logFailure("admin_delete_subject_failed", error);
    return errorResponse(req, error);
  }
});