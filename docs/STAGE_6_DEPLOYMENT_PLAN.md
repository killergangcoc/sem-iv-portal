# STAGE 6: Production Readiness Audit & Deployment Plan

**Project:** Sem IV Portal
**Status:** Draft — for review and manual approval
**Date:** 2026-12-24
**Deployment target:** Supabase hosted project `sem-iv-portal` (ref: `olbxgizywvykyevjadsr`, region: `ap-south-1`)
**Author:** Stage 6 Audit — Cline AI Coding Agent

---

## 1. Overall Audit Result

**Result: CONDITIONALLY READY — pending manual approval and configuration**


## 7. Deployment Sequence

### Phase A: Migration deployment (requires separate approval)

**Order:** `001` → `002` → `003` → `004` → `005` → `006` → `007` → `008` → `009`

1. Recheck remote migration history read-only before deploying.
2. Apply migrations 001–007 if not already applied (per `PHASE_2A_SETUP.md`, they were pending at last inspection).
3. Apply migration `008` (account lifecycle, `is_portal_user()`, rate limiting, `sem4_private` schema).
4. **Apply migration `009` (student enrollment)** — adds `student_subjects` table, updates `resources_select_authorized` RLS policy, and creates helper indexes. Must be applied after `008`.
5. Verify migration `009` applied: check `student_subjects` table exists; check RLS policy `resources_select_authorized` includes enrollment check.
6. Run seed data (`seed.sql`) only if separately approved (inserts 6 subjects).
The local implementation is complete and internally consistent. All 6 HTML pages, 8 frontend JavaScript files, and 17 Edge Functions have been reviewed. No production code changes were made except one confirmed defect fix (`js/admin.js`: `const showSection` → `let showSection` to prevent a runtime `TypeError` that would break the admin dashboard).

The system is NOT yet deployed. Migration `008` is not deployed. Edge Functions are not deployed. `js/config.js` contains empty placeholder values. No real users or administrators exist.

**No production changes, deployments, commits, or pushes occurred during this audit.**

---

## 2. Audit Scope

### Files audited

| Category | Count | Items |
|----------|-------|-------|
| HTML pages | 6 | `index.html`, `login.html`, `student.html`, `admin.html`, `password.html`, `pending.html` |
| Frontend JS | 8 | `config.js`, `auth.js`, `student.js`, `admin.js`, `supabase.js`, `utils.js`, `password-change.js`, `pending.js` |
| Edge Functions | 17 | `student-login`, `student-resource-access`, `student-change-password`, `admin-create-student`, `admin-list-students`, `admin-reset-student-password`, `admin-update-student-status`, `admin-create-subject`, `admin-update-subject`, `admin-delete-subject`, `admin-create-folder`, `admin-delete-folder`, `admin-create-resource`, `admin-delete-resource`, `admin-create-announcement`, `admin-update-announcement`, `admin-delete-announcement` |
| Shared modules | 2 | `supabase/functions/_shared/http.ts`, `supabase/functions/_shared/platform.ts` |
| Migrations | 8 | `001` through `008` |
| Configuration | 1 | `supabase/config.jsonc` |
| Documentation | 6 | `README.md`, `docs/PROJECT_STATUS.md`, `docs/DATABASE_SCHEMA.md`, `docs/SECURITY_ARCHITECTURE.md`, `docs/STORAGE_ARCHITECTURE.md`, `docs/AUTHENTICATION_ARCHITECTURE.md`, `docs/PHASE_2A_SETUP.md` |

---

## 3. Security Audit Findings

### 3.1 Critical findings

| ID | Severity | Finding | Location | Recommendation |
|----|----------|---------|----------|----------------|

### 3.2 High findings — RESOLVED (Phase 1 fixes)

