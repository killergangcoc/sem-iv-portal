import { errorResponse, json, logFailure, methodError, readJson } from "../_shared/http.ts";
import { enforceRateLimit, requireActiveAdmin, writeAudit } from "../_shared/platform.ts";

const ALLOWED_EXTENSIONS = new Set(["pdf", "ppt", "pptx", "doc", "docx", "xls", "xlsx", "jpg", "jpeg", "png", "txt", "zip"]);
const MAX_FILE_SIZE = 52428800; // 50 MB

Deno.serve(async (req) => {
  const methodFailure = methodError(req);
  if (methodFailure) return methodFailure;

  try {
    const { service, actorId } = await requireActiveAdmin(req);
    if (!(await enforceRateLimit(service, `admin:${actorId}`, 60, 30))) {
      return json(req, { error: "too_many_attempts" }, 429);
    }
    const body = await readJson(req);
    const subjectId = typeof body.subject_id === "string" ? body.subject_id : null;
    const folderId = typeof body.folder_id === "string" ? body.folder_id : null;
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const originalFilename = typeof body.original_filename === "string" ? body.original_filename.trim() : "";
    const storagePath = typeof body.storage_path === "string" ? body.storage_path.trim() : "";
    const fileExtension = typeof body.file_extension === "string" ? body.file_extension.trim().toLowerCase() : "";
    const mimeType = typeof body.mime_type === "string" ? body.mime_type.trim() : "";
    const fileSize = typeof body.file_size === "number" ? body.file_size : -1;
    const allowPreview = body.allow_preview === true;
    const allowDownload = body.allow_download === true;

    if (!title || title.length > 200) return json(req, { error: "invalid_resource_title" }, 400);
    if (!originalFilename) return json(req, { error: "invalid_resource_filename" }, 400);
    if (!storagePath) return json(req, { error: "invalid_storage_path" }, 400);
    if (!fileExtension || !ALLOWED_EXTENSIONS.has(fileExtension)) {
      return json(req, { error: "invalid_file_extension" }, 400);
    }
    if (!mimeType) return json(req, { error: "invalid_mime_type" }, 400);
    if (!Number.isInteger(fileSize) || fileSize < 0 || fileSize > MAX_FILE_SIZE) {
      return json(req, { error: "invalid_file_size" }, 400);
    }
    if (subjectId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(subjectId)) {
      return json(req, { error: "invalid_subject" }, 400);
    }
    if (folderId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(folderId)) {
      return json(req, { error: "invalid_folder" }, 400);
    }

    const { data: resource, error } = await service
      .from("resources")
      .insert({
        subject_id: subjectId,
        folder_id: folderId,
        title,
        original_filename: originalFilename,
        storage_path: storagePath,
        file_extension: fileExtension,
        mime_type: mimeType,
        file_size: fileSize,
        allow_preview: allowPreview,
        allow_download: allowDownload,
        uploaded_by: actorId,
      })
      .select("id, title, original_filename, storage_path, subject_id, folder_id, allow_preview, allow_download, created_at")
      .maybeSingle();
    if (error) {
      if (error.code === "23505") return json(req, { error: "resource_path_exists" }, 409);
      // Metadata insertion failed after upload attempt — try to remove the Storage
      // object so it is not left orphaned without a database record.
      try {
        await service.storage.from("sem4-resources").remove([storagePath]);
      } catch (cleanupError) {
        // Log cleanup failure; the primary failure is the metadata creation error.
        logFailure("admin_create_resource_storage_cleanup_failed", cleanupError);
      }
      // Preserve the original metadata creation error as the primary failure.
      throw new Error("resource_creation_failed");
    }

    try {
      await writeAudit(service, actorId, "resource_created", "Resource created", {
        target_resource_id: resource.id,
        subject_id: resource.subject_id,
        title: resource.title,
      });
    } catch (error) {
      logFailure("admin_create_resource_audit_failed", error);
    }

    return json(req, resource, 201);
  } catch (error) {
    logFailure("admin_create_resource_failed", error);
    return errorResponse(req, error);
  }
});