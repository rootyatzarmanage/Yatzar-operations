# Yatzar Operations Backend

FastAPI backend using PostgreSQL, SQLAlchemy async sessions, Pydantic validation, and Alembic migrations.

## Requirements

- Python 3.11 or newer
- PostgreSQL 14 or newer
- A PostgreSQL database named `yo_db`

## PostgreSQL Setup

Create the database and user, or use an existing PostgreSQL installation:

```sql
CREATE USER yo_user WITH PASSWORD 'change_this_password';
CREATE DATABASE yo_db OWNER yo_user;
```

Copy `.env.example` to `.env` and set every field before starting the API:

```env
PROJECT_NAME="Yatzar Operations API"
API_V1_PREFIX="/api/v1"
DEBUG=True
HOST=127.0.0.1
PORT=8000
DATABASE_URL="postgresql+asyncpg://yo_user:change_this_password@localhost:5432/yo_db"
DEFAULT_SUPER_ADMIN_USERNAME="superadmin"
DEFAULT_SUPER_ADMIN_EMAIL="admin@yatzar.com"
DEFAULT_SUPER_ADMIN_PASSWORD="replace-this-before-deployment"
SESSION_SECRET="replace-with-a-long-random-secret"
SESSION_COOKIE_NAME="yatzar_session"
SESSION_MAX_AGE=2592000
FRONTEND_ORIGINS="http://localhost:5173,http://127.0.0.1:5173"
```

The backend reads all settings from `Backend/.env`. `Backend/.env.example` is the complete safe template and must be updated whenever a setting is added, removed, or renamed. Never commit `.env` because it contains database credentials and login secrets.

| Setting | Purpose |
| --- | --- |
| `PROJECT_NAME` | API/application name shown by FastAPI |
| `API_V1_PREFIX` | Prefix for all versioned API routes |
| `DEBUG` | Enables reload when running through `run.py` |
| `HOST` / `PORT` | API bind address and port |
| `DATABASE_URL` | PostgreSQL async connection string; must use `postgresql+asyncpg://` |
| `DEFAULT_SUPER_ADMIN_USERNAME` | Username repaired/created by startup seeding |
| `DEFAULT_SUPER_ADMIN_EMAIL` | Email repaired/created by startup seeding |
| `DEFAULT_SUPER_ADMIN_PASSWORD` | Password used when the initial Super Admin account is created |
| `SESSION_SECRET` | Secret used to sign authentication cookies |
| `SESSION_COOKIE_NAME` | HttpOnly session-cookie name |
| `SESSION_MAX_AGE` | Rolling session idle timeout in seconds (default: 30 days) |
| `FRONTEND_ORIGINS` | Comma-separated frontend origins allowed to send cookies |

Authenticated API activity renews the session cookie and browser token. Users
are signed out after `SESSION_MAX_AGE` seconds without authenticated activity.

On every startup, the backend ensures the configured user has the `Super Admin` role, is active, has the configured email, and has full permissions for the seeded menus. The configured password is written as a salted PBKDF2 hash in `users.password_hash` on startup, so changing `DEFAULT_SUPER_ADMIN_PASSWORD` updates the local Super Admin login on the next restart. Use a strong value outside local development.

## Install

From the `Backend` directory:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

On macOS or Linux, activate the environment with:

```bash
source .venv/bin/activate
```

### Attendance selfie verification

On the machine or container running the backend, run these commands from
`Backend` using the same Python environment and service account as the API:

```bash
python -m pip install -r requirements.txt
python setup_face_models.py
```

The setup command downloads and checks the official OpenCV YuNet and SFace
models, then loads both to confirm the backend can use them. Run
`python setup_face_models.py --check` to verify an existing installation
without downloading. If the server cannot download directly, copy the following
model files into its `storage/face-models/` directory and run the check:

```bash
mkdir -p storage/face-models
curl -fL https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx -o storage/face-models/face_detection_yunet_2023mar.onnx
curl -fL https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx -o storage/face-models/face_recognition_sface_2021dec.onnx
```

On Windows, create the same folder with
`New-Item -ItemType Directory -Force storage/face-models` and run the two
download commands using `curl.exe`.

Keep both filenames exactly as shown. The backend loads them from
`Backend/storage/face-models/` without an environment variable. The storage
directory is ignored by Git, so install the models separately on each backend
host. With containers, keep them in the storage volume or provision them after
the volume is mounted. Restart the API after installing or replacing the
dependencies or model files. If check-in still reports that selfie verification
is unavailable, check the API logs for the OpenCV import, model loading, or
inference error.

The employee's **Profile** and **Yatzar Team → Edit employee → Identity &
Registration** share one photo. Saving a new photo from either page also
updates the photo used for selfie check-in. Check-in requires a similarity
score of at least 0.40. Both images must show one clear face. Browser camera
access requires HTTPS or localhost.