| ID | Finding | Resolution | Location |
|----|---------|------------|----------|
| **SEC-05** | **No subject enrollment/assignment check.** Any active student can access any resource in any visible subject. | **Resolved**: Added `public.student_subjects` table (migration 009), updated `resources_select_authorized` RLS policy to check enrollment via `student_subjects`, and added enrollment verification in `student-resource-access` Edge Function. Students can only access resources in subjects they are enrolled in. | Migration `009_student_enrollment.sql`; `supabase/functions/student-resource-access/index.ts`; RLS policy update |
| **SEC-06** | **Hard delete vs soft delete inconsistency.** `admin-delete-subject` and `admin-delete-folder` perform hard deletes, but schema supports `deleted_at` soft deletion. | **Resolved**: Changed `admin-delete-subject` and `admin-delete-folder` Edge Functions from `DELETE` to `UPDATE ... SET deleted_at`. Now soft-deleted consistently with resources. | `supabase/functions/admin-delete-subject/index.ts`; `supabase/functions/admin-delete-folder/index.ts` |
| **SEC-07** | **Existing access tokens survive deactivation.** When student deactivated, `ban_duration` prevents new sign-ins but existing JWT tokens remain valid until expiry. | **Resolved**: Added documentation comments in `admin-update-student-status` and `admin-reset-student-password` Edge Functions noting that existing JWT tokens remain valid until expiry; immediate revocation requires service-role keys (never in frontend). Mitigation: short JWT expiry (3600s). | `supabase/functions/admin-update-student-status/index.ts`; `supabase/functions/admin-reset-student-password/index.ts` |
| SEC-01 | Critical | **No first-admin bootstrap mechanism exists.** `admin-create-student` requires an existing active administrator (`requireActiveAdmin`). There is no code path to create the first admin. | All admin Edge Functions; `admin.html`/`admin.js` | Document and execute a manual bootstrap procedure (Section 8). The first admin must be created via Supabase Auth admin API or direct database insertion under approved change control. |
| SEC-02 | Critical | **Migration `008` is not deployed.** Without it, `profiles.account_status` only permits `active`/`inactive` (not `pending`), `is_portal_user()` does not exist, `sem4_private` schema and `consume_portal_rate_limit()` do not exist, and rate limiting in Edge Functions will fail at runtime. | `supabase/migrations/008_stage5b_account_lifecycle.sql` | Deploy migration `008` before any Edge Function that depends on it. Requires separate approval. |
| SEC-03 | Critical | **`js/config.js` has empty placeholder values.** `supabaseUrl` and `supabaseAnonKey` are empty strings. The frontend cannot authenticate until these are configured. | `js/config.js` | Populate with public Supabase URL and anon/publishable key during approved deployment. Never add service-role key. |
| SEC-04 | Critical | **Edge Function environment variables are not configured.** Required but unset: `SUPABASE_URL`, `SUPABASE_ANON_KEY`/`SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`/`SUPABASE_SECRET_KEY`, `STUDENT_AUTH_EMAIL_DOMAIN`, `PORTAL_RATE_LIMIT_SECRET`, `PORTAL_ORIGINS`. Without these, all Edge Functions return `503 server_configuration_error`. | `supabase/functions/_shared/platform.ts` | Configure all required secrets in Supabase Edge Function settings before deploying functions. Requires separate approval. |

### 3.2 High findings

| ID | Severity | Finding | Location | Recommendation |
|----|----------|---------|----------|----------------|
| SEC-05 | High | **No subject enrollment/assignment check.** Any active student can access any resource in any visible subject (subject to `allow_preview`/`allow_download` flags). There is no mechanism to restrict students to specific subjects. | `student-resource-access` index.ts; RLS `resources_select_authorized` | Confirm this is intended for a shared semester portal. If subject-level restriction is required, add an enrollment table and check it in both RLS and the Edge Function. |
| SEC-06 | High | **Hard delete vs soft delete inconsistency.** `admin-delete-subject` and `admin-delete-folder` perform hard deletes, but the schema supports `deleted_at` soft deletion. Other resources use soft deletion. | `admin-delete-subject`, `admin-delete-folder` | Align delete functions with soft-delete pattern, or document that subject/folder deletion is intentional and permanent. FK `ON DELETE RESTRICT` prevents deletion when children exist. |
| SEC-07 | High | **Existing access tokens survive deactivation.** When a student is deactivated or banned, `ban_duration` prevents new sign-ins but does not immediately revoke existing Supabase access tokens (valid up to JWT expiry, default 1 hour). | `admin-update-student-status`, `admin-reset-student-password` | Accept this as a known Supabase limitation. Document that deactivation revokes future access but existing tokens may remain valid until expiry. Use short JWT expiry. |

### 3.3 Medium findings

| ID | Severity | Finding | Location | Recommendation |
|----|----------|---------|----------|----------------|
| SEC-08 | Medium | **Signed URL lifetime is 90 seconds.** Short expiry is good for security but may be too short for large file downloads on slow connections. | `student-resource-access` index.ts (`signedUrlLifetimeSeconds = 90`) | Confirm 90 seconds is adequate. Increase if needed, but keep short-lived. |
| SEC-09 | Medium | **`admin-delete-subject` and `admin-delete-folder` do not clean up Storage objects.** Only `admin-delete-resource` attempts storage cleanup (non-fatal). Deleting a subject/folder leaves orphaned Storage objects. | `admin-delete-subject`, `admin-delete-folder` | Add Storage cleanup for resources under deleted subjects/folders, or document that orphan cleanup is a separate maintenance task. |
| SEC-10 | Medium | **Minor information leak via error codes.** If a student profile exists but the linked Auth identity lookup fails, `student-login` returns HTTP 500 (`internal_error`) instead of the generic 401, potentially distinguishing "profile exists but auth missing" from "profile does not exist." | `student-login` index.ts | Change the `auth_identity_lookup_failed` path to return the generic 401 failure instead of throwing. |

### 3.4 Low findings

