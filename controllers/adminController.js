const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const Admin = require("../models/Admin");
const Staff = require("../models/Staff");
const Counter = require("../models/Counter");
const Customer = require("../models/Customer");
const {
    formatCustomerId,
    generateCustomerQr,
    buildSharePayload
} = require("../utils/generateQr");

const signAdminToken = (id) => {
    return jwt.sign(
        { id, role: "admin" },
        process.env.JWT_SECRET || "mr_check_super_secret_jwt_key_change_in_prod",
        { expiresIn: process.env.JWT_EXPIRES_IN || "30d" }
    );
};

const buildCustomerLookupById = (id) => {
    if (mongoose.Types.ObjectId.isValid(id)) {
        return { _id: id };
    }
    return { customerId: String(id).trim().toUpperCase() };
};

// POST /api/admin/login (Public)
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

        const token = signAdminToken(admin._id);

        return res.status(200).json({
            success: true,
            message: "Admin login successful",
            token,
            admin: {
                id: admin._id,
                name: admin.name,
                email: admin.email,
                role: "admin"
            }
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Server error during admin login",
            error: error.message
        });
    }
};

// GET /api/admin/me (Admin only)
const getAdminMe = async (req, res) => {
    return res.status(200).json({
        success: true,
        admin: {
            id: req.admin._id,
            name: req.admin.name,
            email: req.admin.email,
            role: "admin"
        }
    });
};