### Attendance email notifications

Run `alembic upgrade head`, then open **Attendance → SMTP** as Super Admin and
save the sender settings. **TLS** uses STARTTLS, just as in Workspace → Platforms.
Attendance uses the server's default SMTP settings when the dedicated sender
is unset or disabled. SMTP passwords are encrypted and never shown in the form.

In **Control Panel → Mail Editor → Attendance emails**, select a request,
decision, or delivery summary template. Add To and optional Cc addresses in
**Control Panel → Notification Recipients → Attendance delivery summary
recipients**.

Use **Attendance admin notification recipients** on the same page to add To
and optional Cc addresses for admin emails. When no To addresses are saved,
the emails go to the default attendance approvers. Use App Permission to
grant approval access to a user's role when needed.

| Attendance action | Email recipient |
| --- | --- |
| Submit On Duty, Leave, or Regularization for approval | Configured attendance admin recipients, or the default approvers if the list is empty |
| A check-in or check-out creates a new flagged punch | The same attendance admin recipients |
| Approve or reject a request, individually or in bulk | The requesting employee's login email |
| Resolve an automatically flagged punch | The employee's login email |
| Process a request or decision email | Configured attendance summary recipients |

App Permission lists Attendance globally. **View** opens Attendance,
**Create** allows submitting requests, and **Update** allows reviewing other
employees' requests. Rejection requires a reason, which is included in the
employee's email. The SMTP tab stays reserved for Super Admin.

## Database Migration

Run migrations from the `Backend` directory:

```powershell
alembic upgrade head
```

The active history is consolidated into `20261017_baseline`. It creates a fresh
database or reconciles existing tables without dropping application data. It
also applies the SMTP schedule/delivery schema and annual customer numbers.
Existing recognized legacy revision markers are adopted transactionally during
upgrade; do not run `alembic stamp head` to bypass schema changes.

Historical scripts are preserved in `alembic/legacy_versions/` and are not
executed. The baseline uses a frozen JSON schema snapshot, not live ORM models.
Future changes should be new revisions following this baseline. The baseline
itself refuses destructive downgrades. Backups provide recovery across the
consolidation boundary.

Run migrations before starting the API. Startup now validates the schema instead
of creating tables outside Alembic. `alembic heads` should report one head;
`alembic current` after upgrading should report `20261215_employee_experiences`.
Customer IDs use `CUS-YYYY-NNNN`, with an annual series shared across workspaces.
The repository reads the highest numeric suffix from `contacts.customer_id`,
including soft-deleted contacts and contacts moved to another stage. A PostgreSQL
transaction advisory lock serializes allocation until the contact update commits;
the existing unique index provides additional duplicate protection. No counter
table is required; migration `20261026_contact_customer_ids` removes the historical counter table if
present. Permanently deleting the highest numbered contact can allow its number
to be reused. Normal soft deletion preserves the number.

The `users` table stores login accounts and hashed passwords. The `employees` table stores employee details and links each Teams employee to one user account. Employee deletes are soft deletes and deactivate the linked account.
Authentication uses an HttpOnly signed session cookie. Set `SESSION_SECRET` to a strong private value in `.env` before deployment.
`FRONTEND_ORIGINS` must include the exact origin used by the Vite frontend so browsers can send the session cookie.
The `menus`, `roles`, and `role_permissions` tables back App Permission. Roles and permission rows are soft-deletable and carry created/updated/deleted audit columns.

## Run the API

```powershell
.\.venv\Scripts\python.exe run.py
```

Alternatively:

```powershell
uvicorn yo.main:app --reload --host 127.0.0.1 --port 8000
```

Open the API documentation at:

- Swagger UI: http://127.0.0.1:8000/docs
- ReDoc: http://127.0.0.1:8000/redoc

## Project Structure

```text
yo/
â”œâ”€â”€ api/v1/endpoints/       HTTP endpoints
â”œâ”€â”€ core/config/            application settings
â”œâ”€â”€ core/database/          base, engine, session, dependencies
â”œâ”€â”€ core/schemas/           common response envelopes
â”œâ”€â”€ models/                 SQLAlchemy models
â”œâ”€â”€ repositories/           database queries
â”œâ”€â”€ schemas/requests/       validated request schemas
â”œâ”€â”€ schemas/responses/      response schemas
â”œâ”€â”€ services/               business logic
â””â”€â”€ main.py                 FastAPI application
```

All request bodies are validated before service execution. Successful responses include `"validation": {}`.

## API Endpoints

### Expenses

Employees can submit single or bulk expense requests using their authenticated
employee profile; the API does not accept an employee ID from the client.
Super Admins can view all requests, approve or reject pending claims, and record
reimbursements for approved claims. Reimbursement recording stores a date and
optional reference; it does not initiate a bank transfer. Receipt images are
stored under `storage/expense-receipts/` with access restricted to the owner and
Super Admins.

