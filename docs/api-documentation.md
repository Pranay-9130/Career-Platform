# REST API Specification: Student Career Platform

**Base URL:** `/api`  
**Protocol:** HTTPS / JSON REST  
**Authentication:** Bearer JWT Header (`Authorization: Bearer <token>`) or Secure HTTP-only Cookie  
**Document Version:** 1.0.0  

---

## 1. Global Standards & Error Format

### 1.1. Standard Success Response
```json
{
  "success": true,
  "data": { ... },
  "message": "Operation completed successfully"
}
```

### 1.2. Standard Error Response
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid email format",
    "details": [
      { "field": "email", "issue": "value is not a valid email address" }
    ]
  }
}
```

### 1.3. Standard HTTP Status Codes
- `200 OK`: Request succeeded.
- `201 Created`: Resource successfully created.
- `400 Bad Request`: Validation failure or business logic error.
- `401 Unauthorized`: Missing, expired, or invalid authentication credentials.
- `403 Forbidden`: Authenticated user lacks required permissions/roles.
- `404 Not Found`: Target resource does not exist.
- `422 Unprocessable Entity`: Request body failed schema validation.
- `429 Too Many Requests`: Rate limit exceeded (e.g. OTP requests).
- `500 Internal Server Error`: Unhandled server exception.

---

## 2. API Endpoints Catalog

### 2.1. Authentication (`/api/auth`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Register a student and immediately issue an authenticated session |
| `POST` | `/api/auth/login` | Public | Verify credentials and issue an access token plus HttpOnly refresh cookie |
| `POST` | `/api/auth/send-otp`, `/api/auth/verify-otp`, `/api/auth/resend-otp` | Public | Retired: always `410 Gone`. Accounts are active right after registration |
| `POST` | `/api/auth/google` | Public | Verify a Google ID token and sign in or register safely |
| `POST` | `/api/auth/forgot-password` | Public | Email a 6-digit reset code and a reset link |
| `POST` | `/api/auth/verify-reset-otp` | Public | Check the 6-digit code (5 minutes) and return a single-use reset token |
| `POST` | `/api/auth/verify-reset-token` | Public | Check a reset link token (15 minutes) before showing the new password form |
| `POST` | `/api/auth/reset-password` | Public | Set a new password with the reset token; signs out every session |
| `POST` | `/api/auth/change-password` | Signed in | Body `current_password`, `new_password` (8 to 128 chars, must differ). `400` if the current password is wrong, `429` after repeated wrong guesses. Signs out every other session; this one stays signed in |
| `POST` | `/api/auth/delete-account` | Signed in (not admin) | Body `password`, or `confirm_email` for accounts made with Google. Signs out every session and schedules deletion 30 days later (`purge_after`). `400` on a wrong password, `403` for admins. Signing in before then cancels it and the login response has `deletion_cancelled: true` |
| `GET` | `/api/auth/me` | Signed in | The signed-in user |
| `POST` | `/api/auth/refresh` | Refresh cookie | Rotate the HttpOnly refresh cookie and issue a new access token |
| `POST` | `/api/auth/logout` | Browser session | Clear the HttpOnly refresh cookie |

---

### 2.2. Users & Profiles (`/api/users`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/users/me` | Auth (Self) | Retrieve current authenticated user profile |
| `PUT` | `/api/users/me` | Auth (Self) | Update student profile information, bio, skills |
| `POST` | `/api/users/me/avatar` | Auth (Self) | Upload avatar photo (multipart/form-data) |
| `GET` | `/api/users/:username` | Public | Get public student portfolio and approved projects |

---

