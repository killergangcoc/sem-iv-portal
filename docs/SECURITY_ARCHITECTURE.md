# Security Architecture

## Row Level Security

RLS is enabled on every table containing user or academic data. Browser role values are never trusted.

Security helper functions use `SECURITY DEFINER`, `set search_path = ''`, and execute only against the authenticated identity where required. They must be revalidated after live migration testing.

## Implemented versus future controls

The following SQL controls are implemented by migrations `001`–`005`: RLS, profile mutation triggers, active-account checks, private Storage bucket configuration, and denial of ordinary profile/activity mutations.

Profile provisioning, password changes, preview/download delivery, signed URLs, account revocation, and trusted activity logging are future backend functionality and are not implemented by SQL alone.

## Profile protection

- Ordinary authenticated sessions have no profile INSERT or UPDATE policy.
- A student cannot change `role`, `student_id`, `roll_number`, `full_name`, `email`, `account_status`, or `must_change_password` through normal database operations.
- Profile creation is not available through ordinary student or administrator browser sessions.
- Future privileged provisioning and profile administration must occur through a trusted Edge Function that verifies the caller server-side.
- Password changes belong to Supabase Auth APIs in the future implementation. `must_change_password` remains portal state and must not be a substitute for password rotation.
- RLS protects profile rows, not individual columns. Active students may read their own profile row, but student-facing queries must explicitly select only the minimum fields required by the future application.
- Inactive students receive no profile access because `is_active_user()` is required.

## Student access

Active users may read:

- Their own profile
- Visible, non-deleted subjects
- Folders beneath visible subjects
- Resource metadata with preview or download permission
- Published announcements
- Their own activity and session records

Students receive no insert, update, or delete policies for subjects, folders, resources, announcements, or activity logs.

## Administrator access

The `is_admin()` helper requires an active profile with role `admin`. No frontend role or hidden control is considered authorization.

## Activity logs

Ordinary database clients receive no insert/update/delete policy. The trusted backend must create logs using service-role or a narrowly privileged mechanism. Previews must be recorded as preview events, never as proof of reading completion.

## Storage

The `sem4-resources` bucket is private. Admins may upload/update/delete objects.

Students currently have no direct Storage object read policy. Preview and download become available only after the future trusted Edge Function implementation, which must verify active status and check `allow_preview` and `allow_download` independently before issuing a signed URL.

## Inactive-account and session boundaries

- `is_active_user()` requires an active profile in every academic, announcement, own-log, and own-session policy.
- `is_admin()` also requires an active administrator profile.
- The profile read policy does not return an inactive student's own profile.
- Device-session reads require active ownership or active administrator status.
- Private Storage has no generic student read policy. A future Edge Function must recheck active status before signing.
- Deactivation should revoke future session access and set application session state. SQL RLS checks active status on future database operations. Existing access/session and short-lived signed URL expiry limitations must be handled as described in the authentication and storage documents; SQL does not claim that an already issued signed URL is immediately revoked.

## Account and privilege risks

- Recursive RLS must be avoided; helper functions do not read a role from client input.
- Direct profile updates must remain constrained by triggers.
- Supabase Auth metadata must not be trusted as the portal role source.
- Service-role operations must remain server-side and must not be copied into browser JavaScript or GitHub.
