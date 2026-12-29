import { errorResponse, json, logFailure, methodError, readJson } from "../_shared/http.ts";
import { enforceRateLimit, normalizeStudentId, requireActiveAdmin, writeAudit } from "../_shared/platform.ts";

const validStatuses = new Set(["pending", "active", "inactive"]);

Deno.serve(async (req) => {
  const methodFailure = methodError(req);
  if (methodFailure) return methodFailure;

  try {
    const { service, actorId } = await requireActiveAdmin(req);
    if (!(await enforceRateLimit(service, `admin:${actorId}`, 60, 60))) {
      return json(req, { error: "too_many_attempts" }, 429);
    }
    const body = await readJson(req);
    const limit = Number.isInteger(body.limit) ? Number(body.limit) : 25;
    const offset = Number.isInteger(body.offset) ? Number(body.offset) : 0;
    if (limit < 1 || limit > 100 || offset < 0 || offset > 100000) {
      return json(req, { error: "invalid_pagination" }, 400);
    }
    if (body.status !== undefined && !validStatuses.has(String(body.status))) {
      return json(req, { error: "invalid_status" }, 400);
    }

    let query = service
      .from("profiles")
      .select("id, student_id, full_name, roll_number, account_status, must_change_password, created_at")
      .eq("role", "student")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + limit);
    if (body.status !== undefined) query = query.eq("account_status", String(body.status));
    if (body.studentId !== undefined) query = query.eq("student_id", normalizeStudentId(body.studentId));

    const { data, error } = await query;
    if (error) {
      logFailure("admin_list_students_query_failed", error);
      return json(req, { error: "student_list_unavailable" }, 503);
    }

    const rows = data ?? [];
    const hasMore = rows.length > limit;
    const students = hasMore ? rows.slice(0, limit) : rows;
    await writeAudit(service, actorId, "student_list_viewed", "Admin viewed student list", {
      status_filter: body.status ?? null,
      student_id_filter: body.studentId ? normalizeStudentId(body.studentId) : null,
      result_count: students.length,
    });

    return json(req, {
      students,
      nextOffset: hasMore ? offset + limit : null,
    });
  } catch (error) {
    logFailure("admin_list_students_failed", error);
    return errorResponse(req, error);
  }
});