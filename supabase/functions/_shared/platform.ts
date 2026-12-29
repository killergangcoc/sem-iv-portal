import { createClient } from "npm:@supabase/supabase-js@2";
import { HttpError } from "./http.ts";

function requiredEnv(...names: string[]): string {
  for (const name of names) {
    const value = Deno.env.get(name)?.trim();
    if (value) return value;
  }
  throw new HttpError(503, "server_configuration_error");
}

export function createPublicClient() {
  return createClient(
    requiredEnv("SUPABASE_URL"),
    requiredEnv("SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEY"),
    { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } },
  );
}

export function createServiceClient() {
  return createClient(
    requiredEnv("SUPABASE_URL"),
    requiredEnv("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY"),
    { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } },
  );
}

export function normalizeStudentId(value: unknown): string {
  if (typeof value !== "string") throw new HttpError(400, "invalid_student_id");
  const normalized = value.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]{2,63}$/.test(normalized)) {
    throw new HttpError(400, "invalid_student_id");
  }
  return normalized;
}

function internalEmailDomain(): string {
  const domain = requiredEnv("STUDENT_AUTH_EMAIL_DOMAIN").toLowerCase().replace(/\.$/, "");
  const forbiddenSuffixes = [".invalid", ".test", ".example", ".local", ".localhost"];
  if (
    domain.split(".").length < 2 ||
    !domain.split(".").every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ||
    forbiddenSuffixes.some((suffix) => domain.endsWith(suffix))
  ) {
    throw new HttpError(503, "server_configuration_error");
  }
  return domain;
}

export function createInternalAuthEmail(): string {
  const opaqueId = crypto.randomUUID().replaceAll("-", "");
  return `s4-${opaqueId}@${internalEmailDomain()}`;
}

export function createDummyAuthEmail(): string {
  return `unassigned-${crypto.randomUUID().replaceAll("-", "")}@${internalEmailDomain()}`;
}

export function createTemporaryPassword(): string {
  return `${crypto.randomUUID()}aA7!`;
}

export function bearerToken(req: Request): string {
  const match = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "");
  if (!match) throw new HttpError(401, "unauthorized");
  return match[1];
}

export async function requireActiveAdmin(req: Request) {
  const token = bearerToken(req);
  const publicClient = createPublicClient();
  const { data: authData, error: authError } = await publicClient.auth.getUser(token);
  if (authError || !authData.user) throw new HttpError(401, "unauthorized");

  const service = createServiceClient();
  const { data: profile, error } = await service
    .from("profiles")
    .select("id, role, account_status")
    .eq("id", authData.user.id)
    .maybeSingle();
  if (error) throw new HttpError(503, "authorization_unavailable");
  if (profile?.role !== "admin" || profile.account_status !== "active") {
    throw new HttpError(403, "forbidden");
  }

  return { service, actorId: profile.id as string };
}

export async function requireAuthenticatedUser(req: Request) {
  const token = bearerToken(req);
  const publicClient = createPublicClient();
  const { data: authData, error: authError } = await publicClient.auth.getUser(token);
  if (authError || !authData.user) throw new HttpError(401, "unauthorized");
  return {
    service: createServiceClient(),
    token,
    userId: authData.user.id,
  };
}

export async function studentProfileById(service: ReturnType<typeof createServiceClient>, studentId: string) {
  const { data, error } = await service
    .from("profiles")
    .select("id, student_id, full_name, roll_number, role, account_status, must_change_password")
    .eq("student_id", studentId)
    .maybeSingle();
  if (error) throw new HttpError(503, "database_unavailable");
  return data;
}

export async function enforceRateLimit(
  service: ReturnType<typeof createServiceClient>,
  fingerprint: string,
  windowSeconds: number,
  maxAttempts: number,
): Promise<boolean> {
  const secret = requiredEnv("PORTAL_RATE_LIMIT_SECRET");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(fingerprint)),
  );
  const keyHash = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const { data, error } = await service.rpc("consume_portal_rate_limit", {
    p_key_hash: keyHash,
    p_window_seconds: windowSeconds,
    p_max_attempts: maxAttempts,
  });
  if (error) throw new HttpError(503, "rate_limit_unavailable");
  return data === true;
}

export function requestIp(req: Request): string {
  const cloudflareIp = req.headers.get("cf-connecting-ip")?.trim();
  if (cloudflareIp) return cloudflareIp;
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",").at(-1)?.trim() || "unknown";
  return "unknown";
}

export async function writeAudit(
  service: ReturnType<typeof createServiceClient>,
  actorId: string,
  activityType: string,
  description: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  const { error } = await service.from("activity_logs").insert({
    user_id: actorId,
    activity_type: activityType,
    description,
    metadata,
  });
  if (error) throw new HttpError(503, "audit_unavailable");
}