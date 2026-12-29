import { errorResponse, json, logFailure, methodError, readJson } from "../_shared/http.ts";
import { createPublicClient, createServiceClient, enforceRateLimit, requireAuthenticatedUser, writeAudit } from "../_shared/platform.ts";

const signedUrlLifetimeSeconds = 90;

async function folderIsAvailable(
  service: ReturnType<typeof createServiceClient>,
  initialFolderId: string,
  subjectId: string,
): Promise<boolean> {
  let folderId: string | null = initialFolderId;
  let depth = 0;
  while (folderId) {
    if (depth++ >= 32) return false;
    const { data: folder, error } = await service
      .from("folders")
      .select("id, subject_id, parent_folder_id, deleted_at")
      .eq("id", folderId)
      .maybeSingle();
    if (error || !folder || folder.deleted_at || folder.subject_id !== subjectId) return false;
    folderId = folder.parent_folder_id;
  }
  return true;
}

Deno.serve(async (req) => {
  const methodFailure = methodError(req);
  if (methodFailure) return methodFailure;

  try {
    const { service, userId } = await requireAuthenticatedUser(req);
    const body = await readJson(req);
    const resourceId = typeof body.resourceId === "string" ? body.resourceId : "";
    const operation = body.operation;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(resourceId)) {
      return json(req, { error: "resource_unavailable" }, 404);
    }
    if (operation !== "preview" && operation !== "download") {
      return json(req, { error: "invalid_operation" }, 400);
    }

    if (!(await enforceRateLimit(service, `resource:${userId}`, 60, 30))) {
      return json(req, { error: "too_many_requests" }, 429);
    }

    const { data: profile, error: profileError } = await service
      .from("profiles")
      .select("id, role, account_status, must_change_password")
      .eq("id", userId)
      .maybeSingle();
    if (profileError) throw new Error("profile_lookup_failed");
    if (!profile || profile.account_status !== "active") {
      return json(req, { error: "resource_unavailable" }, 403);
    }
    const isAdmin = profile.role === "admin";
    if (profile.role !== "student" && !isAdmin) {
      return json(req, { error: "resource_unavailable" }, 403);
    }
    if (!isAdmin && profile.must_change_password) {
      return json(req, { error: "password_change_required" }, 403);
    }

    const { data: resource, error: resourceError } = await service
      .from("resources")
      .select("id, title, original_filename, storage_path, subject_id, folder_id, deleted_at, allow_preview, allow_download")
      .eq("id", resourceId)
      .maybeSingle();
    if (resourceError) throw new Error("resource_lookup_failed");
    if (!resource || resource.deleted_at) return json(req, { error: "resource_unavailable" }, 404);

    const { data: subject, error: subjectError } = await service
      .from("subjects")
      .select("id, is_visible, deleted_at")
      .eq("id", resource.subject_id)
      .maybeSingle();
    if (subjectError) throw new Error("subject_lookup_failed");
    if (!subject || subject.deleted_at || (!isAdmin && !subject.is_visible)) {
      return json(req, { error: "resource_unavailable" }, 404);
    }
    // Enrollment check: students must be enrolled in the resource's subject
    if (!isAdmin && profile.role !== "student") {
      // Non-admin, non-student roles are already rejected above (line 56-58)
    } else if (!isAdmin && profile.role === "student") {
      const { data: enrollment, error: enrollmentError } = await service
        .from("student_subjects")
        .select("subject_id")
        .eq("student_profile_id", userId)
        .eq("subject_id", resource.subject_id)
        .maybeSingle();
      if (enrollmentError) throw new Error("database_unavailable");
      if (!enrollment) return json(req, { error: "resource_unavailable" }, 403);
    }
    if (resource.folder_id && !(await folderIsAvailable(service, resource.folder_id, resource.subject_id))) {
      return json(req, { error: "resource_unavailable" }, 404);
    }

    const permitted = isAdmin || (operation === "preview" ? resource.allow_preview : resource.allow_download);
    if (!permitted) return json(req, { error: "resource_unavailable" }, 403);

    await writeAudit(service, userId, `resource_${operation}`, `Resource ${operation} authorized`, {
      resource_id: resource.id,
      subject_id: resource.subject_id,
    });

    const { data: signed, error: signedError } = await service.storage
      .from("sem4-resources")
      .createSignedUrl(
        resource.storage_path,
        signedUrlLifetimeSeconds,
        { download: operation === "download" ? resource.original_filename : false },
      );
    if (signedError || !signed?.signedUrl) {
      logFailure("resource_signed_url_failed", signedError);
      return json(req, { error: "resource_unavailable" }, 503);
    }

    return json(req, {
      signedUrl: signed.signedUrl,
      expiresAt: new Date(Date.now() + signedUrlLifetimeSeconds * 1000).toISOString(),
    });
  } catch (error) {
    logFailure("student_resource_access_failed", error);
    return errorResponse(req, error);
  }
});