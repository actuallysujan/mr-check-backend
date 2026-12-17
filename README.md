# MR Check Backend

Customer QR Pass Generation & One-Time Entry Verification API with **Admin + Staff** role separation.

---

## Key Security & Role Rules

1. **Two Login Screens**:
   - **Admin Login**: `POST /api/admin/login` (seeded automatically from `ADMIN_EMAIL` & `ADMIN_PASSWORD` in `.env` — no public register API).
   - **Staff Login**: `POST /api/staff/login` (direct staff self-registration is disabled — **only Admin** can create or delete Staff accounts).
2. **Unique Alphanumeric `ticketId` — Sent With QR When Sharing, Hidden on Admin/Staff UI**:
   - Every customer pass generates a unique complex uppercase alphanumeric `ticketId` (e.g. `TKT-9K4X7M2P8R`), encoded inside the QR image.
   - **Not shown on Admin or Staff UI screens**: `GET /api/customers/next-ids`, `GET /api/customers`, `GET /api/customers/:id`, `GET /api/admin/customers`, `GET /api/admin/staff/:staffId/customers`, and `POST /api/customers/scan` exclude `ticketId` so it never displays on Staff or Admin forms/tables.
   - **Included when sharing with the customer**: `POST /api/customers` (inside `share`) and `GET /api/customers/:id/share` return `{ customerName, customerId, ticketId, qrCodeImage, shareText }` so when Staff shares the QR to the customer (WhatsApp / Share Sheet), the customer receives both the QR image and their alphanumeric `ticketId`.
3. **Role Hierarchy (Main Admin → Admin → Staff)**:
   - **Main Admin (`isSuperAdmin: true`)**: Seeded from `.env` (`ADMIN_EMAIL` & `ADMIN_PASSWORD`). Can create new Admins, promote Staff to Admin (preserving their password), demote Admins back to Staff, delete Admins, plus all Admin permissions.
   - **Regular Admin (`isSuperAdmin: false`)**: Logs into Admin Login. Can create/view/delete Staff, view all customers under any Staff (`?status=scanned|pending`), create/delete customer passes, and view stats (cannot create/promote/delete other Admins).
   - **Staff**: Logs into Staff Login. Can create customer pass, share QR + `ticketId`, view their own created customer list (**cannot delete**), and scan QR / enter Ticket ID (`1st scan` → Entry Granted, `2nd+ scan` → Already Scanned / Entry Denied).

---

## Render / Cloud Environment Variables

Set these in **Render → Environment**:
```env
MONGO_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/
JWT_SECRET=your_strong_production_secret
JWT_EXPIRES_IN=30d
ADMIN_NAME=Main Admin
ADMIN_EMAIL=admin@mrcheck.com
ADMIN_PASSWORD=admin123
```
*(Change `ADMIN_EMAIL` and `ADMIN_PASSWORD` to your desired production admin credentials before first deploy!)*

---

## Complete API Reference

### 1. Admin APIs (`/api/admin`)

#### `POST /api/admin/login` *(Public — Main Admin & Regular Admins)*
- **Body**: `{ "email": "admin@mrcheck.com", "password": "admin123" }`
- **Response**: `{ "success": true, "token": "<admin_jwt>", "admin": { "id", "name", "email", "role": "super_admin" | "admin", "isSuperAdmin": true | false } }`

#### Main Admin ONLY Endpoints *(Requires Main Admin Bearer token)*
- **`GET /api/admin/admins`** — List all Admins (Main Admin + created/promoted Admins).
- **`POST /api/admin/admins`** — Create a new Admin directly (`{ "name": "New Admin", "email": "admin2@example.com", "password": "password123" }`).
- **`POST /api/admin/staff/:staffId/promote`** *(also `POST /api/admin/admins/promote` with `{ "staffId": "..." }`)* — Promote an existing Staff member to Admin. Keeps their existing email & password automatically (or pass optional `{ "password": "..." }` to set a new password).
- **`POST /api/admin/admins/:adminId/demote`** — Demote a regular Admin back to Staff (Main Admin cannot be demoted).
- **`DELETE /api/admin/admins/:adminId`** — Delete a regular Admin (Main Admin cannot delete themselves).
- **`GET /api/admin/reports/staff-activity`** — Complete JSON breakdown for Super Admin showing total customers/headcount AND per-Staff/Admin counts of **tickets given** vs **tickets scanned at entry**.
- **`GET /api/admin/export/customers`** *(also `/api/admin/export/customers.xlsx` and `/api/admin/customers/export`)* — Downloads a complete **3-sheet Excel `.xlsx` workbook** (`Customers List` with Ticket Given By & Scanned By columns, `Staff Activity Summary`, and `Overview`).
  - Optional filters: `?status=pending|scanned&passType=single|bulk&staffId=...&scannedByStaffId=...&fromDate=YYYY-MM-DD&toDate=YYYY-MM-DD`.

#### All Admins Endpoints *(Main Admin & Regular Admins)*

- **`GET /api/admin/me`** — Current Admin profile.
- **`GET /api/admin/stats`** — Global dashboard counts (`{ totalStaff, totalCustomers, pendingEntry, entered, addedToday, scannedToday }`).
- **`POST /api/admin/staff`** — Create a Staff account (`{ "name": "Rahul", "email": "staff@example.com", "password": "password123" }`).
- **`GET /api/admin/staff`** — List all Staff accounts with per-staff breakdown (`{ totalCustomers, pendingEntry, entered, scansPerformed }`).
- **`DELETE /api/admin/staff/:staffId`** — Delete a Staff account (pass `?deleteCustomers=true` to also delete passes created by that staff).
- **`GET /api/admin/staff/:staffId/customers`** — View all customers under a specific Staff login.
  - Filter by scan status: `?status=pending` or `?status=scanned`
  - Search by name or `customerId`: `?search=CUST-0001`
  - Fast list without Base64 image: `?includeQrImage=false`
