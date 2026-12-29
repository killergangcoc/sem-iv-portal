# SEM IV PORTAL

A secure, responsive academic resource portal for Semester IV students and administrators.

## Current Status

### Implemented (locally)

- Responsive homepage with student/admin sign-in entry points
- Student ID + password login via Supabase Edge Function (`student-login`)
- Administrator email/password login with server-side role verification
- Pending account handling (approval required before access)
- Forced password-change workflow for temporary passwords
- Student resource browser: subjects, nested folders, resource listing, document preview, authorized downloads
- Announcements for students
- Student password change and logout
- Admin dashboard (`admin.html` + `admin.js`):
  - Student management: list/search, create, activate/deactivate, reset password
  - Subject management: create, update visibility, delete
  - Folder management: create, delete
  - Resource management: upload with preview/download permissions, delete
  - Announcement management: create, publish/unpublish, delete
  - Activity monitoring: view activity log
- Supabase database migrations `001`-`008` (RLS, account lifecycle, rate limiting, private storage)
- 17 Supabase Edge Functions (7 auth/account + 10 admin content management)
- Private Supabase Storage bucket (`sem4-resources`) with signed URL delivery
- Row Level Security on all tables
- No service-role credentials in frontend

### Not yet deployed

- Migration `008` has not been deployed to production (requires separate approval)
- Edge Functions have not been deployed (requires separate approval)
- `js/config.js` contains empty placeholder values; public Supabase URL and anon key must be configured during approved deployment
- No real users or administrators have been created

## Security boundary

Browser configuration may contain only the public Supabase URL and anon/publishable key. Never place the Supabase service-role key, database password, or privileged credentials in `js/config.js`, HTML, JavaScript, GitHub Pages, or repository files.

All privileged operations (student provisioning, status changes, password resets, content management) are performed by server-side Edge Functions that verify administrator authorization before acting.

## Run locally

From the project directory:

```powershell
& '.venv\Scripts\python.exe' -m http.server 4173
```

Open `http://localhost:4173/index.html`.

Python is only used as a temporary local static-file server. Authentication and database operations require Supabase configuration (see `js/config.js`).

## Project documentation

- `docs/PROJECT_STATUS.md` — implementation status, blockers, next steps
- `docs/DATABASE_SCHEMA.md` — schema reference
- `docs/SECURITY_ARCHITECTURE.md` — RLS and security model
- `docs/STORAGE_ARCHITECTURE.md` — storage and signed URL design
- `docs/AUTHENTICATION_ARCHITECTURE.md` — authentication design
- `docs/PHASE_2A_SETUP.md` — deployment and verification procedures
