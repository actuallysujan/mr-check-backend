const mongoose = require("mongoose");
const Counter = require("../models/Counter");
const Customer = require("../models/Customer");
const Staff = require("../models/Staff");
const {
    formatCustomerId,
    generateCustomerQr,
    renderBrandedQrPngBuffer,
    buildSharePayload
} = require("../utils/generateQr");
const {
    formatCategoryDisplayLabel,
    inferTierFromCategory,
    buildCategoryQueryFilter,
    validateBulkPassInput,
    validateSingleOrBulkInput,
    formatCustomerUiPayload,
    aggregateHeadcountStats
} = require("../utils/passHelper");

const buildCustomerLookupQuery = (id) => {
    if (mongoose.Types.ObjectId.isValid(id)) {
        return { _id: id };
    }
    const upper = String(id).trim().toUpperCase();
    return { customerId: upper };
};

const resolveAssignedStaffId = async (req) => {
    if (req.role === "staff" && req.staff) {
        return { staffId: req.staff._id };
    }
    if (req.role === "admin" && req.body && req.body.staffId) {
        if (!mongoose.Types.ObjectId.isValid(req.body.staffId)) {
            return { errorStatus: 400, errorMessage: "Invalid staffId" };
        }
        const staffExists = await Staff.findById(req.body.staffId);
        if (!staffExists) {
            return { errorStatus: 404, errorMessage: "Assigned staff member not found" };
        }
        return { staffId: staffExists._id };
    }
    return { staffId: null };
};

const attachCategoryLabel = (doc) => {
    const obj = typeof doc.toJSON === "function" ? doc.toJSON() : { ...doc };
    const totalEntries = obj.totalEntries || 1;
    const category = obj.category || "Silver Stag";
    obj.tier = obj.tier || inferTierFromCategory(category);
    obj.categoryLabel = formatCategoryDisplayLabel(category, totalEntries);
    return obj;
};

const formatStatsPayload = (headcount, extra = {}) => ({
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
    enteredHeadcount: headcount.enteredHeadcount,
    ...extra
});

// GET /api/customers/next-ids
const getNextIds = async (req, res) => {
    try {
        const counter = await Counter.findById("customer_seq");
        const nextSeq = (counter ? counter.seq : 0) + 1;
        const customerId = formatCustomerId(nextSeq);

        return res.status(200).json({
            success: true,
            nextSerialNumber: nextSeq,
            nextCustomerId: customerId
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to fetch next Customer ID",
            error: error.message
        });
    }
};

// GET /api/customers/stats
const getDashboardStats = async (req, res) => {
    try {
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);

        if (req.role === "staff") {
            const staffFilter = { createdBy: req.staff._id };
            const [headcount, addedToday, totalScannedByMe, scannedByMeToday] =
                await Promise.all([
                    aggregateHeadcountStats(Customer, staffFilter),
                    Customer.countDocuments({
                        ...staffFilter,
                        createdAt: { $gte: startOfToday }
                    }),
                    Customer.countDocuments({ scannedBy: req.staff._id }),
                    Customer.countDocuments({
                        scannedBy: req.staff._id,
                        scannedAt: { $gte: startOfToday }
                    })
                ]);

            return res.status(200).json({
                success: true,
                stats: formatStatsPayload(headcount, {
                    addedToday,
                    totalScannedByMe,
                    scannedByMeToday
                })
            });
        }

        const [headcount, scannedToday, addedToday] = await Promise.all([
            aggregateHeadcountStats(Customer, {}),
            Customer.countDocuments({ isScanned: true, scannedAt: { $gte: startOfToday } }),
            Customer.countDocuments({ createdAt: { $gte: startOfToday } })
        ]);

        return res.status(200).json({
            success: true,
            stats: formatStatsPayload(headcount, { addedToday, scannedToday })
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to fetch stats",
            error: error.message
        });
    }
};