// GET /api/admin/stats (Admin only)
const getAdminStats = async (req, res) => {
    try {
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);

        const [totalStaff, totalCustomers, entered, addedToday, scannedToday] =
            await Promise.all([
                Staff.countDocuments(),
                Customer.countDocuments(),
                Customer.countDocuments({ isScanned: true }),
                Customer.countDocuments({ createdAt: { $gte: startOfToday } }),
                Customer.countDocuments({ isScanned: true, scannedAt: { $gte: startOfToday } })
            ]);

        return res.status(200).json({
            success: true,
            stats: {
                totalStaff,
                totalCustomers,
                pendingEntry: totalCustomers - entered,
                entered,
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

// POST /api/admin/staff (Admin only — create staff account)
const createStaff = async (req, res) => {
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
        const existingStaff = await Staff.findOne({ email: normalizedEmail });

        if (existingStaff) {
            return res.status(409).json({
                success: false,
                message: "Staff with this email already exists"
            });
        }

        const displayName =
            name && String(name).trim()
                ? String(name).trim()
                : normalizedEmail.split("@")[0];

        const staff = await Staff.create({
            name: displayName,
            email: normalizedEmail,
            password: String(password),
            createdBy: req.admin._id
        });

        return res.status(201).json({
            success: true,
            message: "Staff account created successfully",
            staff: {
                id: staff._id,
                name: staff.name,
                email: staff.email,
                createdAt: staff.createdAt
            }
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to create staff account",
            error: error.message
        });
    }
};

// GET /api/admin/staff (Admin only — list all staff with scanned/pending counts)
const getAllStaff = async (req, res) => {
    try {
        const [staffList, createdAgg, scannedAgg] = await Promise.all([
            Staff.find().sort({ createdAt: -1 }),
            Customer.aggregate([
                { $match: { createdBy: { $ne: null } } },
                {
                    $group: {
                        _id: "$createdBy",
                        totalCustomers: { $sum: 1 },
                        scannedCustomers: {
                            $sum: { $cond: [{ $eq: ["$isScanned", true] }, 1, 0] }
                        },
                        pendingCustomers: {
                            $sum: { $cond: [{ $eq: ["$isScanned", false] }, 1, 0] }
                        }
                    }
                }
            ]),
            Customer.aggregate([
                { $match: { scannedBy: { $ne: null } } },
                {
                    $group: {
                        _id: "$scannedBy",
                        scansPerformed: { $sum: 1 }
                    }
                }
            ])
        ]);

        const createdMap = new Map(createdAgg.map((item) => [String(item._id), item]));
        const scannedMap = new Map(scannedAgg.map((item) => [String(item._id), item]));

        const enrichedStaff = staffList.map((staff) => {
            const cStats = createdMap.get(String(staff._id)) || {
                totalCustomers: 0,
                scannedCustomers: 0,
                pendingCustomers: 0
            };
            const sStats = scannedMap.get(String(staff._id)) || { scansPerformed: 0 };

            return {
                id: staff._id,
                name: staff.name,
                email: staff.email,
                createdAt: staff.createdAt,
                stats: {
                    totalCustomers: cStats.totalCustomers,
                    pendingEntry: cStats.pendingCustomers,
                    entered: cStats.scannedCustomers,
                    scansPerformed: sStats.scansPerformed
                }
            };
        });

        return res.status(200).json({
            success: true,
            count: enrichedStaff.length,
            staff: enrichedStaff
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to fetch staff list",
            error: error.message
        });
    }
};

// DELETE /api/admin/staff/:staffId (Admin only — delete staff account)
const deleteStaff = async (req, res) => {
    try {
        const { staffId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(staffId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid staff ID"
            });
        }

        const deletedStaff = await Staff.findByIdAndDelete(staffId);
        if (!deletedStaff) {
            return res.status(404).json({
                success: false,
                message: "Staff account not found"
            });
        }

        if (req.query.deleteCustomers === "true") {
            await Customer.deleteMany({ createdBy: deletedStaff._id });
        }

        return res.status(200).json({
            success: true,
            message: `Staff ${deletedStaff.name} (${deletedStaff.email}) deleted successfully`
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to delete staff account",
            error: error.message
        });
    }
};

// GET /api/admin/staff/:staffId/customers (Admin only — view all customers under a specific staff: scanned / pending)
const getCustomersByStaff = async (req, res) => {
    try {
        const { staffId } = req.params;
        const { status, search, sort, includeQrImage } = req.query;

        if (!mongoose.Types.ObjectId.isValid(staffId)) {
            return res.status(400).json({
                success: false,
                message: "Invalid staff ID"
            });
        }

        const staff = await Staff.findById(staffId);
        if (!staff) {
            return res.status(404).json({
                success: false,
                message: "Staff member not found"
            });
        }

        const filter = { createdBy: staff._id };

        if (status === "pending") {
            filter.isScanned = false;
        } else if (status === "scanned") {
            filter.isScanned = true;
        }

        if (search && String(search).trim()) {
            const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const regex = new RegExp(escaped, "i");
            filter.$or = [{ name: regex }, { customerId: regex }];
        }

        const projection = includeQrImage === "false" ? "-qrCodeImage" : "";
        const sortOrder = sort === "asc" ? 1 : -1;

        const [customers, total, entered] = await Promise.all([
            Customer.find(filter)
                .select(projection)
                .populate("createdBy", "name email")
                .populate("scannedBy", "name email")
                .sort({ serialNumber: sortOrder }),
            Customer.countDocuments({ createdBy: staff._id }),
            Customer.countDocuments({ createdBy: staff._id, isScanned: true })
        ]);

        return res.status(200).json({
            success: true,
            staff: {
                id: staff._id,
                name: staff.name,
                email: staff.email
            },
            stats: {
                total,
                pendingEntry: total - entered,
                entered
            },
            count: customers.length,
            customers
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to fetch customers for this staff",
            error: error.message
        });
    }
};

// GET /api/admin/customers (Admin only — view all customers across all staff, filterable by ?staffId=...&status=pending|scanned)
const getAllCustomersAdmin = async (req, res) => {
    try {
        const { staffId, status, search, sort, includeQrImage, page, limit } = req.query;
        const filter = {};

        if (staffId) {
            if (!mongoose.Types.ObjectId.isValid(staffId)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid staffId filter"
                });
            }
            filter.createdBy = staffId;
        }

        if (status === "pending") {
            filter.isScanned = false;
        } else if (status === "scanned") {
            filter.isScanned = true;
        }

        if (search && String(search).trim()) {
            const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const regex = new RegExp(escaped, "i");
            filter.$or = [{ name: regex }, { customerId: regex }];
        }

        const projection = includeQrImage === "false" ? "-qrCodeImage" : "";
        const sortOrder = sort === "asc" ? 1 : -1;

        let listQuery = Customer.find(filter)
            .select(projection)
            .populate("createdBy", "name email")
            .populate("scannedBy", "name email")
            .sort({ serialNumber: sortOrder });

        let pagination = null;
        if (limit) {
            const pageNum = Math.max(1, parseInt(page, 10) || 1);
            const limitNum = Math.max(1, Math.min(200, parseInt(limit, 10) || 50));
            const filteredCount = await Customer.countDocuments(filter);
            listQuery = listQuery.skip((pageNum - 1) * limitNum).limit(limitNum);
            pagination = {
                page: pageNum,
                limit: limitNum,
                totalFiltered: filteredCount,
                totalPages: Math.ceil(filteredCount / limitNum)
            };
        }

        const baseStatsFilter = staffId ? { createdBy: staffId } : {};
        const [customers, total, entered] = await Promise.all([
            listQuery,
            Customer.countDocuments(baseStatsFilter),
            Customer.countDocuments({ ...baseStatsFilter, isScanned: true })
        ]);

        return res.status(200).json({
            success: true,
            stats: {
                total,
                pendingEntry: total - entered,
                entered
            },
            ...(pagination ? { pagination } : {}),
            count: customers.length,
            customers
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to fetch customers",
            error: error.message
        });
    }
};

