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

    const updates: Record<string, unknown> = {};
    if (typeof body.title === "string") {
      const title = body.title.trim();
      if (!title || title.length > 200) return json(req, { error: "invalid_announcement_title" }, 400);
      updates.title = title;
    }
    if (typeof body.content === "string") {
      const content = body.content.trim();
      if (!content) return json(req, { error: "invalid_announcement_content" }, 400);
      updates.content = content;
    }
    if (typeof body.is_published === "boolean") {
      updates.is_published = body.is_published;
      updates.published_at = body.is_published ? (body.published_at ?? new Date().toISOString()) : null;
    }
    if (typeof body.published_at === "string") updates.published_at = body.published_at;

    if (Object.keys(updates).length === 0) return json(req, { error: "invalid_request" }, 400);

    const { data: announcement, error } = await service
      .from("announcements")
      .update(updates)
      .eq("id", announcementId)
      .select("id, title, content, is_published, published_at, updated_at")
      .maybeSingle();
    if (error || !announcement) return json(req, { error: "announcement_unavailable" }, 404);

    try {
      await writeAudit(service, actorId, "announcement_updated", "Announcement updated", {
        target_announcement_id: announcement.id,
        changes: updates,
      });
    } catch (error) {
      logFailure("admin_update_announcement_audit_failed", error);
    }

    return json(req, announcement);
  } catch (error) {
    logFailure("admin_update_announcement_failed", error);
    return errorResponse(req, error);
  }
});