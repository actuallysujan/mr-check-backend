const express = require("express");
const {
    getNextIds,
    getDashboardStats,
    createCustomer,
    createBulkCustomerPass,
    getCustomerSharePayload,
    getCustomers,
    getCustomerById,
    getCustomerQrPng,
    verifyCustomerQr,
    scanCustomerQr,
    deleteCustomer
} = require("../controllers/customerController");
const { protect, protectAdmin } = require("../middleware/authMiddleware");

const router = express.Router();

// Staff & Admin routes (create single/bulk pass, share QR + ticketId to customer, view passes, scan QR)
router.get("/next-ids", protect, getNextIds);
router.get("/stats", protect, getDashboardStats);
router.post("/verify", protect, verifyCustomerQr);
router.post("/scan", protect, scanCustomerQr);
router.post("/bulk", protect, createBulkCustomerPass);
router.post("/", protect, createCustomer);
router.get("/", protect, getCustomers);
router.get("/:id/share", protect, getCustomerSharePayload);
router.get("/:id/qr.png", protect, getCustomerQrPng);
router.get("/:id", protect, getCustomerById);

// Delete customer pass is strictly Admin ONLY (Staff receives 403 Forbidden)
router.delete("/:id", protectAdmin, deleteCustomer);

module.exports = router;
