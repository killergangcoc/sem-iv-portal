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
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const subjectCode = typeof body.subject_code === "string" ? body.subject_code.trim().toUpperCase() : null;
    const description = typeof body.description === "string" ? body.description.trim() : null;
    if (!name || name.length > 160) return json(req, { error: "invalid_subject_name" }, 400);
    if (subjectCode && !/^[A-Z0-9]{2,20}$/.test(subjectCode)) {
      return json(req, { error: "invalid_subject_code" }, 400);
    }

    const { data: existing, error: lookupError } = await service
      .from("subjects")
      .select("id")
      .eq("subject_code", subjectCode ?? "")
      .maybeSingle();
    if (lookupError) throw new Error("subject_lookup_failed");
    if (existing) return json(req, { error: "subject_code_unavailable" }, 409);

    const { data: subject, error: subjectError } = await service
      .from("subjects")
      .insert({
        name,
        subject_code: subjectCode || null,
        description: description || null,
        is_visible: true,
        created_by: actorId,
      })
      .select("id, name, subject_code, is_visible, created_at")
      .maybeSingle();
    if (subjectError) {
      if (subjectError.code === "23505") return json(req, { error: "subject_code_unavailable" }, 409);
      throw new Error("subject_creation_failed");
    }

    try {
      await writeAudit(service, actorId, "subject_created", "Subject created", {
        target_subject_id: subject.id,
        name: subject.name,
        subject_code: subject.subject_code,
      });
    } catch (error) {
      logFailure("admin_create_subject_audit_failed", error);
    }

    return json(req, subject, 201);
  } catch (error) {
    logFailure("admin_create_subject_failed", error);
    return errorResponse(req, error);
  }
});