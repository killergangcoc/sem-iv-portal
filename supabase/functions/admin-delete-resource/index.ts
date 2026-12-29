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
    const resourceId = typeof body.resourceId === "string" ? body.resourceId : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(resourceId)) {
      return json(req, { error: "resource_unavailable" }, 404);
    }

    const { data: resource, error: lookupError } = await service
      .from("resources")
      .select("storage_path")
      .eq("id", resourceId)
      .maybeSingle();
    if (lookupError) throw new Error("resource_lookup_failed");
    if (!resource) return json(req, { error: "resource_unavailable" }, 404);

    // Attempt Storage deletion FIRST. If it fails, do NOT delete metadata.
    const { error: storageDeleteError } = await service.storage.from("sem4-resources").remove([resource.storage_path]);
    if (storageDeleteError) {
      logFailure("admin_delete_resource_storage_cleanup_failed", storageDeleteError);
      return json(req, { error: "storage_deletion_failed" }, 500);
    }

    // Storage deletion succeeded — now delete the metadata record
    try {
      const { error: deleteError } = await service.from("resources").delete().eq("id", resourceId);
      if (deleteError) throw new Error("resource_deletion_failed");

      try {
        await writeAudit(service, actorId, "resource_deleted", "Resource deleted", {
          target_resource_id: resourceId,
          storage_path: resource.storage_path,
        });
      } catch (error) {
        logFailure("admin_delete_resource_audit_failed", error);
      }

      return json(req, { deleted: true });
    } catch (error) {
      logFailure("admin_delete_resource_metadata_failed", error);
      // Storage has been removed, but metadata deletion failed.
      // The function returns an error; manual cleanup coordination may be needed.
      return json(req, { error: "metadata_deletion_failed" }, 500);
    }
  } catch (error) {
    logFailure("admin_delete_resource_failed", error);
    return errorResponse(req, error);
  }
});