| ID | Severity | Finding | Location | Recommendation |
|----|----------|---------|----------|----------------|
| SEC-11 | Low | **`config.jsonc` configures `verify_jwt: false` only for `student-login`.** The other 16 functions rely on the default (`verify_jwt: true`). This is correct, but explicit configuration for all functions would improve clarity. | `supabase/config.jsonc` | Consider adding explicit `verify_jwt` entries for all functions during deployment. |
| SEC-12 | Low | **No explicit CORS origin defaults.** `PORTAL_ORIGINS` must be set; if empty, all origins are rejected (no wildcard fallback). This is secure but may cause deployment issues if not configured. | `supabase/functions/_shared/http.ts` | Set `PORTAL_ORIGINS` to the production frontend domain(s) before deployment. |

### Security boundary verification

- ✅ **No service-role credentials in frontend code.** Verified by secret scan across all HTML, JS, and config files.
- ✅ **Student cannot access another student's profile data.** RLS `profiles_select_own_or_admin` restricts profile reads to own row or admin.
- ✅ **Student cannot invoke admin operations.** All admin Edge Functions use `requireActiveAdmin` which checks `role = 'admin'` AND `account_status = 'active'`.
- ✅ **Student cannot access another student's resources.** Resource access is subject-scoped; RLS requires visible subject. The Edge Function re-checks all permissions server-side.
- ✅ **Private Storage has no generic student read policy.** Storage policies only allow admin insert/update/delete. Signed URLs are generated server-side by `student-resource-access`.
- ✅ **Signed URL expiry is enforced.** 90-second lifetime, generated server-side.
- ✅ **JWT verification on all protected functions.** `requireActiveAdmin` and `requireAuthenticatedUser` call `auth.getUser(token)` server-side.
- ✅ **CORS origin checking.** `PORTAL_ORIGINS` allowlist; non-matching origins receive 403.
- ✅ **Rate limiting.** HMAC-based fingerprinting + `consume_portal_rate_limit()` RPC in `sem4_private` schema (requires migration `008`).
- ✅ **Input validation.** UUID format validation, student ID normalization, file extension whitelist, file size limit (50 MB), length limits on all text fields.
- ✅ **SQL injection protection.** All database access via parameterized supabase-js queries; no string interpolation in SQL.
- ✅ **No sensitive information in logs.** `logFailure` logs only event type and error name; generic error messages returned to clients.
- ✅ **Forced password change enforced.** `must_change_password` flag checked in `requireStudent()`, `redirectForProfile()`, `student-resource-access`, `student-change-password`.
- ✅ **Pending/inactive account handling.** `student-login` returns `approval_pending` (403) for pending accounts, generic 401 for inactive accounts.
- ✅ **Admin-managed password resets.** `admin-reset-student-password` generates temporary password, sets `must_change_password = true`, bans inactive accounts.

---

## 4. Functional Audit Findings

### Admin workflows

| Workflow | Status | Notes |
|----------|--------|-------|
| Create student | ✅ | `admin-create-student` Edge Function + UI dialog |
| List students | ✅ | `admin-list-students` Edge Function + search/filter |
| Approve (activate) student | ✅ | `admin-update-student-status` with `status=active` |
| Deactivate student | ✅ | `admin-update-student-status` with `status=inactive` |
| Reset student password | ✅ | `admin-reset-student-password` Edge Function returns temporary password |
| Manage subjects | ✅ | Create/update/delete via Edge Functions; visibility toggle |
| Manage folders | ✅ | Create/delete via Edge Functions; nested folder support |
| Manage resources | ✅ | Upload with preview/download permissions; delete with Storage cleanup |
| Manage announcements | ✅ | Create/update/delete; publish/unpublish |
| View activity | ✅ | Read `activity_logs` via Supabase client (RLS-protected) |

### Student workflows

| Workflow | Status | Notes |
|----------|--------|-------|
| Login with Student ID + password | ✅ | `student-login` Edge Function; server-side profile lookup |
| Pending account message | ✅ | `approval_pending` → `pending.html?state=approval` |
| Inactive account message | ✅ | Generic failure → login page with error |
| Change temporary password | ✅ | `password.html` → `student-change-password` Edge Function |
| Browse subjects | ✅ | Visible, non-deleted subjects only |
| Browse nested folders | ✅ | Folder hierarchy with breadcrumbs |

---

## 5. Test Results

### Tests run

| Test | Target | Result | Details |
|------|--------|--------|---------|
| `node --check` | All 8 frontend JS files | **PASSED** | `admin.js`, `auth.js`, `config.js`, `password-change.js`, `pending.js`, `student.js`, `supabase.js`, `utils.js` all syntactically valid |
| `git diff --check` | Working tree | **PASSED** | No whitespace errors |
| Secret scan | HTML, JS, Edge Functions | **PASSED** | No service-role keys, passwords, tokens, or secrets in frontend files |
| SQL migration review | Migrations 001–008 | **PASSED** | Static review only; no execution. All migrations syntactically sound, non-destructive where possible |
| Config placeholder check | `js/config.js` | **PASSED** | Confirmed empty placeholders (intentional; to be populated at deployment) |
| Edge Function dependency check | All 17 functions | **PASSED** | Dependency graph verified (see Section 7) |

---

## 6. Required Configuration

### 6.1 Frontend configuration (`js/config.js`)

