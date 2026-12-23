# SEM IV PORTAL

A static, responsive Phase 1 frontend for a secure academic resource portal.

## Phase 1 status

Implemented:

- Responsive homepage
- Original SEM IV text/icon brand
- Light and dark themes
- Separate student and administrator login tabs
- Input validation
- Setup-required and pending states
- Privacy notice
- Static project structure

Not implemented in Phase 1:

- Supabase authentication
- Database operations
- Student/admin dashboards
- Account provisioning
- Storage and file management

Authentication is intentionally not functional until Supabase is configured. The pending page makes this explicit and the login page does not create a fake session or accept credentials against a mock backend.

## Security boundary

Browser configuration may contain only the public Supabase URL and anon/publishable key. Never place the Supabase service-role key, database password, or privileged credentials in `js/config.js`, HTML, JavaScript, GitHub Pages, or repository files.

Privileged account operations will require a trusted serverless backend in a later phase.

## Run locally

From the project directory:

```powershell
& '.venv\Scripts\python.exe' -m http.server 4173
```

Open `http://localhost:4173/index.html`.

Python is only used as a temporary local static-file server. The deployed GitHub Pages site remains static HTML/CSS/JavaScript.

## Phase 2 requirements

Phase 2 must add:

1. Supabase public project configuration
2. PostgreSQL migrations
3. RLS policies
4. Secure role assignment
5. Serverless privileged provisioning functions
6. Real authentication and session handling

Wait for project approval before starting Phase 2.
