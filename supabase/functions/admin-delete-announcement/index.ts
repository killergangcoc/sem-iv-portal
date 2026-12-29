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
    const announcementId = typeof body.announcementId === "string" ? body.announcementId : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(announcementId)) {
      return json(req, { error: "announcement_unavailable" }, 404);
    }

    const { error } = await service.from("announcements").delete().eq("id", announcementId);
    if (error) throw new Error("announcement_deletion_failed");

    try {
      await writeAudit(service, actorId, "announcement_deleted", "Announcement deleted", {
        target_announcement_id: announcementId,
      });
    } catch (error) {
      logFailure("admin_delete_announcement_audit_failed", error);
    }

    return json(req, { deleted: true });
  } catch (error) {
    logFailure("admin_delete_announcement_failed", error);
    return errorResponse(req, error);
  }
});