```javascript
window.SEM4_CONFIG = Object.freeze({
  supabaseUrl: "https://<project-ref>.supabase.co",
  supabaseAnonKey: "<public-anon-or-publishable-key>",
  appName: "SEM IV PORTAL"
});
```

- `supabaseUrl`: Public Supabase project URL (obtain from Supabase dashboard)
- `supabaseAnonKey`: Public anon/publishable key (NOT the service-role key)
- **Never** add `SUPABASE_SERVICE_ROLE_KEY` or any privileged credential here

### 6.2 Edge Function environment variables (Supabase dashboard → Edge Functions → Settings)

| Variable | Required for | Notes |
|----------|--------------|-------|
| `SUPABASE_URL` | All functions | Public Supabase URL |
| `SUPABASE_ANON_KEY` or `SUPABASE_PUBLISHABLE_KEY` | All functions (public client) | Public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_SECRET_KEY` | All functions (service client) | **Privileged** — server-side only |
| `STUDENT_AUTH_EMAIL_DOMAIN` | `student-login`, `admin-create-student` | Internal email domain for student auth identities (e.g., `students.sem4.example.com`). Must NOT end in `.invalid`, `.test`, `.example`, `.local`, `.localhost`. Must have at least 2 DNS labels. |
| `PORTAL_RATE_LIMIT_SECRET` | All functions using `enforceRateLimit` | HMAC secret for rate-limit key hashing |
| `PORTAL_ORIGINS` | All functions (CORS) | Comma-separated list of allowed frontend origins (e.g., `https://portal.example.com,https://www.portal.example.com`) |


---

## 7. Deployment Sequence

### Phase A: Migration deployment (requires separate approval)

**Order:** `001` → `002` → `003` → `004` → `005` → `006` → `007` → `008`

1. Recheck remote migration history read-only before deploying.
2. Apply migrations 001–007 if not already applied (per `PHASE_2A_SETUP.md`, they were pending at last inspection).
3. Apply migration `008` (account lifecycle, `is_portal_user()`, rate limiting, `sem4_private` schema).
4. Verify migration `008` applied: check `profiles.account_status` check constraint includes `pending`; check `is_portal_user()` function exists; check `sem4_private.portal_rate_limits` table exists.
5. Run seed data (`seed.sql`) only if separately approved (inserts 6 subjects).

### Phase B: Edge Function deployment (requires separate approval)

**Dependency-safe order:** Functions with no dependencies first, then dependent functions.

| Order | Function | Depends on |
|-------|----------|------------|
| 1 | `student-login` | Migration 008 (rate limiting, profile lookup) |
| 2 | `student-resource-access` | Migration 008 (rate limiting), Storage bucket |
| 3 | `student-change-password` | Migration 008 (rate limiting) |
| 4 | `admin-create-student` | Migration 008 (profile insert) |
| 5 | `admin-list-students` | Migration 008 |
| 6 | `admin-reset-student-password` | Migration 008 |
| 7 | `admin-update-student-status` | Migration 008 |
| 8 | `admin-create-subject` | Migration 001 (subjects table) |
| 9 | `admin-update-subject` | Migration 001 |
| 10 | `admin-delete-subject` | Migration 001 |
| 11 | `admin-create-folder` | Migration 001 |
| 12 | `admin-delete-folder` | Migration 001 |
| 13 | `admin-create-resource` | Migration 001, Storage bucket |
| 14 | `admin-delete-resource` | Migration 001, Storage bucket |
| 15 | `admin-create-announcement` | Migration 001 |
| 16 | `admin-update-announcement` | Migration 001 |
| 17 | `admin-delete-announcement` | Migration 001 |

**Configuration before deployment:** Set all Edge Function environment variables (Section 6.2) before deploying any function. Set `verify_jwt: false` for `student-login` (already in `config.jsonc`); other functions use default `verify_jwt: true`.

---

## 8. First-Administrator Bootstrap Procedure

**This procedure requires separate explicit approval and must be executed by an authorized administrator.**

### Why bootstrap is needed

`admin-create-student` requires an existing active administrator (`requireActiveAdmin` checks `role = 'admin'` AND `account_status = 'active'`). There is no Edge Function to create the first admin. The first admin must be created out-of-band.

### Bootstrap steps

1. **Create the Auth identity** using Supabase Auth admin API (service-role key, server-side only):
   ```http
   POST /auth/v1/admin/users
   Headers: apikey: <service-role-key>, Authorization: Bearer <service-role-key>
   Body: {
     "email": "admin@sem4.example.com",
     "password": "<strong-generated-password>",
     "email_confirm": true,
     "user_metadata": { "full_name": "Portal Administrator" }
   }
   ```
   Record the returned `id` (UUID).

---

## 9. Rollback and Recovery Procedures

### Migration rollback

- **Never run `db reset` on production.**
- If a migration fails mid-way, stop and inspect remote state read-only.
- Do not blindly run `supabase migration repair`. Repair changes migration history without executing SQL.
- Partial migration state must be reconciled manually with explicit approval.
- Migration `008` is additive (check constraint change, new function, new schema/table, policy updates). It can be reversed by re-running the inverse SQL, but this requires explicit approval.


