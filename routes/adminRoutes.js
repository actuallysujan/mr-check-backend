const express = require("express");
const {
    loginAdmin,
    getAdminMe,
    getAdminStats,
    createStaff,
    getAllStaff,
    deleteStaff,
    getCustomersByStaff,
    getAllCustomersAdmin,
    createCustomerAdmin,
    deleteCustomerAdmin
} = require("../controllers/adminController");
const { protectAdmin } = require("../middleware/authMiddleware");

const router = express.Router();

// Public Admin Login
router.post("/login", loginAdmin);

// Protected Admin Routes
router.use(protectAdmin);

router.get("/me", getAdminMe);
router.get("/stats", getAdminStats);

// Admin Staff Management (Staff cannot self-register)
router.post("/staff", createStaff);
router.get("/staff", getAllStaff);
router.get("/staff/:staffId/customers", getCustomersByStaff);
router.delete("/staff/:staffId", deleteStaff);

// Admin Customer Management (View all, filter by staff/scanned/pending, create, delete)
router.get("/customers", getAllCustomersAdmin);
router.post("/customers", createCustomerAdmin);
router.delete("/customers/:id", deleteCustomerAdmin);

module.exports = router;