- `GET /api/v1/expenses` lists the current employee's requests or all requests for Super Admins.
- `POST /api/v1/expenses` creates 1–20 requests for the authenticated employee.
- `PATCH /api/v1/expenses/{expense_id}/review` approves or rejects a pending request.
- `PATCH /api/v1/expenses/{expense_id}/payment` marks an approved request as paid.
- `POST /api/v1/expenses/{expense_id}/attachments` uploads a receipt image.

Run `alembic upgrade head` before starting the API to create the expense tables.

### Bulk email tags and recipient switches

`POST /api/v1/email-marketing` and `PUT /api/v1/email-marketing/{campaign_id}`
accept multiple tags in `tag_ids`. Existing clients can still send scalar
`tag_id`; responses include `tag_ids` and the first tag as legacy `tag_id`.
The existing `email_marketing` table stores the UUID array. The migration
backfills existing single-tag campaigns without changing their recipients.
No additional application tables are created.

Example bulk campaign body (replace the example UUIDs with existing records):

```json
{
  "workspace_id": "11111111-1111-4111-8111-111111111111",
  "campaign_name": "Department update",
  "from_email": "marketing@example.com",
  "mail_type": "Bulk Email",
  "tag_ids": [
    "22222222-2222-4222-8222-222222222222",
    "33333333-3333-4333-8333-333333333333"
  ],
  "selection_mode": "selected",
  "selected_user_ids": ["44444444-4444-4444-8444-444444444444"],
  "subject": "Department update",
  "content": "<p>Hello!</p>",
  "scheduled_at": null
}
```

`selected_user_ids` contains **contact UUIDs**, not login-user UUIDs. With
`selection_mode: "selected"`, those contacts are enabled and all other eligible
contacts across the selected tags are saved as disabled in the existing
`email_marketing_recipients` table. With `selection_mode: "all"`, every eligible
contact is enabled and `selected_user_ids` must be empty. Invalid/inactive tags,
contacts outside the selected workspace/tags, opt-outs, deleted contacts and
contacts without email addresses cannot be selected for delivery.

List saved recipient rows with
`GET /api/v1/email-marketing/{campaign_id}/recipients?workspace_id=...`.
Toggle a saved recipient using
`PATCH /api/v1/email-marketing/recipients/{recipient_id}/status?workspace_id=...`
with `{"is_enabled": false}` or `{"is_enabled": true}`. A change locks the
campaign against the sender; already-sent recipients and completed campaigns
return 409. The worker only sends to enabled rows and rechecks tag membership,
active tags, workspace, opt-outs and current email before delivery. Shared email
addresses use the existing delivery log to avoid sending the same message twice.
Null/omitted `scheduled_at` queues immediately, so send the intended enabled
contact list in the create request; use a future schedule when switches need
to be changed before delivery.

| Method | Endpoint                          | Description             |
| ------ | --------------------------------- | ----------------------- |
| POST   | `/api/v1/auth/login`              | Sign in with a username/email and password |
| GET    | `/api/v1/auth/me`                 | Get the current signed-in user |
| POST   | `/api/v1/auth/logout`             | Clear the signed-in session |
| GET    | `/api/v1/profile/employee`        | Get the signed-in employee's own profile |
| PUT    | `/api/v1/profile/employee`        | Update allowed personal profile fields |
| POST   | `/api/v1/profile/employee/experiences` | Add a work experience entry |
| PUT    | `/api/v1/profile/employee/experiences/{experience_id}` | Update an owned work experience entry |
| DELETE | `/api/v1/profile/employee/experiences/{experience_id}` | Remove an owned work experience entry |
| POST   | `/api/v1/profile/employee/photo`  | Upload the signed-in employee's profile photo |
| POST   | `/api/v1/profile/employee/files/id-proof` | Upload the signed-in employee's ID proof |
| POST   | `/api/v1/profile/employee/change-password` | Change the signed-in employee's password |
| POST   | `/api/v1/employees`               | Create a Teams employee |
| GET    | `/api/v1/employees`               | List active employees   |
| GET    | `/api/v1/employees/{employee_id}` | Get an employee         |
| PUT    | `/api/v1/employees/{employee_id}` | Update an employee      |
| DELETE | `/api/v1/employees/{employee_id}` | Soft-delete an employee |
| GET    | `/api/v1/roles`                   | List active roles       |
| POST   | `/api/v1/roles`                   | Create a role           |
| PUT    | `/api/v1/roles/{role_id}`         | Update role permissions |
| DELETE | `/api/v1/roles/{role_id}`         | Soft-delete a role      |

Employee profile routes are scoped to the authenticated user's active employee
record. They reject Super Admin and non-employee accounts, and do not accept
changes to employee codes, employment details, workspace assignments, or login
access. Existing generic `/api/v1/profile` routes remain available for the
separate Admin/Super Admin profile flow.