// POST /api/admin/customers (Admin only — create customer pass, optionally under a staffId; ticketId hidden)
const createCustomerAdmin = async (req, res) => {
    try {
        const { name, staffId } = req.body;

        if (!name || !String(name).trim()) {
            return res.status(400).json({
                success: false,
                message: "Customer name is required"
            });
        }

        let assignedStaffId = null;
        if (staffId) {
            if (!mongoose.Types.ObjectId.isValid(staffId)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid staffId"
                });
            }
            const staffExists = await Staff.findById(staffId);
            if (!staffExists) {
                return res.status(404).json({
                    success: false,
                    message: "Assigned staff member not found"
                });
            }
            assignedStaffId = staffExists._id;
        }

        const seq = await Counter.getNextSequence("customer_seq");
        const customerId = formatCustomerId(seq);
        const { ticketId, qrToken, qrCodeImage } = await generateCustomerQr(Customer);

        const customer = await Customer.create({
            serialNumber: seq,
            name: String(name).trim(),
            customerId,
            ticketId,
            qrToken,
            qrCodeImage,
            createdBy: assignedStaffId,
            createdByAdmin: req.admin._id
        });

        return res.status(201).json({
            success: true,
            message: "Customer pass created successfully",
            customer: {
                id: customer._id,
                serialNumber: customer.serialNumber,
                name: customer.name,
                customerId: customer.customerId,
                qrCodeImage: customer.qrCodeImage,
                isScanned: customer.isScanned,
                scannedAt: customer.scannedAt,
                createdBy: customer.createdBy,
                createdAt: customer.createdAt
            },
            share: buildSharePayload(customer, ticketId)
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to create customer pass",
            error: error.message
        });
    }
};

// DELETE /api/admin/customers/:id (Admin only — delete customer pass by _id or CUST-0001)
const deleteCustomerAdmin = async (req, res) => {
    try {
        const deleted = await Customer.findOneAndDelete(
            buildCustomerLookupById(req.params.id)
        );

        if (!deleted) {
            return res.status(404).json({
                success: false,
                message: "Customer not found"
            });
        }

        return res.status(200).json({
            success: true,
            message: `Customer ${deleted.name} (${deleted.customerId}) deleted successfully`
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to delete customer",
            error: error.message
        });
    }
};

module.exports = {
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
};
