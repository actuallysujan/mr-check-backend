const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const Admin = require("../models/Admin");
const Staff = require("../models/Staff");
const Customer = require("../models/Customer");
const { aggregateHeadcountStats } = require("../utils/passHelper");

const signAdminToken = (admin) => {
    return jwt.sign(
        {
            id: admin._id,
            role: admin.isSuperAdmin ? "super_admin" : "admin",
            isSuperAdmin: Boolean(admin.isSuperAdmin)
        },
        process.env.JWT_SECRET || "mr_check_super_secret_jwt_key_change_in_prod",
        { expiresIn: process.env.JWT_EXPIRES_IN || "30d" }
    );
};

const formatAdminResponse = (admin) => ({
    id: admin._id,
    name: admin.name,
    email: admin.email,
    role: admin.isSuperAdmin ? "super_admin" : "admin",
    isSuperAdmin: Boolean(admin.isSuperAdmin),
    createdAt: admin.createdAt
});

// POST /api/admin/login (Public — both Main Admin & Regular Admins log in here)
const loginAdmin = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: "Please provide email and password"
            });
        }

        const normalizedEmail = String(email).trim().toLowerCase();
        const admin = await Admin.findOne({ email: normalizedEmail }).select("+password");

        if (!admin || !(await admin.comparePassword(String(password)))) {
            return res.status(401).json({
                success: false,
                message: "Invalid admin email or password"
            });
        }

        const token = signAdminToken(admin);

        return res.status(200).json({
            success: true,
            message: "Admin login successful",
            token,
            admin: formatAdminResponse(admin)
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Server error during admin login",
            error: error.message
        });
    }
};

// GET /api/admin/me (All Admins)
const getAdminMe = async (req, res) => {
    return res.status(200).json({
        success: true,
        admin: formatAdminResponse(req.admin)
    });
};

// GET /api/admin/stats (All Admins)
const getAdminStats = async (req, res) => {
    try {
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);

        const [totalAdmins, totalStaff, headcount, addedToday, scannedToday] =
            await Promise.all([
                Admin.countDocuments(),
                Staff.countDocuments(),
                aggregateHeadcountStats(Customer, {}),
                Customer.countDocuments({ createdAt: { $gte: startOfToday } }),
                Customer.countDocuments({ isScanned: true, scannedAt: { $gte: startOfToday } })
            ]);

        return res.status(200).json({
            success: true,
            stats: {
                totalAdmins,
                totalStaff,
                totalCustomers: headcount.totalPasses,
                pendingEntry: headcount.pendingPasses,
                entered: headcount.enteredPasses,
                bulkPassesCount: headcount.bulkPassesCount,
                silverPasses: headcount.silverPasses,
                vipPasses: headcount.vipPasses,
                silverStagPasses: headcount.silverStagPasses,
                silverCouplePasses: headcount.silverCouplePasses,
                silverBulkPasses: headcount.silverBulkPasses,
                vipStagPasses: headcount.vipStagPasses,
                vipCouplePasses: headcount.vipCouplePasses,
                vipBulkPasses: headcount.vipBulkPasses,
                totalHeadcount: headcount.totalHeadcount,
                pendingHeadcount: headcount.pendingHeadcount,
                enteredHeadcount: headcount.enteredHeadcount,
                addedToday,
                scannedToday
            }
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to fetch admin stats",
            error: error.message
        });
    }
};

// GET /api/admin/admins (Main Admin only — list all Admins)
const getAllAdmins = async (req, res) => {
    try {
        const admins = await Admin.find()
            .populate("createdBy", "name email")
            .sort({ isSuperAdmin: -1, createdAt: -1 });

        return res.status(200).json({
            success: true,
            count: admins.length,
            admins: admins.map((a) => ({
                ...formatAdminResponse(a),
                promotedFromStaff: Boolean(a.promotedFromStaffId),
                createdBy: a.createdBy
            }))
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to fetch admins list",
            error: error.message
        });
    }
};

// POST /api/admin/admins (Main Admin only — create a new Admin directly)
const createAdmin = async (req, res) => {
    try {
        const { name, email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: "Email and password are required"
            });
        }

        if (String(password).length < 6) {
            return res.status(400).json({
                success: false,
                message: "Password must be at least 6 characters"
            });
        }

        const normalizedEmail = String(email).trim().toLowerCase();

        const [existingAdmin, existingStaff] = await Promise.all([
            Admin.findOne({ email: normalizedEmail }),
            Staff.findOne({ email: normalizedEmail })
        ]);

        if (existingAdmin) {
            return res.status(409).json({
                success: false,
                message: "An admin with this email already exists"
            });
        }

        if (existingStaff) {
            return res.status(409).json({
                success: false,
                message:
                    "A staff account with this email already exists. Promote that staff member to Admin instead.",
                staffId: existingStaff._id
            });
        }

        const displayName =
            name && String(name).trim()
                ? String(name).trim()
                : normalizedEmail.split("@")[0];

        const newAdmin = await Admin.create({
            name: displayName,
            email: normalizedEmail,
            password: String(password),
            isSuperAdmin: false,
            createdBy: req.admin._id
        });

        return res.status(201).json({
            success: true,
            message: "Admin account created successfully",
            admin: formatAdminResponse(newAdmin)
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to create admin account",
            error: error.message
        });
    }
};