// POST /api/customers
// Supports Silver Stag, Silver Couple, VIP Stag, VIP Couple, and Silver/VIP Bulk
const createCustomer = async (req, res) => {
    try {
        const parsed = validateSingleOrBulkInput(req.body);
        if (parsed.error) {
            return res.status(400).json({
                success: false,
                message: parsed.error
            });
        }

        const staffAssign = await resolveAssignedStaffId(req);
        if (staffAssign.errorMessage) {
            return res.status(staffAssign.errorStatus).json({
                success: false,
                message: staffAssign.errorMessage
            });
        }

        const seq = await Counter.getNextSequence("customer_seq");
        const customerId = formatCustomerId(seq);
        const { ticketId, qrToken, qrCodeImage } = await generateCustomerQr(
            Customer,
            parsed.category,
            parsed.totalEntries
        );

        const customer = await Customer.create({
            serialNumber: seq,
            name: parsed.name,
            customerId,
            tier: parsed.tier,
            category: parsed.category,
            passType: parsed.passType,
            totalEntries: parsed.totalEntries,
            members: parsed.members,
            ticketId,
            qrToken,
            qrCodeImage,
            createdBy: staffAssign.staffId,
            createdByAdmin: req.role === "admin" && req.admin ? req.admin._id : null
        });

        return res.status(201).json({
            success: true,
            message: `${parsed.categoryLabel} pass created and QR generated successfully`,
            customer: formatCustomerUiPayload(customer),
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

// POST /api/customers/bulk
// Body: { leadName, category: "Silver Bulk" | "Normal Bulk" | "Silver" | "VIP Bulk" | "VIP", totalEntries: 5 }
const createBulkCustomerPass = async (req, res) => {
    try {
        const parsed = validateBulkPassInput(req.body);
        if (parsed.error) {
            return res.status(400).json({
                success: false,
                message: parsed.error
            });
        }

        const staffAssign = await resolveAssignedStaffId(req);
        if (staffAssign.errorMessage) {
            return res.status(staffAssign.errorStatus).json({
                success: false,
                message: staffAssign.errorMessage
            });
        }

        const seq = await Counter.getNextSequence("customer_seq");
        const customerId = formatCustomerId(seq);
        const { ticketId, qrToken, qrCodeImage } = await generateCustomerQr(
            Customer,
            parsed.category,
            parsed.totalEntries
        );

        const customer = await Customer.create({
            serialNumber: seq,
            name: parsed.name,
            customerId,
            tier: parsed.tier,
            category: parsed.category,
            passType: "bulk",
            totalEntries: parsed.totalEntries,
            members: parsed.members,
            ticketId,
            qrToken,
            qrCodeImage,
            createdBy: staffAssign.staffId,
            createdByAdmin: req.role === "admin" && req.admin ? req.admin._id : null
        });

        return res.status(201).json({
            success: true,
            message: `${parsed.categoryLabel} QR pass created successfully`,
            customer: formatCustomerUiPayload(customer),
            share: buildSharePayload(customer, ticketId)
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to create bulk customer pass",
            error: error.message
        });
    }
};

// GET /api/customers/:id/share
const getCustomerSharePayload = async (req, res) => {
    try {
        const query = buildCustomerLookupQuery(req.params.id);
        if (req.role === "staff") {
            query.createdBy = req.staff._id;
        }

        const customer = await Customer.findOne(query).select("+ticketId");

        if (!customer) {
            return res.status(404).json({
                success: false,
                message: "Customer not found"
            });
        }

        return res.status(200).json({
            success: true,
            share: buildSharePayload(customer, customer.ticketId)
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to prepare share payload",
            error: error.message
        });
    }
};

// GET /api/customers
const getCustomers = async (req, res) => {
    try {
        const {
            status,
            passType,
            search,
            sort,
            includeQrImage,
            page,
            limit,
            staffId
        } = req.query;
        const filter = { ...buildCategoryQueryFilter(req.query) };
        const baseStatsFilter = {};

        if (req.role === "staff") {
            filter.createdBy = req.staff._id;
            baseStatsFilter.createdBy = req.staff._id;
        } else if (staffId && mongoose.Types.ObjectId.isValid(staffId)) {
            filter.createdBy = new mongoose.Types.ObjectId(staffId);
            baseStatsFilter.createdBy = new mongoose.Types.ObjectId(staffId);
        }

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

        let listQuery = Customer.find(filter)
            .select(projection)
            .populate("scannedBy", "name email")
            .populate("createdBy", "name email")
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

        const [customers, headcount] = await Promise.all([
            listQuery,
            aggregateHeadcountStats(Customer, baseStatsFilter)
        ]);

        return res.status(200).json({
            success: true,
            stats: formatStatsPayload(headcount),
            ...(pagination ? { pagination } : {}),
            count: customers.length,
            customers: customers.map(attachCategoryLabel)
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to fetch customers",
            error: error.message
        });
    }
};

// GET /api/customers/:id
const getCustomerById = async (req, res) => {
    try {
        const query = buildCustomerLookupQuery(req.params.id);
        if (req.role === "staff") {
            query.createdBy = req.staff._id;
        }

        const customer = await Customer.findOne(query)
            .populate("scannedBy", "name email")
            .populate("createdBy", "name email");

        if (!customer) {
            return res.status(404).json({
                success: false,
                message: "Customer not found"
            });
        }

        return res.status(200).json({
            success: true,
            customer: attachCategoryLabel(customer)
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to fetch customer",
            error: error.message
        });
    }
};

// GET /api/customers/:id/qr.png
const getCustomerQrPng = async (req, res) => {
    try {
        const query = buildCustomerLookupQuery(req.params.id);
        if (req.role === "staff") {
            query.createdBy = req.staff._id;
        }

        const customer = await Customer.findOne(query).select(
            "+qrToken customerId category totalEntries"
        );

        if (!customer) {
            return res.status(404).json({
                success: false,
                message: "Customer not found"
            });
        }

        const pngBuffer = renderBrandedQrPngBuffer(
            customer.qrToken,
            customer.category || "Silver Stag",
            customer.totalEntries || 1
        );

        const slug = (customer.category || "silver-stag")
            .toLowerCase()
            .replace(/\s+/g, "-");

        res.setHeader("Content-Type", "image/png");
        res.setHeader(
            "Content-Disposition",
            `inline; filename="${customer.customerId}-${slug}-qr.png"`
        );
        return res.status(200).send(pngBuffer);
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to generate QR PNG",
            error: error.message
        });
    }
};

const buildTicketScanMatchQuery = (rawInput) => {
    const cleaned = String(rawInput).trim();
    const compactUpper = cleaned.replace(/\s+/g, "").toUpperCase();
    const withPrefix = compactUpper.startsWith("TKT-")
        ? compactUpper
        : `TKT-${compactUpper}`;

    return {
        $or: [
            { ticketId: compactUpper },
            { ticketId: withPrefix },
            { qrToken: cleaned },
            { qrToken: compactUpper },
            { qrToken: withPrefix }
        ]
    };
};

const extractPassEntrySummary = (customer) => {
    const totalEntries = customer.totalEntries || 1;
    const passType = customer.passType || (totalEntries > 1 ? "bulk" : "single");
    const category = customer.category || "Silver Stag";
    const tier = customer.tier || inferTierFromCategory(category);
    const categoryLabel = formatCategoryDisplayLabel(category, totalEntries);
    const members = Array.isArray(customer.members) ? customer.members : [];
    return { tier, category, categoryLabel, passType, totalEntries, members };
};

// POST /api/customers/verify
const verifyCustomerQr = async (req, res) => {
    try {
        const rawInput = req.body.ticketId || req.body.qrToken || req.body.code;

        if (!rawInput || !String(rawInput).trim()) {
            return res.status(400).json({
                success: false,
                status: "MISSING_CODE",
                entryAllowed: false,
                message: "QR code or Ticket ID is required"
            });
        }

        const customer = await Customer.findOne(buildTicketScanMatchQuery(rawInput))
            .select("-qrCodeImage")
            .populate("scannedBy", "name email")
            .populate("createdBy", "name email");

        if (!customer) {
            return res.status(404).json({
                success: false,
                status: "INVALID_QR",
                entryAllowed: false,
                message: "Invalid QR code or Ticket ID. No matching pass found."
            });
        }

        const { tier, category, categoryLabel, passType, totalEntries, members } =
            extractPassEntrySummary(customer);

        if (customer.isScanned) {
            return res.status(200).json({
                success: true,
                status: "ALREADY_SCANNED",
                entryAllowed: false,
                isFirstScan: false,
                tier,
                category,
                categoryLabel,
                passType,
                totalEntries,
                members,
                message: `This ${categoryLabel} pass has already been used.`,
                scannedAt: customer.scannedAt,
                customer: attachCategoryLabel(customer)
            });
        }

        return res.status(200).json({
            success: true,
            status: "VALID_UNUSED",
            entryAllowed: true,
            isFirstScan: true,
            tier,
            category,
            categoryLabel,
            passType,
            totalEntries,
            members,
            message: `Valid unused ${categoryLabel} pass for ${customer.name}. Ready for entry.`,
            customer: attachCategoryLabel(customer)
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            status: "SERVER_ERROR",
            entryAllowed: false,
            message: "Error while checking QR pass",
            error: error.message
        });
    }
};

// POST /api/customers/scan
const scanCustomerQr = async (req, res) => {
    try {
        const rawInput = req.body.ticketId || req.body.qrToken || req.body.code;

        if (!rawInput || !String(rawInput).trim()) {
            return res.status(400).json({
                success: false,
                status: "MISSING_CODE",
                entryAllowed: false,
                message: "QR code or Ticket ID is required"
            });
        }

        const existing = await Customer.findOne(buildTicketScanMatchQuery(rawInput));

        if (!existing) {
            return res.status(404).json({
                success: false,
                status: "INVALID_QR",
                entryAllowed: false,
                isFirstScan: false,
                message: "Invalid QR code or Ticket ID. No matching pass found."
            });
        }

        const claimedCustomer = await Customer.findOneAndUpdate(
            { _id: existing._id, isScanned: false },
            {
                $set: {
                    isScanned: true,
                    scannedAt: new Date(),
                    scannedBy: req.role === "staff" && req.staff ? req.staff._id : null,
                    scannedByAdmin: req.role === "admin" && req.admin ? req.admin._id : null
                }
            },
            { returnDocument: "after" }
        )
            .select("-qrCodeImage")
            .populate("scannedBy", "name email")
            .populate("createdBy", "name email");

        if (claimedCustomer) {
            const { tier, category, categoryLabel, passType, totalEntries, members } =
                extractPassEntrySummary(claimedCustomer);

            return res.status(200).json({
                success: true,
                status: "ENTRY_GRANTED",
                entryAllowed: true,
                isFirstScan: true,
                tier,
                category,
                categoryLabel,
                passType,
                totalEntries,
                members,
                message: `First scan verified. Welcome ${claimedCustomer.name} (${categoryLabel}) — Entry Granted!`,
                customer: attachCategoryLabel(claimedCustomer)
            });
        }

        const alreadyScannedCustomer = await Customer.findById(existing._id)
            .select("-qrCodeImage")
            .populate("scannedBy", "name email")
            .populate("createdBy", "name email");

        const { tier, category, categoryLabel, passType, totalEntries, members } =
            extractPassEntrySummary(alreadyScannedCustomer);

        return res.status(409).json({
            success: false,
            status: "ALREADY_SCANNED",
            entryAllowed: false,
            isFirstScan: false,
            tier,
            category,
            categoryLabel,
            passType,
            totalEntries,
            members,
            message: `${categoryLabel} pass has already been scanned earlier. Entry Denied!`,
            scannedAt: alreadyScannedCustomer.scannedAt,
            customer: attachCategoryLabel(alreadyScannedCustomer)
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            status: "SERVER_ERROR",
            entryAllowed: false,
            message: "Error while verifying QR scan",
            error: error.message
        });
    }
};

// DELETE /api/customers/:id (Admin ONLY)
const deleteCustomer = async (req, res) => {
    try {
        const deleted = await Customer.findOneAndDelete(
            buildCustomerLookupQuery(req.params.id)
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
};