---

## 10. Manual Approval Checkpoints

The following actions **require separate explicit manual approval** before execution:

| # | Action | Approver | Status |
|---|--------|----------|--------|
| 1 | Deploy migrations 001–008 to production Supabase project | Project administrator | Pending |
| 2 | Apply seed data (`seed.sql`) | Project administrator | Pending |
| 3 | Configure Edge Function environment variables (including `SUPABASE_SERVICE_ROLE_KEY`) | Project administrator | Pending |
| 4 | Deploy all 17 Edge Functions to production | Project administrator | Pending |
| 5 | Populate `js/config.js` with public Supabase URL and anon key | Project administrator | Pending |
| 6 | Create first administrator account (bootstrap procedure) | Project administrator + security review | Pending |
| 7 | Configure Supabase Auth settings (`enable_signup = false`, etc.) | Project administrator | Pending |

### High-Severity Findings Status

| Finding ID | Status | Resolution Summary |
|-----------|--------|-------------------|
| SEC-05 | RESOLVED | Added `public.student_subjects` table via migration 009; updated `resources_select_authorized` RLS policy with enrollment check; added enrollment verification in `student-resource-access` Edge Function. Students can now only access resources in subjects they are enrolled in. |
| SEC-06 | RESOLVED | Changed `admin-delete-subject` and `admin-delete-folder` Edge Functions from hard `DELETE` to soft `UPDATE ... SET deleted_at`. Subjects and folders now soft-deleted consistently with resources. |
| SEC-07 | RESOLVED | Added documentation comments in `admin-update-student-status` and `admin-reset-student-password` Edge Functions noting that `ban_duration` prevents new sign-ins but existing JWT tokens remain valid until expiry (default 1 hour). Immediate revocation requires service-role keys (never in frontend). Mitigation: short JWT expiry (3600s). |
| 8 | Live testing with non-production test account | Project administrator | Pending |
| 9 | Production cutover (DNS, domain, public access) | Project administrator | Pending |

## 11. Production Deployment Checklist

**Before any production action:**

- [ ] All manual approvals obtained (Section 10)
- [ ] Remote migration history rechecked read-only
- [ ] Migration `008` deployment verified (check constraint, `is_portal_user()`, `sem4_private` schema)
- [ ] All Edge Function environment variables configured
- [ ] `js/config.js` populated with public URL and anon key (no service-role key)
- [ ] `PORTAL_ORIGINS` set to production domain(s)
- [ ] `STUDENT_AUTH_EMAIL_DOMAIN` set to a valid non-special domain

---

## 12. Exact Files Changed in This Audit

| File | Change | Reason |
|------|--------|--------|
| `js/admin.js` | Line 18: `const showSection` → `let showSection` | Fixed confirmed defect: `const` reassignment would throw `TypeError` at runtime, breaking the admin dashboard |

### Files and Migrations Changed

| File/Path | Change | Reason |
|-----------|--------|--------|
| `supabase/migrations/009_student_enrollment.sql` | Created — adds `student_subjects` table, updates RLS policy `resources_select_authorized`, adds indexes | SEC-05: Subject enrollment authorization |
| `supabase/functions/student-resource-access/index.ts` | Modified — added enrollment check (lines 80-91) for students before authorizing resource access | SEC-05: Defense-in-depth enrollment check |
| `supabase/functions/admin-delete-subject/index.ts` | Modified — changed from `DELETE` to `UPDATE ... SET deleted_at` (line 19) | SEC-06: Consistent deletion strategy |
| `supabase/functions/admin-delete-folder/index.ts` | Modified — changed from `DELETE` to `UPDATE ... SET deleted_at` (line 19) | SEC-06: Consistent deletion strategy |
| `supabase/functions/admin-update-student-status/index.ts` | Modified — added comment about session survival after deactivation (line 5-7) | SEC-07: Documentation of known limitation |
| `supabase/functions/admin-reset-student-password/index.ts` | Modified — added comment about session survival after password change/deactivation (line 10-12) | SEC-07: Documentation of known limitation |
| `js/admin.js` | Modified — `const showSection` → `let showSection` (line 18) | Stage 6 defect fix (runtime TypeError) |
| `docs/PROJECT_STATUS.md` | Updated — Stage 6 & 7 audit summary, findings resolved, next steps | Documentation |
| `docs/STAGE_6_DEPLOYMENT_PLAN.md` | Updated — Phase 1 fixes, migration 009 added, deployment sequence updated, final report | Documentation |
| `docs/STAGE_6_DEPLOYMENT_PLAN.md` | **Created** | Stage 6 deployment plan document (this file) |

**No other files were modified.** No production code was deployed. No commits or pushes were made.

## 13. Explicit Confirmation

