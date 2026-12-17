const ExcelJS = require("exceljs");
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

const formatDateIST = (dateValue) => {
    if (!dateValue) return "-";
    return new Date(dateValue).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true
    });
};

const resolveActorDetails = (staffDoc, adminDoc) => {
    if (staffDoc && staffDoc.email) {
        return {
            name: staffDoc.name || "-",
            email: staffDoc.email,
            role: "Staff"
        };
    }
    if (adminDoc && adminDoc.email) {
        return {
            name: adminDoc.name || "-",
            email: adminDoc.email,
            role: adminDoc.isSuperAdmin ? "Super Admin" : "Admin"
        };
    }
    return {
        name: "-",
        email: "-",
        role: "-"
    };
};

const buildExportFilter = (query = {}) => {
    const { status, passType, staffId, scannedByStaffId, fromDate, toDate } = query;
    const filter = { ...buildCategoryQueryFilter(query) };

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

    if (staffId && mongoose.Types.ObjectId.isValid(staffId)) {
        filter.createdBy = new mongoose.Types.ObjectId(staffId);
    }

    if (scannedByStaffId && mongoose.Types.ObjectId.isValid(scannedByStaffId)) {
        filter.scannedBy = new mongoose.Types.ObjectId(scannedByStaffId);
    }

    if (fromDate || toDate) {
        filter.createdAt = {};
        if (fromDate) {
            filter.createdAt.$gte = new Date(fromDate);
        }
        if (toDate) {
            const end = new Date(toDate);
            if (/^\d{4}-\d{2}-\d{2}$/.test(String(toDate).trim())) {
                end.setHours(23, 59, 59, 999);
            }
            filter.createdAt.$lte = end;
        }
    }

    return filter;
};

/**
 * Computes complete Staff & Admin ticket-giving and ticket-scanning activity breakdown
 */