### 2.3. Projects (`/api/projects`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/projects` | Public | Search & list published projects with filters & pagination |
| `GET` | `/api/projects/:slug` | Public | Retrieve full project details, screenshots, and metadata |
| `POST` | `/api/projects` | Auth | Create new project submission or save draft |
| `PUT` | `/api/projects/:id` | Auth (Owner) | Update an existing draft or modify requested changes |
| `POST` | `/api/projects/:id/submit`| Auth (Owner) | Submit draft project for admin review |
| `POST` | `/api/projects/:id/upload-zip`| Auth (Owner)| Securely upload project ZIP archive (max 50MB) |
| `POST` | `/api/projects/:id/screenshots`| Auth (Owner)| Upload screenshots gallery |
| `GET` | `/api/projects/:id/download`| Auth | Get time-limited presigned URL to download project ZIP |
| `POST` | `/api/projects/:id/save` | Auth | Bookmark or unbookmark project |
| `GET` | `/api/projects/my-projects`| Auth (Owner)| List all projects authored by current student |

---

### 2.4. Jobs & Internships (`/api/jobs`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/jobs` | Public | Discover jobs and internships with query filters |
| `GET` | `/api/jobs/:slug` | Public | Get comprehensive job description and apply metadata |
| `POST` | `/api/jobs/:id/save` | Auth | Bookmark or unbookmark job |
| `POST` | `/api/jobs/:id/apply` | Auth | Track an application for this job (`201`; `200` with the same row if already applied; `404` for unknown job) |
| `GET` | `/api/jobs/saved` | Auth | Retrieve all saved jobs for current student |

---

### 2.5. Applications Tracker (`/api/applications`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/applications` | Auth | List your tracked applications. Query: `status_filter`, `search`, `job_id` |
| `GET` | `/api/applications/stats` | Auth | Counts per status for the tracker header |
| `GET` | `/api/applications/:id` | Auth (Owner) | Get one tracked application |
| `POST` | `/api/applications` | Auth | Create a new tracked application record |
| `PUT` | `/api/applications/:id` | Auth (Owner) | Update status (`Applied`, `Interviewing`, etc.) and notes |
| `DELETE`| `/api/applications/:id` | Auth (Owner) | Remove an application from tracker |

---

### 2.6. Resumes & Templates (`/api/resumes` & `/api/templates`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/templates` | Public | List ATS-friendly resume templates with preview images |
| `GET` | `/api/templates/:id` | Public | Get specific template styling configuration |
| `GET` | `/api/resumes` | Auth | List resumes created by the authenticated student |
| `POST` | `/api/resumes` | Auth | Create new resume from selected template |
| `GET` | `/api/resumes/:id` | Auth (Owner) | Get structured resume data |
| `PUT` | `/api/resumes/:id` | Auth (Owner) | Save updated resume content sections |
| `POST` | `/api/resumes/:id/export-pdf`| Auth (Owner)| Trigger server-side PDF generation & return download link |

---

### 2.7. ATS Analyzer (`/api/ats`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/ats/analyze` | Auth | Send resume content + job description for Gemini AI scoring |
| `GET` | `/api/ats/history` | Auth | Retrieve historical ATS analysis reports for current user |
| `GET` | `/api/ats/:id` | Auth (Owner) | Retrieve specific ATS score report details |

---

### 2.8. Notifications (`/api/notifications`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/notifications` | Auth | List notifications, newest first. Query: `unread_only`, `limit` (1 to 100, default 30) |
| `GET` | `/api/notifications/unread-count` | Auth | Number of unread notifications |
| `PUT` | `/api/notifications/:id/read` | Auth (Owner or Admin) | Mark one notification as read |
| `PUT` | `/api/notifications/read-all` | Auth | Mark all of your unread notifications as read |
| `DELETE` | `/api/notifications/:id` | Auth (Owner or Admin) | Dismiss a notification (`204`) |

---

### 2.9. Administration Console (`/api/admin`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/admin/metrics` | Admin | High-level platform statistics and KPIs |
| `GET` | `/api/admin/projects/pending`| Admin | List all projects currently awaiting moderation |
| `POST` | `/api/admin/projects/:id/review`| Admin | Submit review decision (`Approved`, `Changes Requested`, `Rejected`) |
| `POST` | `/api/admin/jobs` | Admin | Create official verified job or internship listing |
| `PUT` | `/api/admin/jobs/:id` | Admin | Edit or deactivate job listing |
| `GET` | `/api/admin/students` | Admin | Query student list, inspect activity, or moderate accounts |