// POST /api/admin/staff/:staffId/promote  (also aliased at POST /api/admin/admins/promote)
// Main Admin only — promotes an existing Staff member to Admin (keeps their existing email & password unless a new password is supplied)
const promoteStaffToAdmin = async (req, res) => {
    try {
        const staffId = req.params.staffId || req.body.staffId;

        if (!staffId || !mongoose.Types.ObjectId.isValid(staffId)) {
            return res.status(400).json({
                success: false,
                message: "Valid staffId is required"
            });
        }

        const staff = await Staff.findById(staffId).select("+password");
        if (!staff) {
            return res.status(404).json({
                success: false,
                message: "Staff account not found"
            });
        }

        const existingAdmin = await Admin.findOne({ email: staff.email });
        if (existingAdmin) {
            return res.status(409).json({
                success: false,
                message: "An admin with this email already exists"
            });
        }

        const hasNewPassword =
            req.body && req.body.password && String(req.body.password).trim().length > 0;

        if (hasNewPassword && String(req.body.password).length < 6) {
            return res.status(400).json({
                success: false,
                message: "New password must be at least 6 characters"
            });
        }

        const newAdmin = new Admin({
            name:
                req.body && req.body.name && String(req.body.name).trim()
                    ? String(req.body.name).trim()
                    : staff.name || staff.email.split("@")[0],
            email: staff.email,
            password: hasNewPassword ? String(req.body.password) : staff.password,
            isSuperAdmin: false,
            createdBy: req.admin._id,
            promotedFromStaffId: staff._id
        });

        if (!hasNewPassword) {
            // Copy already-hashed bcrypt password without double-hashing
            newAdmin.$locals.skipPasswordHash = true;
        }

        await newAdmin.save();

        // Preserve historical customer links by pointing them to the newly promoted Admin
        await Promise.all([
            Customer.updateMany(
                { createdBy: staff._id },
                { $set: { createdByAdmin: newAdmin._id, createdBy: null } }
            ),
            Customer.updateMany(
                { scannedBy: staff._id },
                { $set: { scannedByAdmin: newAdmin._id, scannedBy: null } }
            )
        ]);

        await Staff.findByIdAndDelete(staff._id);

        return res.status(200).json({
            success: true,
            message: `Staff ${newAdmin.name} (${newAdmin.email}) promoted to Admin successfully`,
            admin: formatAdminResponse(newAdmin)
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to promote staff to admin",
            error: error.message
        });
    }
};

// POST /api/admin/admins/:adminId/demote (Main Admin only — demote a regular Admin back to Staff)
const demoteAdminToStaff = async (req, res) => {
    try {
        const { adminId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(adminId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid admin ID"
            });
        }

        const targetAdmin = await Admin.findById(adminId).select("+password");
        if (!targetAdmin) {
            return res.status(404).json({
                success: false,
                message: "Admin account not found"
            });
        }

        if (targetAdmin.isSuperAdmin) {
            return res.status(403).json({
                success: false,
                message: "Main Admin cannot be demoted"
            });
        }

        const existingStaff = await Staff.findOne({ email: targetAdmin.email });
        if (existingStaff) {
            return res.status(409).json({
                success: false,
                message: "A staff account with this email already exists"
            });
        }

        const restoredStaff = new Staff({
            name: targetAdmin.name,
            email: targetAdmin.email,
            password: targetAdmin.password,
            createdBy: req.admin._id
        });
        restoredStaff.$locals.skipPasswordHash = true;
        await restoredStaff.save();

        await Promise.all([
            Customer.updateMany(
                { createdByAdmin: targetAdmin._id, createdBy: null },
                { $set: { createdBy: restoredStaff._id } }
            ),
            Customer.updateMany(
                { scannedByAdmin: targetAdmin._id, scannedBy: null },
                { $set: { scannedBy: restoredStaff._id } }
            )
        ]);

        await Admin.findByIdAndDelete(targetAdmin._id);

        return res.status(200).json({
            success: true,
            message: `Admin ${restoredStaff.name} (${restoredStaff.email}) demoted to Staff successfully`,
            staff: {
                id: restoredStaff._id,
                name: restoredStaff.name,
                email: restoredStaff.email,
                createdAt: restoredStaff.createdAt
            }
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to demote admin to staff",
            error: error.message
        });
    }
};

// DELETE /api/admin/admins/:adminId (Main Admin only — delete a regular Admin)
const deleteAdmin = async (req, res) => {
    try {
        const { adminId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(adminId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid admin ID"
            });
        }

        if (String(req.admin._id) === String(adminId)) {
            return res.status(403).json({
                success: false,
                message: "You cannot delete your own account"
            });
        }

        const targetAdmin = await Admin.findById(adminId);
        if (!targetAdmin) {
            return res.status(404).json({
                success: false,
                message: "Admin account not found"
            });
        }

        if (targetAdmin.isSuperAdmin) {
            return res.status(403).json({
                success: false,
                message: "Main Admin account cannot be deleted"
            });
        }

        await Admin.findByIdAndDelete(targetAdmin._id);

        return res.status(200).json({
            success: true,
            message: `Admin ${targetAdmin.name} (${targetAdmin.email}) deleted successfully`
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to delete admin account",
            error: error.message
        });
    }
};

module.exports = {
    loginAdmin,
    getAdminMe,
    getAdminStats,
    getAllAdmins,
    createAdmin,
    promoteStaffToAdmin,
    demoteAdminToStaff,
    deleteAdmin
};
