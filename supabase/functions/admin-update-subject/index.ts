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

    const updates: Record<string, unknown> = {};
    if (typeof body.name === "string") {
      const name = body.name.trim();
      if (!name || name.length > 160) return json(req, { error: "invalid_subject_name" }, 400);
      updates.name = name;
    }
    if (typeof body.subject_code === "string" || body.subject_code === null) {
      updates.subject_code = body.subject_code ? body.subject_code.trim().toUpperCase() : null;
      if (updates.subject_code && !/^[A-Z0-9]{2,20}$/.test(updates.subject_code as string)) {
        return json(req, { error: "invalid_subject_code" }, 400);
      }
    }
    if (typeof body.description === "string") updates.description = body.description.trim() || null;
    if (typeof body.is_visible === "boolean") updates.is_visible = body.is_visible;

    if (Object.keys(updates).length === 0) return json(req, { error: "invalid_request" }, 400);

    const { data: subject, error } = await service
      .from("subjects")
      .update(updates)
      .eq("id", subjectId)
      .select("id, name, subject_code, is_visible, updated_at")
      .maybeSingle();
    if (error || !subject) return json(req, { error: "subject_unavailable" }, 404);

    try {
      await writeAudit(service, actorId, "subject_updated", "Subject updated", {
        target_subject_id: subject.id,
        changes: updates,
      });
    } catch (error) {
      logFailure("admin_update_subject_audit_failed", error);
    }

    return json(req, subject);
  } catch (error) {
    logFailure("admin_update_subject_failed", error);
    return errorResponse(req, error);
  }
});