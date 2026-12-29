export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message = code,
  ) {
    super(message);
  }
}

function allowedOrigins(): Set<string> {
  return new Set(
    (Deno.env.get("PORTAL_ORIGINS") ?? "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  );
}

export function originError(req: Request): Response | null {
  const origin = req.headers.get("origin");
  if (origin && !allowedOrigins().has(origin)) {
    return json(req, { error: "origin_not_allowed" }, 403);
  }
  return null;
}

export function preflight(req: Request): Response {
  const origin = req.headers.get("origin") ?? "";
  const headers = new Headers({
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  });
  if (allowedOrigins().has(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return new Response(null, { status: 204, headers });
}

export function json(req: Request, body: unknown, status = 200): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  });
  const origin = req.headers.get("origin") ?? "";
  if (allowedOrigins().has(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return new Response(JSON.stringify(body), { status, headers });
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > 8192) throw new HttpError(413, "request_too_large");

  let value: unknown;
  try {
    const raw = await req.text();
    if (raw.length > 8192) throw new HttpError(413, "request_too_large");
    value = JSON.parse(raw);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "invalid_json");
  }

  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new HttpError(400, "invalid_request");
  }
  return value as Record<string, unknown>;
}

export function methodError(req: Request): Response | null {
  if (req.method === "OPTIONS") return preflight(req);
  if (req.method !== "POST") return json(req, { error: "method_not_allowed" }, 405);
  return originError(req);
}

export function errorResponse(req: Request, error: unknown): Response {
  if (error instanceof HttpError) {
    return json(req, { error: error.code }, error.status);
  }
  return json(req, { error: "internal_error" }, 500);
}

export function logFailure(event: string, error: unknown): void {
  const type = error instanceof Error ? error.name : "unknown";
  console.error(JSON.stringify({ event, type }));
}