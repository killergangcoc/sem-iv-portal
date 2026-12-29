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
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const content = typeof body.content === "string" ? body.content.trim() : "";
    const isPublished = body.is_published === true;
    const publishedAt = isPublished ? new Date().toISOString() : null;

    if (!title || title.length > 200) return json(req, { error: "invalid_announcement_title" }, 400);
    if (!content) return json(req, { error: "invalid_announcement_content" }, 400);

    const { data: announcement, error } = await service
      .from("announcements")
      .insert({
        title,
        content,
        is_published: isPublished,
        published_at: publishedAt,
        created_by: actorId,
      })
      .select("id, title, content, is_published, published_at, created_at")
      .maybeSingle();
    if (error) throw new Error("announcement_creation_failed");

    try {
      await writeAudit(service, actorId, "announcement_created", "Announcement created", {
        target_announcement_id: announcement.id,
        title: announcement.title,
        is_published: announcement.is_published,
      });
    } catch (error) {
      logFailure("admin_create_announcement_audit_failed", error);
    }

    return json(req, announcement, 201);
  } catch (error) {
    logFailure("admin_create_announcement_failed", error);
    return errorResponse(req, error);
  }
});