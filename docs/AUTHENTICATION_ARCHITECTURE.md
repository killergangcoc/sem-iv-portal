# Authentication Architecture

## Phase 2A boundary

No authentication or Edge Function is implemented by this Phase 2A foundation. The existing Phase 1 login page remains setup-only. No account, admin role, or password is created here.

Implemented SQL security includes RLS, profile mutation triggers, active-account checks, private bucket configuration, and activity-log mutation denial. Student provisioning, login, password changes, session revocation, preview/download signing, and trusted activity logging are future backend functionality.

## Student identity mapping

Supabase Auth should retain an internal email or synthetic email/identity account for each student. The student-facing `SEM4-YYYY-NNN` value belongs in `profiles.student_id` and must be unique.

Students must never self-register or insert a profile through ordinary client SQL. The future provisioning function is the only application workflow that creates profiles and the only workflow that grants student identities. Password changes must use Supabase Auth from the signed-in student session and must not update profile fields through normal database operations.

A future provisioning Edge Function should accept:

```json
{
  "studentId": "SEM4-2026-001",
  "fullName": "Student Name",
  "rollNumber": "College Roll Number",
  "initialPassword": "<provided-over-TLS-never-logged>",
  "mustChangePassword": true
}
```

It should return only:

```json
{
  "profileId": "<uuid>",
  "studentId": "SEM4-2026-001",
  "accountStatus": "active"
}
```

The future provisioning function must:

1. Require an authenticated caller.
2. Resolve the caller's profile server-side.
3. Require `role = 'admin'` and `account_status = 'active'`.
4. Validate and normalize the submitted student ID.
5. Reject duplicate student IDs.
6. Create the Auth identity and profile consistently.
7. Set `must_change_password` and an initial password outside logs.
8. Return only non-sensitive account metadata.

The browser must never submit or supply an authorization role. Supabase Auth email verification, OTP, or a synthetic internal email strategy will be a deployment configuration decision for the later implementation phase.

## Privileged operations

Future operations require a privileged Edge Function:

- Create student account
- Reset password
- Activate or deactivate account
- Change password for the signed-in student
- Revoke sessions

The Supabase service-role key must remain in Supabase server-side secrets. It must never enter `js/config.js`, HTML, CSS, JavaScript, migration files, documentation examples with real values, or GitHub.

RLS protects rows, not individual profile columns. After authentication is implemented, student-facing profile queries must explicitly select only the minimum required fields instead of relying on RLS to remove sensitive columns.

## Password handling

- Never store passwords in `profiles`, `device_sessions`, or `activity_logs`.
- Never write passwords to application logs.
- Use Supabase Auth password APIs and server-side secrets only.
- The `must_change_password` flag is portal state and does not replace Supabase password enforcement.

## Session revocation

Supabase admin APIs can revoke Auth refresh/access sessions in a future server-side operation. `device_sessions.is_active` and `logged_out_at` are application/session-monitoring records, not a substitute for cryptographic Auth revocation.

A deactivation operation should:

1. Update `profiles.account_status = 'inactive'` in a trusted backend operation.
2. Set the matching `device_sessions.is_active = false` and `logged_out_at` as applicable.
3. Revoke Supabase Auth sessions for the identity where supported.
4. Rely on live `is_active_user()` checks for database and Storage authorization as an additional boundary.

An already issued access token may remain accepted by Supabase until expiry if RLS only later checks profile status. Signed Storage URLs may also remain valid for their short lifetime. Deactivation therefore requires short signed-url expiry, future server-side session revocation, and no future issuance; it cannot guarantee immediate revocation of every signed URL already in a student's possession.
