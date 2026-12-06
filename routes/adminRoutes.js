const express = require("express");
const {
    loginAdmin,
    getAdminMe,
    getAdminStats,
    getAllAdmins,
    createAdmin,
    promoteStaffToAdmin,
    demoteAdminToStaff,
    deleteAdmin
} = require("../controllers/adminAuthController");
const {
    createStaff,
    getAllStaff,
    deleteStaff,
    getCustomersByStaff
} = require("../controllers/adminStaffController");
const {
    getAllCustomersAdmin,
    createCustomerAdmin,
    createBulkCustomerAdmin,
    deleteCustomerAdmin
} = require("../controllers/adminCustomerController");
const {
    getStaffActivityReport,
    exportCustomersExcel
} = require("../controllers/adminExportController");
const { protectAdmin, protectSuperAdmin } = require("../middleware/authMiddleware");

const router = express.Router();

// ============================================================================
// 1. Public Admin Auth
// ============================================================================
router.post("/login", loginAdmin);

// ============================================================================
// 2. Main Admin ONLY Routes (Create Admins, Promote Staff -> Admin, Demote, Delete)
// ============================================================================
router.get("/admins", protectSuperAdmin, getAllAdmins);
router.post("/admins", protectSuperAdmin, createAdmin);
router.post("/admins/promote", protectSuperAdmin, promoteStaffToAdmin);
router.post("/admins/promote/:staffId", protectSuperAdmin, promoteStaffToAdmin);
router.post("/staff/:staffId/promote", protectSuperAdmin, promoteStaffToAdmin);
router.post("/admins/:adminId/demote", protectSuperAdmin, demoteAdminToStaff);
router.delete("/admins/:adminId", protectSuperAdmin, deleteAdmin);

// Super Admin Reports & Complete Excel (.xlsx) Export
router.get("/reports/staff-activity", protectSuperAdmin, getStaffActivityReport);
router.get("/export/customers", protectSuperAdmin, exportCustomersExcel);
router.get("/export/customers.xlsx", protectSuperAdmin, exportCustomersExcel);
router.get("/customers/export", protectSuperAdmin, exportCustomersExcel);

// ============================================================================
// 3. All Admins Routes (Main Admin + Regular/Promoted Admins)
// ============================================================================
router.use(protectAdmin);

router.get("/me", getAdminMe);
router.get("/stats", getAdminStats);

// Staff Management
router.post("/staff", createStaff);
router.get("/staff", getAllStaff);
router.get("/staff/:staffId/customers", getCustomersByStaff);
router.delete("/staff/:staffId", deleteStaff);

// Customer Pass Management (Single & Bulk)
router.get("/customers", getAllCustomersAdmin);
router.post("/customers/bulk", createBulkCustomerAdmin);
router.post("/customers", createCustomerAdmin);
router.delete("/customers/:id", deleteCustomerAdmin);

module.exports = router;