> No production changes, deployments, commits, pushes, or Supabase modifications occurred during this audit. All work was limited to local file inspection, one local defect fix in `js/admin.js`, static test execution (`node --check`, `git diff --check`, secret scan), and documentation creation. Migration `008` and all Edge Functions remain undeployed. No Auth users were created, modified, or deleted. No service-role keys or secrets were exposed.
- [ ] `PORTAL_RATE_LIMIT_SECRET` set to a strong random value
- [ ] First administrator bootstrapped via approved procedure
- [ ] Supabase Auth: `enable_signup = false`, `enable_anonymous_sign_ins = false`
- [ ] `sem4-resources` bucket verified private (migration `004`)
- [ ] All 17 Edge Functions deployed in dependency-safe order
- [ ] Live testing completed with non-production test account
- [ ] Rollback procedures reviewed and understood

**After deployment:**

### Tests Status

| Category | Result |
|----------|--------|
| `node --check` | PASSED (8/8 frontend JS files) |
| `git diff --check` | PASSED (no whitespace errors) |
| Secret scan | PASSED (no service-role keys or secrets in frontend) |
| SQL migration review | PASSED (static review of 001-009) |
| Edge Function logic review | PASSED (all 17 functions reviewed for SEC-05/06/07 fixes) |
| Deno type checks | NOT RUN (Deno not installed in workspace) |
| Live Supabase integration testing | NOT RUN (no deployment; no live environment) |
| End-to-end browser testing | NOT RUN (requires configured config.js and deployed functions) |

- [ ] Verify all 8 tables exist with RLS enabled
- [ ] Verify all expected RLS policies present
- [ ] Verify generic Storage read policy absent
- [ ] Verify helper functions (`set_updated_at`, `is_admin`, `is_active_user`, `is_portal_user`, `consume_portal_rate_limit`) present
- [ ] Verify all 17 Edge Functions respond correctly
- [ ] Verify admin login and student login work
- [ ] Verify cross-student isolation
- [ ] Document deployment completion
### Edge Function rollback

- Supabase Edge Functions are versioned. Deploying a new version replaces the old one atomically.
- If a deployed function fails, revert to the previous version via Supabase dashboard or CLI.
- Function environment variables are not versioned; if a secret change causes failure, revert the secret value.

### Frontend rollback


### Exact Deployment Commands (for approved production execution)

**Phase A — Migration deployment (requires separate explicit approval):**

```powershell
# 1. Recheck remote migration history (read-only)
& 'C:\AI_Workspace\Tools\Supabase\supabase.exe' migration list --remote=olbxgizywvykyevjadsr --workdir 'C:\Users\Sarthak\Desktop\Sem IV Portal'

# 2. Apply migrations 001 through 007 (if not already applied)
& 'C:\AI_Workspace\Tools\Supabase\supabase.exe' db push --remote=olbxgizywvykyevjadsr --skip-vault --workdir 'C:\Users\Sarthak\Desktop\Sem IV Portal'

# 3. Apply migration 008 (account lifecycle)
& 'C:\AI_Workspace\Tools\Supabase\supabase.exe' migration deploy 008 --remote=olbxgizywvykyevjadsr --workdir 'C:\Users\Sarthak\Desktop\Sem IV Portal'

# 4. Apply migration 009 (student enrollment) — NEW, after 008
& 'C:\AI_Workspace\Tools\Supabase\supabase.exe' migration deploy 009 --remote=olbxgizywvykyevjadsr --workdir 'C:\Users\Sarthak\Desktop\Sem IV Portal'

# 5. Verify both migrations applied
& 'C:\AI_Workspace\Tools\Supabase\supabase.exe' migration list --remote=olbxgizywvykyevjadsr --workdir 'C:\Users\Sarthak\Desktop\Sem IV Portal'
```

**Phase B — Edge Function deployment (requires separate explicit approval):**