Example request:

```json
{
  "employee_name": "Aarav Mehta",
  "employee_type": "Full-time",
  "date_of_birth": "1995-04-12",
  "gender": "Male",
  "mobile_number": "+91-9000000000",
  "email": "aarav.mehta@example.com",
  "address_line1": "1 Main Street",
  "country": "India",
  "state": "Maharashtra",
  "district": "Mumbai",
  "pincode": "400001",
  "date_of_joining": "2026-10-01",
  "department": "Operations",
  "designation": "Manager",
  "work_location": "Mumbai HQ",
  "employment_status": "Active",
  "username": "aarav.mehta",
  "login_email": "aarav.mehta@example.com",
  "password": "change-me-now",
  "role": "Employee",
  "is_active": true
}
```

## Verification

The customer-number integration tests use disposable PostgreSQL schemas and
require a database user with permission to create schemas. From `Backend`, run:

```bash
RUN_DATABASE_TESTS=1 venv/bin/python -m unittest discover -s tests -v
```

After PostgreSQL is running and `.env` is configured:

```powershell
python test_api.py
```

## Configuration and documentation maintenance

Update this README and `Backend/.env.example` in the same change whenever you:

1. Add, remove, or rename a `Settings` field.
2. Change authentication, cookies, CORS, database, or startup-seeding behavior.
3. Add or remove an API endpoint.
4. Change a migration, required dependency, or startup command.

After each such change:

```powershell
alembic upgrade head
python -m compileall yo
```

Run the frontend build from `Frontend`:

```powershell
npm run build
```

For local development, keep `Frontend/.env` aligned with the backend URL and keep `FRONTEND_ORIGINS` aligned with the browser origin. Update the relevant README section immediately so configuration and behavior are never documented only in source code.

# To Run use this 

# Create virtual environment

python -m venv venv

# Activate virtual environment
.\venv\Scripts\Activate.ps1

# Upgrade pip
python -m pip install --upgrade pip

# Install requirements
pip install -r requirements.txt

# to run
python run.py

# Seed command 
python -m yo.seeders.admin


venv/bin/python -m yo.seeders.admin

## Employee drafts and employee codes

For an existing database without an Alembic revision, run the targeted upgrade
from `Backend` before starting the API:

```bash
venv/bin/python -m yo.core.database.upgrade_employee_status
```

This applies only the employee status migration in a transaction and can be
rerun. It does not stamp or replay historical migrations. Do not run the full
Alembic history on an unversioned existing database: revision `b7f3d7f0a1c2`
drops and recreates ORM tables. For databases with an established migration
history, use `alembic upgrade head` through the normal migration process.

`create_all()` does not alter existing tables. The new migration merges the
existing migration heads, marks existing employees as saved, and permits
incomplete drafts in the `employees` table. The legacy
`employee_drafts` table is retained as an archive; its old JSON records are not
exposed or automatically converted by these endpoints.

All employee routes require authentication and use the configured API v1 prefix.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/employees` | Create a complete employee with `status=1` and a user account. |
| POST | `/employees/draft` | Create an incomplete employee with `status=0`; accepts employee fields only. |
| GET | `/employees` | Retrieve by optional `employee_id` or `employee_code`, or list with `search`, optional `status`, `page=1`, and `per_page=5`. |
| GET | `/employees/drafts` | Retrieve or search only drafts, with the same optional identifiers and pagination. |
| PUT | `/employees/{employee_id}` | Update employee fields; saved employees also accept account changes. |
| PUT | `/employees/{employee_id}/save` | Submit the complete employee creation payload to finalize a draft and create its account. |
| DELETE | `/employees/{employee_id}` | Soft-delete a draft or saved employee. |
| GET | `/employees/codes` | Return `employee_codes`, containing all codes stored on non-deleted employees, including drafts. |

Draft saving preserves its assigned code. Supply account credentials only when
creating a saved employee or finalizing a draft. Use the save endpoint to change
a draft's status to `1`; the normal update endpoint does not accept status.
Duplicate codes or account identifiers return HTTP 409, including concurrent
creation conflicts. New frontend integrations should use these employee routes
instead of the removed support draft routes.

Employee and draft retrieval responses put a single `EmployeeResponse` directly
in `data` when an identifier is supplied, otherwise `data` contains `items`,
`total`, `page`, and `per_page`. `employee_id` takes precedence if both identifiers
are supplied. Search and pagination apply to lists. Optional `status` filters
employee lists and individual employee lookups; `/employees/drafts` always
restricts results to status `0`. Blank searches are ignored. Deleted employees
are excluded from retrieval and the codes API, while their codes remain reserved
for uniqueness. Code generation is private service logic used only on creation.
There are no GET routes with path parameters in the Employee router.
