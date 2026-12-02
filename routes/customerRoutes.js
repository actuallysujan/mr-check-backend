const express = require("express");
const {
    getNextIds,
    getDashboardStats,
    createCustomer,
    getCustomers,
    getCustomerById,
    getCustomerQrPng,
    verifyCustomerQr,
    scanCustomerQr,
    deleteCustomer
} = require("../controllers/customerController");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

// All customer & scanner routes require Staff JWT authentication
router.use(protect);

router.get("/next-ids", getNextIds);
router.get("/stats", getDashboardStats);
router.post("/verify", verifyCustomerQr);
router.post("/scan", scanCustomerQr);
router.post("/", createCustomer);
router.get("/", getCustomers);
router.get("/:id/qr.png", getCustomerQrPng);
router.get("/:id", getCustomerById);
router.delete("/:id", deleteCustomer);

module.exports = router;