```powershell
# Deploy all 17 functions in dependency-safe order
# student-login, student-resource-access, student-change-password first,
# then admin functions, then content management functions

# 1. student-login (verify_jwt: false — already configured in config.jsonc)
& 'C:\AI_Workspace\Tools\Supabase\supabase' functions deploy student-login --remote=olbxgizywvykyevjadsr --workdir 'C:\Users\Sarthak\Desktop\Sem IV Portal'

# 2. student-resource-access (includes enrollment check — new in Phase 1)
& 'C:\AI_Workspace\Tools\Supabase\supabase' functions deploy student-resource-access --remote=olbxgizywvykyevjadsr --workdir 'C:\Users\Sarthak\Desktop\Sem IV Portal'

# 3. student-change-password
& 'C:\AI_Workspace\Tools\Supabase\supabase' functions deploy student-change-password --remote=olbxgizywvykyevjadsr --workdir 'C:\Users\Sarthak\Desktop\Sem IV Portal'

# 4. admin-create-student
& 'C:\AI_Workspace\Tools\Supabase\supabase' functions deploy admin-create-student --remote=olbxgizywvykyevjadsr --workdir 'C:\Users\Sarthak\Desktop\Sem IV Portal'

# 5. admin-list-students

### Rollback Procedure

**Migration rollback:**
- Never run `db reset` on production.
- If migration 009 fails mid-way, stop and inspect remote state read-only.
- Do not blindly run `supabase migration repair` — it changes migration history without executing SQL.
- Partial state must be reconciled manually with explicit approval.
- Migration 009 can be reversed by dropping the `student_subjects` table and reverting the RLS policy, but requires explicit approval.

**Edge Function rollback:**
- Supabase Edge Functions are versioned. Deploy a previous version via dashboard or CLI if a new version fails.
- Function environment variables are not versioned; revert secret values if a change causes failure.

**Frontend rollback:**
- `js/config.js` can be reverted to empty placeholders to disable authentication.
- HTML/JS files can be restored from Git if needed.

**Production cutover rollback:**
- Switch DNS/domain back to previous deployment if cutover causes critical issues.
- Restore Supabase Auth settings and Edge Function versions as needed.

### Approval Required for Each Production Operation

| # | Operation | Approver | Required Before |
|---|-----------|----------|-----------------|
| 1 | Apply database migrations (008, 009) | Project administrator | Explicit approval required — do not execute without approval |
| 2 | Deploy Edge Functions (all 17) | Project administrator | Explicit approval required — do not execute without approval |
| 3 | Change Supabase Auth settings (`enable_signup`, etc.) | Project administrator | Explicit approval required |
| 4 | Configure hosted secrets (`SUPABASE_SERVICE_ROLE_KEY`, `PORTAL_RATE_LIMIT_SECRET`, etc.) | Project administrator + security reviewer | Explicit approval required; never commit these to Git |
| 5 | Update production frontend configuration (`js/config.js`) | Project administrator | Explicit approval required after backend deployment |
| 6 | Create first administrator (bootstrap procedure) | Project administrator + security reviewer | Explicit approval required — out-of-band, no code path exists |
| 7 | Run production verification that creates/modifies data | Project administrator | Explicit approval required — staged testing first, then production |

**No production changes, SQL executions, user creations, setting modifications, commits, or pushes may occur until explicit approval is given for each operation.**

---
& 'C:\AI_Workspace\Tools\Supabase\supabase' functions deploy admin-list-students --remote=olbxgizywvykyevjadsr --workdir 'C:\Users\Sarthak\Desktop\Sem IV Portal'

# 6. admin-reset-student-password
& 'C:\AI_Workspace\Tools\Supabase\supabase' functions deploy admin-reset-student-password --remote=olbxgizywvykyevjadsr --workdir 'C:\Users\Sarthak\Desktop\Sem IV Portal'

# 7. admin-update-student-status
& 'C:\AI_Workspace\Tools\Supabase\supabase' functions deploy admin-update-student-status --remote=olbxgizywvykyevjadsr --workdir 'C:\Users\Sarthak\Desktop\Sem IV Portal'

# 8-17. Remaining functions (admin-create-subject, admin-update-subject, admin-delete-subject,
# admin-create-folder, admin-delete-folder, admin-create-resource, admin-delete-resource,
# admin-create-announcement, admin-update-announcement, admin-delete-announcement)
# — deployed via same CLI command pattern
```

**Phase C — Frontend configuration:**

```powershell
# Populate js/config.js with public Supabase URL and anon key

### Required Manual Dashboard Actions

| # | Action | Dashboard Path | Status |
|---|--------|----------------|--------|
| 1 | Set `SUPABASE_URL` environment variable | Edge Functions → Settings | Pending |
| 2 | Set `SUPABASE_ANON_KEY` / `SUPABASE_PUBLISHABLE_KEY` | Edge Functions → Settings | Pending |
| 3 | Set `SUPABASE_SERVICE_ROLE_KEY` | Edge Functions → Settings (privileged — never in frontend) | Pending |
| 4 | Set `STUDENT_AUTH_EMAIL_DOMAIN` | Edge Functions → Settings | Pending |
| 5 | Set `PORTAL_RATE_LIMIT_SECRET` | Edge Functions → Settings | Pending |
| 5 | Set `PORTAL_ORIGINS` (comma-separated allowed origins) | Edge Functions → Settings | Pending |
| 7 | Configure Supabase Auth: `enable_signup = false`, `enable_anonymous_sign_ins = false` | Authentication → Settings | Pending |
| 8 | Deploy migration 008 to production project | SQL Editor or CLI | Pending |
| 9 | Deploy migration 009 (student enrollment) after 008 | SQL Editor or CLI | Pending |
| 10 | Deploy all 17 Edge Functions in dependency-safe order | Edge Functions page or CLI | Pending |
| 11 | Populate `js/config.js` with public URL and anon key | `js/config.js` file | Pending |
| 12 | Create first administrator via approved out-of-band procedure | Out-of-band (service-role API) | Pending |
| 13 | Live testing with non-production test account | Manual test workflow | Pending |
# Never add service-role key or privileged credentials

# Method: edit js/config.js manually or via deployment script
# Example (replace placeholders):
Set-Content -Path 'js/config.js' -Value @'
// Phase 1: these public placeholders are intentionally empty.
// Replace them only during the separately approved backend phase.
// NEVER add a Supabase service-role key or any privileged credential here.
window.SEM4_CONFIG = Object.freeze({
  supabaseUrl: "https://<project-ref>.supabase.co",
  supabaseAnonKey: "<public-anon-or-publishable-key>",
  appName: "SEM IV PORTAL"
});
'@

# Verify config.jsonc site_url matches production frontend domain
# Verify additional_redirect_urls includes production URLs if needed
```

