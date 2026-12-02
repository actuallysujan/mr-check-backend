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
3. **Role Permissions**:
   - **Admin**: Create/view/delete Staff, view all customers under any Staff (`?status=scanned|pending`), create/delete customer passes, view global stats.
   - **Staff**: Create customer pass, share QR (`qrCodeImage` / `qr.png`), view their own created customer list (cannot see other staff's lists, **cannot delete**), and scan QR passes (`1st scan` → Entry Granted, `2nd+ scan` → Already Scanned / Entry Denied).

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

#### `POST /api/admin/login` *(Public)*
- **Body**: `{ "email": "admin@mrcheck.com", "password": "admin123" }`
- **Response**: `{ "success": true, "token": "<admin_jwt>", "admin": { "id", "name", "email", "role": "admin" } }`

*(All endpoints below require `Authorization: Bearer <admin_jwt>`)*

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
- **`POST /api/admin/customers`** — Admin create customer pass (`{ "name": "Customer Name", "staffId": "<optional_staff_id>" }`) — `ticketId` hidden.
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
- **`POST /api/customers`** — Create customer pass (`{ "name": "Customer Name" }`).
  - `customer` object (for UI): `{ id, serialNumber, name, customerId, qrCodeImage, isScanned, scannedAt, createdAt }` (no `ticketId` on UI).
  - `share` object (to send to customer with QR): `{ customerName, customerId, ticketId: "TKT-9K4X7M2P8R", qrCodeImage, shareText }`.
- **`GET /api/customers/:id/share`** — Fetch `{ customerName, customerId, ticketId, qrCodeImage, shareText }` whenever Staff taps Share to send/re-send the QR + Ticket ID to the customer.
- **`GET /api/customers`** — Staff sees **only** passes they created (`?status=pending|scanned&search=...&includeQrImage=false`; `ticketId` excluded from UI list).
- **`GET /api/customers/stats`** — Staff's pass & scan counts (`{ total, pendingEntry, entered, addedToday, totalScannedByMe, scannedByMeToday }`).
- **`GET /api/customers/:id`** — Single customer details + `qrCodeImage` to re-share QR (by `_id` or `CUST-0001`).
- **`GET /api/customers/:id/qr.png`** — Direct `image/png` QR file stream (`CUST-0001-qr.png`).
- **`POST /api/customers/scan`** — Scan QR code from camera (`{ "qrToken": "<scanned_qr_value>" }`; also accepts `{ "code": "..." }`):
  - **1st Scan (`200 OK`)**: `status: "ENTRY_GRANTED"`, `entryAllowed: true`, `isFirstScan: true`.
  - **2nd+ Scan (`409 Conflict`)**: `status: "ALREADY_SCANNED"`, `entryAllowed: false`, `isFirstScan: false`, plus previous `scannedAt`.
  - **Invalid QR (`404 Not Found`)**: `status: "INVALID_QR"`, `entryAllowed: false`.
- **`POST /api/customers/verify`** — Optional read-only QR check (`VALID_UNUSED` vs `ALREADY_SCANNED`) without consuming the scan.
- **`DELETE /api/customers/:id`** — **Admin ONLY** (`403 Forbidden` for Staff).
