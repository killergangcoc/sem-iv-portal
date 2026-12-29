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
    const subjectId = typeof body.subject_id === "string" ? body.subject_id : "";
    const folderName = typeof body.folder_name === "string" ? body.folder_name.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : null;
    const parentFolderId = typeof body.parent_folder_id === "string" ? body.parent_folder_id : null;

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(subjectId)) {
      return json(req, { error: "invalid_subject" }, 400);
    }
    if (!folderName || folderName.length > 160) return json(req, { error: "invalid_folder_name" }, 400);

    const { data: folder, error } = await service
      .from("folders")
      .insert({
        subject_id: subjectId,
        parent_folder_id: parentFolderId,
        folder_name: folderName,
        description: description || null,
        created_by: actorId,
      })
      .select("id, folder_name, subject_id, parent_folder_id, created_at")
      .maybeSingle();
    if (error) {
      if (error.code === "23505") return json(req, { error: "folder_exists" }, 409);
      throw new Error("folder_creation_failed");
    }

    try {
      await writeAudit(service, actorId, "folder_created", "Folder created", {
        target_folder_id: folder.id,
        subject_id: folder.subject_id,
        name: folder.folder_name,
      });
    } catch (error) {
      logFailure("admin_create_folder_audit_failed", error);
    }

    return json(req, folder, 201);
  } catch (error) {
    logFailure("admin_create_folder_failed", error);
    return errorResponse(req, error);
  }
});