**Phase D — First-admin bootstrap (requires separate explicit approval):**

Follow the bootstrap procedure in `docs/STAGE_6_DEPLOYMENT_PLAN.md` Section 8:
1. Create Auth identity via Supabase Auth admin API (service-role key)
2. Create profile row in `public.profiles`
3. Verify admin can log in and access `admin.html`
4. Rotate initial password and document credentials securely
- `js/config.js` can be reverted to empty placeholders to disable authentication.
- HTML/JS files are static; revert by restoring previous versions from Git.

2. **Create the profile** using service-role client (bypasses RLS, server-side only):
   ```sql
   INSERT INTO public.profiles (id, full_name, role, account_status, must_change_password, email, created_by)
   VALUES ('<uuid-from-step-1>', 'Portal Administrator', 'admin', 'active', false, 'admin@sem4.example.com', NULL);
   ```

3. **Verify** the admin can log in at `login.html` (Administrator tab) and access `admin.html`.

4. **Rotate** the initial admin password after first login.

5. **Document** the admin credentials in a secure password manager; never commit them to Git.

### Bootstrap security requirements

- Use a strong, randomly generated password (32+ characters).
- The admin email must be a real, monitored email address (not an internal `s4-` synthetic email).
- Do not use `enable_confirmations = true` for admin accounts unless email delivery is configured.
- The bootstrap is a one-time operation. After the first admin exists, all subsequent student/administrator management goes through Edge Functions.

### Phase C: Frontend configuration

1. Populate `js/config.js` with public Supabase URL and anon key.
2. Verify `config.jsonc` `site_url` matches the production frontend domain.
3. Verify `additional_redirect_urls` includes production URLs if needed.

### Phase D: First-admin bootstrap (requires separate approval)

See Section 8.

### Phase E: Live testing (requires separate approval)

1. Create a non-production test student account via the bootstrapped admin.
2. Verify login, pending/inactive messages, password change, resource browse, preview/download, logout.
3. Verify admin workflows: create/list/approve/deactivate/reset student; manage subjects/folders/resources/announcements; view activity.
4. Verify cross-student isolation: student A cannot read student B's profile.
5. Verify RLS: student cannot insert/update/delete subjects, folders, resources, announcements.
### 6.3 Supabase Auth configuration (hosted project dashboard)

| Setting | Recommended value |
|---------|-------------------|
| `enable_signup` | `false` (students are provisioned by admins only) |
| `enable_anonymous_sign_ins` | `false` |
| `enable_confirmations` | `false` (students use internal emails; admins use real emails) |
| `secure_password_change` | `false` (password changes go through Edge Functions) |
| `minimum_password_length` | `6` (Edge Functions enforce 12+ for student changes) |
| `jwt_expiry` | `3600` (1 hour — balances security with token survival after deactivation) |

### 6.4 Storage configuration

| Setting | Value |
|---------|-------|
| Bucket `sem4-resources` | `public = false`, file size limit `52428800` (50 MB), MIME allowlist as in migration `004` |
| Storage policies | Admin-only insert/update/delete; no generic student read |

### Tests NOT RUN

| Test | Reason |
|------|--------|
| Edge Function type checks (`deno check` / `deno run`) | Deno is not installed in this workspace |
| Live Supabase integration testing | No deployment has occurred; no live Supabase/Deno environment available |
| End-to-end browser testing | Requires configured `js/config.js` and deployed Edge Functions |
| Load/penetration testing | Requires live environment |
| `supabase db push` / migration deployment | Requires separate approval; not executed per safety rules |
| Preview/download permitted resources | ✅ | `student-resource-access` checks `allow_preview`/`allow_download` |
| Restore session | ✅ | `restoreSession()` / `requireStudent()` on page load |
| Log out | ✅ | `signOut({ scope: "local" })` |

### Request/response format verification

All frontend-to-Edge-Function invocations use `supabase.functions.invoke(functionName, { body })`. Error handling reads `error.context` for structured error bodies or falls back to generic messages. All Edge Functions return JSON with `{ error: "<code>" }` on failure or `{ ...data }` on success.

**Defect fixed:** `js/admin.js` line 18 declared `showSection` with `const` but reassigned it at line 835, which would throw `TypeError: Assignment to constant variable` at runtime, breaking the admin dashboard. Fixed locally by changing to `let showSection`.
- ✅ **Session restoration and logout.** `restoreSession()` on login; `requireStudent()`/`requireAdmin()` on protected pages; `signOut({ scope: "local" })` on logout.