---

### 2.10. Resume Builder (`/api/resume-builder`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/resume-builder/resumes` | Auth | List your builder resumes |
| `POST` | `/api/resume-builder/resumes` | Auth | Create a resume (`201`) |
| `GET` | `/api/resume-builder/resumes/:id` | Auth (Owner) | Get one resume document |
| `PUT` | `/api/resume-builder/resumes/:id` | Auth (Owner) | Save resume content (used by autosave) |
| `DELETE` | `/api/resume-builder/resumes/:id` | Auth (Owner) | Delete a resume (`204`) |
| `POST` | `/api/resume-builder/resumes/:id/duplicate` | Auth (Owner) | Copy a resume |
| `GET` | `/api/resume-builder/import` | Auth | Profile, skills and projects to prefill a new resume |
| `GET` | `/api/resume-builder/resumes/:id/export` | Auth (Owner) | Download as `?format=pdf` (default) or `docx`. The file name in `Content-Disposition` is UTF-8 safe |

---

### 2.11. Placement Preparation (`/api/placement-preparation`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/placement-preparation/roles` | Auth | Active roles with topics and published material counts |
| `GET` | `/api/placement-preparation/roles/:slug` | Auth | One role by slug |
| `GET` | `/api/placement-preparation/roles/:slug/materials` | Auth | Published PDFs for a role. Query: `topic_id`, `search` |
| `GET` | `/api/placement-preparation/materials/:id/preview` | Auth | Stream the PDF inline |
| `GET` | `/api/placement-preparation/materials/:id/download` | Auth | Download the PDF and count the download |

Admin routes live under `/api/admin/placement-preparation` and need the Admin role:

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET`, `POST` | `/roles` | List or create roles. Slugs are normalized from the slug or name |
| `PUT`, `DELETE` | `/roles/:id` | Update or delete a role |
| `POST` | `/roles/:id/topics` | Add a topic to a role |
| `PUT`, `DELETE` | `/topics/:id` | Update or delete a topic |
| `GET` | `/materials` | List materials, filterable by role and topic |
| `POST` | `/materials/upload` | Upload a PDF (multipart). The topic must belong to the chosen role |
| `PUT`, `DELETE` | `/materials/:id` | Update or delete a material |
| `POST` | `/materials/:id/replace` | Replace the PDF file of a material |

---

### 2.12. Feature Announcements (`/api/announcements`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/announcements/active` | Auth | Published announcements with your status (`UNSEEN`, `SEEN`, `DISMISSED`, `DEFERRED`), unread count and popup list |
| `POST` | `/api/announcements/:id/track` | Auth | Record `SEEN`, `DISMISSED` or `DEFERRED`. Drafts and unknown ids return `404` |
| `GET` | `/api/admin/announcements` | Admin | All announcements with seen and dismissed counts |
| `POST` | `/api/admin/announcements` | Admin | Create a draft or published announcement (`201`) |
| `PUT` | `/api/admin/announcements/:id` | Admin | Update fields or publish a draft |
| `DELETE` | `/api/admin/announcements/:id` | Admin | Delete an announcement and its tracking rows |

---

### 2.13. SEO (served from the API root, no `/api` prefix)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/sitemap.xml` | Public | Public pages plus published projects and active jobs |
| `GET` | `/robots.txt` | Public | Crawler rules. Must match `frontend/public/robots.txt` |

---

### 2.14. App download (`/api/download`)

The mobile app is the website installed as a web app, so these only point people to the install page.

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/download/android-apk` | Public | Old APK link. `302` to `https://aspirespath.com/download-app` |
| `GET` | `/api/download/app-info` | Public | Web app details: platforms, install page, size, update policy |
