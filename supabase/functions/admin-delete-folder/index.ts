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
    const folderId = typeof body.folderId === "string" ? body.folderId : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(folderId)) {
      return json(req, { error: "folder_unavailable" }, 404);
    }

    const { error } = await service.from("folders").update({ deleted_at: new Date().toISOString() }).eq("id", folderId);
    if (error) throw new Error("folder_deletion_failed");

    try {
      await writeAudit(service, actorId, "folder_deleted", "Folder deleted", {
        target_folder_id: folderId,
      });
    } catch (error) {
      logFailure("admin_delete_folder_audit_failed", error);
    }

    return json(req, { deleted: true });
  } catch (error) {
    logFailure("admin_delete_folder_failed", error);
    return errorResponse(req, error);
  }
});