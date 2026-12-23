# Storage Architecture

## Private bucket

Bucket: `sem4-resources`

- Public access: disabled
- Students currently have no direct Storage object read access
- File size limit: 50 MB
- Supported types: PDF, PPT/PPTX, DOC/DOCX, XLS/XLSX, JPG/JPEG, PNG, TXT, and ZIP
- Direct browser access is controlled by Storage RLS and future short-lived signed URLs

## Object paths

A future upload function should use a safe server-generated path such as:

`subjects/<subject_id>/folders/<folder_id>/<resource_id>/<version_id>/<safe_extension>`

When no folder is present:

`subjects/<subject_id>/resources/<resource_id>/<version_id>/<safe_extension>`

Rules:

- Use database UUIDs, not browser filenames
- Store the original filename only in PostgreSQL metadata
- Validate extension and MIME type independently
- Reject path separators and browser-controlled object names
- Preserve the original file bytes in the selected object
- Create a `resource_versions` row before replacement where practical

## Authorization

Generic student Storage SELECT is deliberately not used as independent preview or download authorization. The private bucket is the storage boundary, while operation permissions remain in a future trusted delivery layer.

Student preview and download become available only after the future Edge Function is implemented. Before a signed URL is issued, the backend must check `allow_preview` and `allow_download` independently according to the requested operation. It must not treat a preview permission as download permission or vice versa.

The four combinations are:

- `allow_preview=true`, `allow_download=false`: preview allowed; download denied.
- `allow_preview=false`, `allow_download=true`: preview denied; download allowed.
- `allow_preview=true`, `allow_download=true`: preview and download allowed.
- `allow_preview=false`, `allow_download=false`: preview and download denied.

The future delivery Edge Function must accept:

```json
{
  "resourceId": "<uuid>",
  "operation": "preview"
}
```

or:

```json
{
  "resourceId": "<uuid>",
  "operation": "download"
}
```

Before signing, it must:

- Verify the caller's authenticated Supabase identity.
- Resolve the caller profile and require `account_status = 'active'`.
- Load the resource server-side, not from browser-supplied permission values.
- Confirm `deleted_at IS NULL`.
- Confirm the subject is visible and not deleted.
- Confirm the requested operation matches `allow_preview` or `allow_download`.
- Confirm future folder authorization, including subject and folder relationships.
- Generate a short-lived signed URL only after every check succeeds.

A preview success response should include an inline-appropriate URL and `expiresAt`. A download success response should use attachment disposition. Download-disabled resources must return 403; preview-disabled resources must return 403 even when download is enabled. Resources with both permissions disabled must return 403 for both operations.

The function must log successful operations as trusted preview or download activity events. Opening a preview must not be logged or described as proof that a student read the document.

Signed URLs should normally expire in seconds or a few minutes. SQL cannot revoke an already issued signed URL immediately. Account deactivation must revoke future backend issuance and Supabase Auth sessions where available, but an existing unexpired signed URL may remain usable until its short expiry. The documentation does not claim immediate signed-URL revocation.

## Deletion and replacement

- Preferred resource deletion is soft deletion plus Storage cleanup after authorization and audit logging.
- Permanent deletion should require an explicit admin action and confirmation.
- Replacement should create a version record and upload a new object before updating metadata.
- Do not expose internal storage paths unnecessarily in API responses.
