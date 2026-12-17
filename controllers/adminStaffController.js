const mongoose = require("mongoose");
const Admin = require("../models/Admin");
const Staff = require("../models/Staff");
const Customer = require("../models/Customer");
const {
    formatCategoryDisplayLabel,
    inferTierFromCategory,
    buildCategoryQueryFilter,
    aggregateHeadcountStats
} = require("../utils/passHelper");

// POST /api/admin/staff (All Admins — create staff account)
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

        const [existingStaff, existingAdmin] = await Promise.all([
            Staff.findOne({ email: normalizedEmail }),
            Admin.findOne({ email: normalizedEmail })
        ]);

        if (existingStaff) {
            return res.status(409).json({
                success: false,
                message: "Staff with this email already exists"
            });
        }

        if (existingAdmin) {
            return res.status(409).json({
                success: false,
                message: "This email already belongs to an Admin account"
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

// GET /api/admin/staff (All Admins — list all staff with scanned/pending counts)
const getAllStaff = async (req, res) => {
    try {
        const [staffList, createdAgg, scannedAgg] = await Promise.all([
            Staff.find().populate("createdBy", "name email").sort({ createdAt: -1 }),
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
                        },
                        totalHeadcount: { $sum: { $ifNull: ["$totalEntries", 1] } },
                        enteredHeadcount: {
                            $sum: {
                                $cond: [
                                    { $eq: ["$isScanned", true] },
                                    { $ifNull: ["$totalEntries", 1] },
                                    0
                                ]
                            }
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
                pendingCustomers: 0,
                totalHeadcount: 0,
                enteredHeadcount: 0
            };
            const sStats = scannedMap.get(String(staff._id)) || { scansPerformed: 0 };

            return {
                id: staff._id,
                name: staff.name,
                email: staff.email,
                createdBy: staff.createdBy,
                createdAt: staff.createdAt,
                stats: {
                    totalCustomers: cStats.totalCustomers,
                    pendingEntry: cStats.pendingCustomers,
                    entered: cStats.scannedCustomers,
                    totalHeadcount: cStats.totalHeadcount,
                    pendingHeadcount: cStats.totalHeadcount - cStats.enteredHeadcount,
                    enteredHeadcount: cStats.enteredHeadcount,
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

// DELETE /api/admin/staff/:staffId (All Admins — delete staff account)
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

// GET /api/admin/staff/:staffId/customers (All Admins — view all customers under a specific staff: scanned / pending)
const getCustomersByStaff = async (req, res) => {
    try {
        const { staffId } = req.params;
        const { status, passType, search, sort, includeQrImage } = req.query;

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

        const filter = {
            createdBy: staff._id,
            ...buildCategoryQueryFilter(req.query)
        };

        if (status === "pending") {
            filter.isScanned = false;
        } else if (status === "scanned") {
            filter.isScanned = true;
        }

        if (passType === "bulk") {
            filter.$and = [
                ...(filter.$and || []),
                { $or: [{ passType: "bulk" }, { totalEntries: { $gt: 1 } }] }
            ];
        } else if (passType === "single") {
            filter.$and = [
                ...(filter.$and || []),
                { passType: { $ne: "bulk" }, totalEntries: { $lte: 1 } }
            ];
        }

        if (search && String(search).trim()) {
            const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const regex = new RegExp(escaped, "i");
            filter.$and = [
                ...(filter.$and || []),
                { $or: [{ name: regex }, { customerId: regex }, { members: regex }] }
            ];
        }

        const projection = includeQrImage === "false" ? "-qrCodeImage" : "";
        const sortOrder = sort === "asc" ? 1 : -1;

        const [customers, headcount] = await Promise.all([
            Customer.find(filter)
                .select(projection)
                .populate("createdBy", "name email")
                .populate("scannedBy", "name email")
                .sort({ serialNumber: sortOrder }),
            aggregateHeadcountStats(Customer, { createdBy: staff._id })
        ]);

        return res.status(200).json({
            success: true,
            staff: {
                id: staff._id,
                name: staff.name,
                email: staff.email
            },
            stats: {
                total: headcount.totalPasses,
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
                enteredHeadcount: headcount.enteredHeadcount
            },
            count: customers.length,
            customers: customers.map((doc) => {
                const obj = typeof doc.toJSON === "function" ? doc.toJSON() : { ...doc };
                const totalEntries = obj.totalEntries || 1;
                const category = obj.category || "Silver Stag";
                obj.tier = obj.tier || inferTierFromCategory(category);
                obj.categoryLabel = formatCategoryDisplayLabel(category, totalEntries);
                return obj;
            })
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to fetch customers for this staff",
            error: error.message
        });
    }
};

module.exports = {
    createStaff,
    getAllStaff,
    deleteStaff,
    getCustomersByStaff
};
