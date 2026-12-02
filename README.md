# MR Check Backend

Customer QR Ticket Generation & One-Time Entry Verification API built with **Node.js, Express 5, and MongoDB (Mongoose)**.

---

## Deployment Checklist (Render / Railway / Koyeb / VPS)

1. **Build Command**: `npm install`
2. **Start Command**: `npm start`
3. **Node Version**: `>= 20.19.0` (configured in `package.json` `engines`)
4. **Environment Variables**:
   - `MONGO_URI` — Your MongoDB Atlas `mongodb+srv://...` connection string
   - `JWT_SECRET` — Strong secret string for signing Staff JWT tokens
   - `JWT_EXPIRES_IN` — Optional (default: `30d`)
   - `PORT` — Optional (cloud platforms inject this automatically; default: `5000`)
5. **MongoDB Atlas Network Access**: Ensure `0.0.0.0/0` (Allow Access from Anywhere) is added in **MongoDB Atlas → Network Access** so your cloud server IP can connect.

---

## Complete API Reference

**Base URL**: `https://<your-deployed-domain>` (or `http://localhost:5000` locally)

All `/api/customers/*` routes and `/api/staff/me` require the header:
```http
Authorization: Bearer <token>
```

---

### 1. Health Check

#### `GET /` & `GET /api/health`
Checks if the server is online.
- **Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "status": "ok",
    "timestamp": "2026-12-02T05:25:00.000Z"
  }
  ```

---

### 2. Staff Auth APIs (Direct Register & Login — No Admin Layer)

*(Mounted at `/api/staff` and aliased at `/api/auth`)*

#### `POST /api/staff/register`
Directly registers a staff account and returns a JWT token immediately.
- **Body**:
  ```json
  {
    "name": "Sujan",
    "email": "staff@example.com",
    "password": "password123"
  }
  ```
- **Response (`201 Created`)**:
  ```json
  {
    "success": true,
    "message": "Staff registered successfully",
    "token": "<jwt_token>",
    "staff": {
      "id": "6b0f...",
      "name": "Sujan",
      "email": "staff@example.com"
    }
  }
  ```

#### `POST /api/staff/login`
Logs in an existing staff member with email & password.
- **Body**:
  ```json
  {
    "email": "staff@example.com",
    "password": "password123"
  }
  ```
- **Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "message": "Login successful",
    "token": "<jwt_token>",
    "staff": {
      "id": "6b0f...",
      "name": "Sujan",
      "email": "staff@example.com"
    }
  }
  ```

#### `GET /api/staff/me` *(Protected)*
Returns the currently logged-in staff profile.

---

### 3. Opening Screen — Add Customer & Share QR

#### `GET /api/customers/next-ids` *(Protected)*
Peeks at the upcoming auto-generated sequential IDs to display in read-only form fields before submitting.
- **Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "nextSerialNumber": 1,
    "nextCustomerId": "CUST-0001",
    "nextTicketId": "TKT-0001"
  }
  ```

#### `POST /api/customers` *(Protected)*
Takes **only `name`**, auto-generates sequential `customerId` & `ticketId`, and returns both `qrToken` and Base64 `qrCodeImage` (`data:image/png;base64,...`) ready to share with the customer. Has **no expiry**, so the customer can return 2–3+ weeks later.
- **Body**:
  ```json
  {
    "name": "Rahul Sharma"
  }
  ```
- **Response (`201 Created`)**:
  ```json
  {
    "success": true,
    "message": "Customer added and QR generated successfully",
    "customer": {
      "id": "6b0f...",
      "serialNumber": 1,
      "name": "Rahul Sharma",
      "customerId": "CUST-0001",
      "ticketId": "TKT-0001",
      "qrToken": "MRC-TKT-0001-D80E6ED6B2A51BD9",
      "qrCodeImage": "data:image/png;base64,iVBORw0KGgoAAA...",
      "isScanned": false,
      "scannedAt": null,
      "createdAt": "2026-12-02T05:25:00.000Z"
    }
  }
  ```

---

### 4. Scanner Screen — Scan QR & Grant One-Time Entry

#### `POST /api/customers/scan` *(Protected — Primary Scanner Endpoint)*
Scans the customer's QR code (`qrToken`, or manual `ticketId` fallback).
- **Body**:
  ```json
  {
    "qrToken": "MRC-TKT-0001-D80E6ED6B2A51BD9"
  }
  ```
- **1st Scan (`200 OK` — Entry Granted)**:
  ```json
  {
    "success": true,
    "status": "ENTRY_GRANTED",
    "entryAllowed": true,
    "isFirstScan": true,
    "message": "First scan verified. Welcome Rahul Sharma — Entry Granted!",
    "customer": {
      "_id": "6b0f...",
      "serialNumber": 1,
      "name": "Rahul Sharma",
      "customerId": "CUST-0001",
      "ticketId": "TKT-0001",
      "isScanned": true,
      "scannedAt": "2026-12-20T14:10:00.000Z",
      "scannedBy": {
        "_id": "6b0f...",
        "name": "Sujan",
        "email": "staff@example.com"
      }
    }
  }
  ```
- **2nd+ Scan (`409 Conflict` — Already Used / Entry Denied)**:
  ```json
  {
    "success": false,
    "status": "ALREADY_SCANNED",
    "entryAllowed": false,
    "isFirstScan": false,
    "message": "QR code has already been scanned earlier. Entry Denied!",
    "scannedAt": "2026-12-20T14:10:00.000Z",
    "customer": { ... }
  }
  ```
- **Invalid / Unknown QR (`404 Not Found`)**:
  ```json
  {
    "success": false,
    "status": "INVALID_QR",
    "entryAllowed": false,
    "isFirstScan": false,
    "message": "Invalid QR code. No matching ticket found."
  }
  ```

#### `POST /api/customers/verify` *(Protected — Optional Read-Only Preview)*
Checks if a `qrToken` is valid (`VALID_UNUSED` vs `ALREADY_SCANNED` vs `INVALID_QR`) **without** marking it scanned yet.

---

### 5. Customer List, Stats, Re-Share QR & Delete

- **`GET /api/customers/stats`** *(Protected)* — Returns `{ total, pendingEntry, entered, addedToday, scannedToday }`.
- **`GET /api/customers`** *(Protected)* — Lists all customers.
  - Optional query params:
    - `?status=pending` or `?status=scanned`
    - `?search=Rahul` (searches `name`, `customerId`, `ticketId`)
    - `?sort=desc` (default, newest first) or `?sort=asc`
    - `?includeQrImage=false` (omits Base64 image from list payload for faster loading)
    - `?page=1&limit=50` (optional pagination)
- **`GET /api/customers/:id`** *(Protected)* — Fetch single customer (by Mongo `_id`, `CUST-0001`, or `TKT-0001`) including `qrCodeImage` to view or re-share QR.
- **`GET /api/customers/:id/qr.png`** *(Protected)* — Returns raw `image/png` QR file directly.
- **`DELETE /api/customers/:id`** *(Protected)* — Deletes a customer entry (accepts `_id`, `CUST-0001`, or `TKT-0001`).