const buildStaffAndAdminActivityRows = async () => {
    const [staffList, adminList, createdByStaffAgg, scannedByStaffAgg, createdByAdminAgg, scannedByAdminAgg] =
        await Promise.all([
            Staff.find().sort({ createdAt: 1 }),
            Admin.find().sort({ isSuperAdmin: -1, createdAt: 1 }),
            Customer.aggregate([
                { $match: { createdBy: { $ne: null } } },
                {
                    $group: {
                        _id: "$createdBy",
                        passesGiven: { $sum: 1 },
                        membersGiven: { $sum: { $ifNull: ["$totalEntries", 1] } },
                        enteredPassesFromGiven: {
                            $sum: { $cond: [{ $eq: ["$isScanned", true] }, 1, 0] }
                        },
                        pendingPassesFromGiven: {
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
                        passesScanned: { $sum: 1 },
                        membersScanned: { $sum: { $ifNull: ["$totalEntries", 1] } }
                    }
                }
            ]),
            Customer.aggregate([
                { $match: { createdBy: null, createdByAdmin: { $ne: null } } },
                {
                    $group: {
                        _id: "$createdByAdmin",
                        passesGiven: { $sum: 1 },
                        membersGiven: { $sum: { $ifNull: ["$totalEntries", 1] } },
                        enteredPassesFromGiven: {
                            $sum: { $cond: [{ $eq: ["$isScanned", true] }, 1, 0] }
                        },
                        pendingPassesFromGiven: {
                            $sum: { $cond: [{ $eq: ["$isScanned", false] }, 1, 0] }
                        }
                    }
                }
            ]),
            Customer.aggregate([
                { $match: { scannedBy: null, scannedByAdmin: { $ne: null } } },
                {
                    $group: {
                        _id: "$scannedByAdmin",
                        passesScanned: { $sum: 1 },
                        membersScanned: { $sum: { $ifNull: ["$totalEntries", 1] } }
                    }
                }
            ])
        ]);

    const cStaffMap = new Map(createdByStaffAgg.map((i) => [String(i._id), i]));
    const sStaffMap = new Map(scannedByStaffAgg.map((i) => [String(i._id), i]));
    const cAdminMap = new Map(createdByAdminAgg.map((i) => [String(i._id), i]));
    const sAdminMap = new Map(scannedByAdminAgg.map((i) => [String(i._id), i]));

    const rows = [];

    for (const staff of staffList) {
        const c = cStaffMap.get(String(staff._id)) || {
            passesGiven: 0,
            membersGiven: 0,
            enteredPassesFromGiven: 0,
            pendingPassesFromGiven: 0
        };
        const s = sStaffMap.get(String(staff._id)) || {
            passesScanned: 0,
            membersScanned: 0
        };

        rows.push({
            id: staff._id,
            name: staff.name,
            email: staff.email,
            role: "Staff",
            passesGiven: c.passesGiven,
            membersGiven: c.membersGiven,
            pendingPassesFromGiven: c.pendingPassesFromGiven,
            enteredPassesFromGiven: c.enteredPassesFromGiven,
            passesScanned: s.passesScanned,
            membersScanned: s.membersScanned
        });
    }

    for (const admin of adminList) {
        const c = cAdminMap.get(String(admin._id)) || {
            passesGiven: 0,
            membersGiven: 0,
            enteredPassesFromGiven: 0,
            pendingPassesFromGiven: 0
        };
        const s = sAdminMap.get(String(admin._id)) || {
            passesScanned: 0,
            membersScanned: 0
        };

        rows.push({
            id: admin._id,
            name: admin.name,
            email: admin.email,
            role: admin.isSuperAdmin ? "Super Admin" : "Admin",
            passesGiven: c.passesGiven,
            membersGiven: c.membersGiven,
            pendingPassesFromGiven: c.pendingPassesFromGiven,
            enteredPassesFromGiven: c.enteredPassesFromGiven,
            passesScanned: s.passesScanned,
            membersScanned: s.membersScanned
        });
    }

    return rows;
};

// GET /api/admin/reports/staff-activity (Super Admin Only — JSON summary of who gave & who scanned tickets)
const getStaffActivityReport = async (req, res) => {
    try {
        const [headcount, activity] = await Promise.all([
            aggregateHeadcountStats(Customer, {}),
            buildStaffAndAdminActivityRows()
        ]);

        return res.status(200).json({
            success: true,
            summary: {
                totalPasses: headcount.totalPasses,
                pendingPasses: headcount.pendingPasses,
                enteredPasses: headcount.enteredPasses,
                bulkPassesCount: headcount.bulkPassesCount,
                totalCustomersHeadcount: headcount.totalHeadcount,
                pendingHeadcount: headcount.pendingHeadcount,
                enteredHeadcount: headcount.enteredHeadcount
            },
            count: activity.length,
            activity
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to generate staff activity report",
            error: error.message
        });
    }
};

// GET /api/admin/export/customers (Super Admin Only — Downloads multi-sheet .xlsx Excel file)
const exportCustomersExcel = async (req, res) => {
    try {
        const filter = buildExportFilter(req.query);

        const [customers, headcount, activityRows] = await Promise.all([
            Customer.find(filter)
                .select("-qrCodeImage")
                .populate("createdBy", "name email")
                .populate("createdByAdmin", "name email isSuperAdmin")
                .populate("scannedBy", "name email")
                .populate("scannedByAdmin", "name email isSuperAdmin")
                .sort({ serialNumber: 1 }),
            aggregateHeadcountStats(Customer, filter),
            buildStaffAndAdminActivityRows()
        ]);

        const workbook = new ExcelJS.Workbook();
        workbook.creator = "MR Check System";
        workbook.created = new Date();

        const headerFill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FF1E293B" }
        };
        const headerFont = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };

        // ====================================================================
        // Sheet 1: Complete Customers List (Who gave ticket + Who scanned)
        // ====================================================================
        const customerSheet = workbook.addWorksheet("Customers List", {
            views: [{ state: "frozen", ySplit: 1 }]
        });

        customerSheet.columns = [
            { header: "S.No", key: "serialNumber", width: 8 },
            { header: "Customer ID", key: "customerId", width: 15 },
            { header: "Customer / Group Name", key: "name", width: 26 },
            { header: "Tier", key: "tier", width: 12 },
            { header: "Ticket Category", key: "category", width: 22 },
            { header: "No. of Entries", key: "totalEntries", width: 15 },
            { header: "Member Names", key: "members", width: 42 },
            { header: "Entry Status", key: "status", width: 15 },
            { header: "Ticket Given By (Name)", key: "givenByName", width: 22 },
            { header: "Ticket Given By (Email)", key: "givenByEmail", width: 28 },
            { header: "Ticket Given By (Role)", key: "givenByRole", width: 16 },
            { header: "Created Date & Time (IST)", key: "createdAt", width: 25 },
            { header: "Scanned By (Name)", key: "scannedByName", width: 22 },
            { header: "Scanned By (Email)", key: "scannedByEmail", width: 28 },
            { header: "Scanned By (Role)", key: "scannedByRole", width: 16 },
            { header: "Scanned Date & Time (IST)", key: "scannedAt", width: 25 }
        ];

        const custHeaderRow = customerSheet.getRow(1);
        custHeaderRow.font = headerFont;
        custHeaderRow.fill = headerFill;
        custHeaderRow.height = 24;
        custHeaderRow.alignment = { vertical: "middle", horizontal: "center" };

        for (const c of customers) {
            const totalEntries = c.totalEntries || 1;
            const isBulk = c.passType === "bulk" || totalEntries > 1;
            const memberArr = Array.isArray(c.members) ? c.members : [];
            const formattedMembers =
                memberArr.length > 0
                    ? memberArr.map((m, idx) => `${idx + 1}. ${m}`).join(", ")
                    : "-";

            const creator = resolveActorDetails(c.createdBy, c.createdByAdmin);
            const scanner = c.isScanned
                ? resolveActorDetails(c.scannedBy, c.scannedByAdmin)
                : { name: "-", email: "-", role: "-" };

            const row = customerSheet.addRow({
                serialNumber: c.serialNumber,
                customerId: c.customerId,
                name: c.name,
                tier: c.tier || inferTierFromCategory(c.category),
                category: formatCategoryDisplayLabel(c.category, totalEntries),
                totalEntries,
                members: formattedMembers,
                status: c.isScanned ? "Entered" : "Pending",
                givenByName: creator.name,
                givenByEmail: creator.email,
                givenByRole: creator.role,
                createdAt: formatDateIST(c.createdAt),
                scannedByName: scanner.name,
                scannedByEmail: scanner.email,
                scannedByRole: scanner.role,
                scannedAt: c.isScanned ? formatDateIST(c.scannedAt) : "Not Scanned Yet"
            });

            const statusCell = row.getCell("status");
            statusCell.font = {
                bold: true,
                color: { argb: c.isScanned ? "FF15803D" : "FFB45309" }
            };
        }

        // Totals footer row on Customers List
        if (customers.length > 0) {
            const totalRow = customerSheet.addRow({
                serialNumber: "",
                customerId: "TOTAL",
                name: `${headcount.totalPasses} Passes`,
                tier: "",
                category: "",
                totalEntries: headcount.totalHeadcount,
                members: `Entered: ${headcount.enteredHeadcount} | Pending: ${headcount.pendingHeadcount}`,
                status: ""
            });
            totalRow.font = { bold: true };
            totalRow.fill = {
                type: "pattern",
                pattern: "solid",
                fgColor: { argb: "FFF1F5F9" }
            };
        }

        customerSheet.autoFilter = {
            from: "A1",
            to: "P1"
        };

        // ====================================================================
        // Sheet 2: Staff & Admin Activity (Who Gave Tickets vs Who Scanned)
        // ====================================================================
        const staffSheet = workbook.addWorksheet("Staff Activity Summary", {
            views: [{ state: "frozen", ySplit: 1 }]
        });

        staffSheet.columns = [
            { header: "Name", key: "name", width: 24 },
            { header: "Email", key: "email", width: 30 },
            { header: "Role", key: "role", width: 16 },
            { header: "Passes Given", key: "passesGiven", width: 16 },
            { header: "Total Members Given", key: "membersGiven", width: 22 },
            { header: "Given — Pending Passes", key: "pendingPassesFromGiven", width: 22 },
            { header: "Given — Entered Passes", key: "enteredPassesFromGiven", width: 22 },
            { header: "Passes Scanned at Gate", key: "passesScanned", width: 24 },
            { header: "Total Members Scanned", key: "membersScanned", width: 24 }
        ];

        const staffHeaderRow = staffSheet.getRow(1);
        staffHeaderRow.font = headerFont;
        staffHeaderRow.fill = headerFill;
        staffHeaderRow.height = 24;
        staffHeaderRow.alignment = { vertical: "middle", horizontal: "center" };

        for (const item of activityRows) {
            staffSheet.addRow(item);
        }

        staffSheet.autoFilter = {
            from: "A1",
            to: "I1"
        };

        // ====================================================================
        // Sheet 3: Overview Summary
        // ====================================================================
        const overviewSheet = workbook.addWorksheet("Overview");
        overviewSheet.columns = [
            { header: "Metric", key: "metric", width: 34 },
            { header: "Value", key: "value", width: 28 }
        ];

        const ovHeaderRow = overviewSheet.getRow(1);
        ovHeaderRow.font = headerFont;
        ovHeaderRow.fill = headerFill;
        ovHeaderRow.height = 24;

        const overviewData = [
            { metric: "Export Generated At (IST)", value: formatDateIST(new Date()) },
            { metric: "Exported By (Super Admin)", value: req.admin.email },
            { metric: "Total Passes (QRs)", value: headcount.totalPasses },
            { metric: "Silver Stag Passes", value: headcount.silverStagPasses },
            { metric: "Silver Couple Passes", value: headcount.silverCouplePasses },
            { metric: "Silver Multi-Entry Passes", value: headcount.silverBulkPasses },
            { metric: "VIP Stag Passes", value: headcount.vipStagPasses },
            { metric: "VIP Couple Passes", value: headcount.vipCouplePasses },
            { metric: "VIP Multi-Entry Passes", value: headcount.vipBulkPasses },
            { metric: "Single Passes", value: headcount.totalPasses - headcount.bulkPassesCount },
            { metric: "Bulk Group Passes", value: headcount.bulkPassesCount },
            { metric: "Passes Entered (Scanned)", value: headcount.enteredPasses },
            { metric: "Passes Pending Entry", value: headcount.pendingPasses },
            { metric: "Total Customers / Headcount", value: headcount.totalHeadcount },
            { metric: "Customers Entered (Headcount)", value: headcount.enteredHeadcount },
            { metric: "Customers Pending (Headcount)", value: headcount.pendingHeadcount }
        ];

        for (const row of overviewData) {
            overviewSheet.addRow(row);
        }

        const dateStamp = new Date().toISOString().slice(0, 10);
        const filename = `mr-check-customers-${dateStamp}.xlsx`;

        res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");

        const buffer = await workbook.xlsx.writeBuffer();
        return res.status(200).send(Buffer.from(buffer));
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to export customers Excel sheet",
            error: error.message
        });
    }
};

module.exports = {
    getStaffActivityReport,
    exportCustomersExcel
};
