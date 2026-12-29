# Database Schema

## Tables

### `profiles`

One row per Supabase Auth identity. `student_id` is unique for students and null for administrators. Roles are limited to `admin` and `student`; account status is either `active` or `inactive`.

Important fields: `id`, `student_id`, `full_name`, `roll_number`, `email`, `role`, `account_status`, `must_change_password`, `created_by`, timestamps.

### `subjects`

Administrative subject records. `subject_code` is unique when populated. Subjects support display order, visibility, and soft deletion through `deleted_at`.

### `folders`

Hierarchical folders belong to one subject and may reference a parent folder. Triggers validate parent existence, subject equality, self-parenting, and circular relationships.

### `resources`

Academic file metadata references a subject and optional folder. `storage_path` is unique and maps to the private Storage object. Preview and download permissions are independent. Resources support soft deletion.

### `resource_versions`

Replacement history retains the original filename and each historical storage path. It is administrative metadata and should not be exposed to ordinary students.

### `device_sessions`

Records session references and non-invasive device/browser context. It stores no passwords or auth tokens. IP address is optional and should only be retained if justified and disclosed.

### `activity_logs`

Append-only audit records for future trusted operations. JSONB metadata is constrained to an object. Previews are logged only as preview events and do not prove reading completion.

### `announcements`

Stores published and unpublished notices. Migration `006_announcement_published_at_constraint.sql` enforces that published notices have `published_at`. It aborts without changing data if existing published rows lack a timestamp.

## Relationships

- `profiles.id` -> `auth.users.id`
- `subjects.created_by/deleted_by` -> `profiles.id`
- `folders.subject_id` -> `subjects.id`
- `folders.parent_folder_id` -> `folders.id`
- `resources.subject_id` -> `subjects.id`
- `resources.folder_id` -> `folders.id`
- `resources.uploaded_by/deleted_by` -> `profiles.id`
- `resource_versions.resource_id` -> `resources.id`
- `device_sessions.user_id` -> `profiles.id`
- `activity_logs` references profiles, subjects, folders, resources, and device sessions
- `announcements.created_by` -> `profiles.id`

## Deletion behavior

- Supabase Auth deletion cascades to the corresponding profile.
- Subject and folder deletion is planned as soft deletion. Physical foreign keys use restricted subjects and folders to prevent accidental resource loss.
- Folder parent deletion cascades only for a physical database deletion. Folder soft deletion is the recommended application path.
- Resource version rows cascade on resource deletion.
- Device sessions cascade with profile deletion.
- Activity log foreign references use null-on-delete where practical to preserve audit history.