- **`GET /api/admin/customers`** — View all customers across all staff (`?staffId=<id>&status=pending|scanned&search=...&page=1&limit=50`).
- **`POST /api/admin/customers`** — Admin create single customer pass (`{ "name": "Customer Name", "category": "VIP" | "Couple" | "Stag", "staffId": "<optional_staff_id>" }`).
- **`POST /api/admin/customers/bulk`** — Admin create **Bulk Group Pass** (1 QR for `N` entries — individual member names not required):
  ```json
  {
    "name": "Rahul Family Group",
    "category": "VIP",
    "totalEntries": 10,
    "staffId": "<optional_staff_id>"
  }
  ```
- **`DELETE /api/admin/customers/:id`** — Delete any customer pass by `_id` or `CUST-0001`.

---

### 2. Staff Auth APIs (`/api/staff`)

- **`POST /api/staff/login`** *(Public)*
  - **Body**: `{ "email": "staff@example.com", "password": "password123" }`
  - **Response**: `{ "success": true, "token": "<staff_jwt>", "staff": { "id", "name", "email", "role": "staff" } }`
- **`GET /api/staff/me`** *(Requires Staff Bearer token)* — Logged-in staff profile.
- *(Note: `POST /api/staff/register` returns `403 Forbidden` — only Admin can create staff.)*

---

### 3. Staff Pass & QR Scanner APIs (`/api/customers`)

*(Requires `Authorization: Bearer <staff_jwt>` — Admin token also accepted)*

- **`GET /api/customers/next-ids`** — Preview next sequential Customer ID (`{ nextSerialNumber: 1, nextCustomerId: "CUST-0001" }`). `ticketId` is hidden.
- **`POST /api/customers`** — Create single customer pass (`{ "name": "Rahul", "category": "Silver Stag" | "Silver Couple" | "VIP Stag" | "VIP Couple" }`).
  - Also accepts `{ "name": "Rahul", "tier": "Silver" | "VIP", "type": "Stag" | "Couple" }`.
  - Renders a branded **`WYSHNAVI EVENTS`** QR image with **6 distinct color themes** and a centered 2-line badge (`SILVER / STAG`, `SILVER / COUPLE`, `VIP / STAG`, `VIP / COUPLE`, `SILVER / 3 ENTRIES`, `VIP / 5 ENTRIES` — never writes `"BULK"`).
  - `customer` object (for UI): `{ id, serialNumber, name, customerId, tier, category, categoryLabel, passType, totalEntries, members, qrCodeImage, isScanned, scannedAt, createdAt }` (no `ticketId` on UI).
  - `share` object (to send to customer with QR): `{ eventName: "WYSHNAVI EVENTS", customerName, customerId, tier, category, categoryLabel, passType, totalEntries, members, ticketId: "TKT-9K4X7M2P8R", qrCodeImage, shareText }`.
- **`POST /api/customers/bulk`** — Create **Multi-Entry Group Pass** (works for **both Staff & Admin** — generates **1 single QR** for `N` entries; displays **`SILVER - N ENTRIES`** or **`VIP - N ENTRIES`** on the QR & share message without writing `"Bulk"`):
  - **Body**:
    ```json
    {
      "leadName": "Rahul",
      "category": "Silver Bulk",
      "totalEntries": 5
    }
    ```
    *(Accepts `"Silver Bulk"`, `"Normal Bulk"`, or `"Silver"` for Silver multi-entry, and `"VIP Bulk"` or `"VIP"` for VIP multi-entry.)*
- **`GET /api/customers/:id/share`** — Fetch `{ eventName: "WYSHNAVI EVENTS", customerName, customerId, tier, category, categoryLabel, passType, totalEntries, members, ticketId, qrCodeImage, shareText }`.
- **`GET /api/customers`** — Staff sees **only** passes they created (`?status=pending|scanned&tier=Silver|VIP&category=Silver%20Couple&passType=single|bulk&search=...&includeQrImage=false`).
- **`GET /api/customers/stats`** — Staff's pass & scan counts (`{ total, pendingEntry, entered, addedToday, totalScannedByMe, scannedByMeToday }`).
- **`GET /api/customers/:id`** — Single customer details + `qrCodeImage` to re-share QR (by `_id` or `CUST-0001`).
- **`GET /api/customers/:id/qr.png`** — Direct `image/png` QR file stream (`CUST-0001-qr.png`).
- **`POST /api/customers/scan`** — Scan QR code from camera (`{ "qrToken": "<scanned_qr_value>" }`; also accepts `{ "code": "..." }`):
  - **1st Scan (`200 OK`)**: `status: "ENTRY_GRANTED"`, `entryAllowed: true`, `isFirstScan: true`.
  - **2nd+ Scan (`409 Conflict`)**: `status: "ALREADY_SCANNED"`, `entryAllowed: false`, `isFirstScan: false`, plus previous `scannedAt`.
  - **Invalid QR (`404 Not Found`)**: `status: "INVALID_QR"`, `entryAllowed: false`.
- **`POST /api/customers/verify`** — Optional read-only QR check (`VALID_UNUSED` vs `ALREADY_SCANNED`) without consuming the scan.
- **`DELETE /api/customers/:id`** — **Admin ONLY** (`403 Forbidden` for Staff).
