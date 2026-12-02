const mongoose = require("mongoose");
const QRCode = require("qrcode");
const Counter = require("../models/Counter");
const Customer = require("../models/Customer");
const { formatCustomerId, generateCustomerQr } = require("../utils/generateQr");

// Lookup by Mongo _id or sequential customerId (CUST-0001) — never exposes ticketId
const buildCustomerLookupQuery = (id) => {
    if (mongoose.Types.ObjectId.isValid(id)) {
        return { _id: id };
    }
    const upper = String(id).trim().toUpperCase();
    return { customerId: upper };
};

// GET /api/customers/next-ids
// Preview next sequential Customer ID for the opening form (ticketId is hidden)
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
// Staff gets stats for passes they created (+ scans they performed); Admin gets global stats
const getDashboardStats = async (req, res) => {
    try {
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);

        if (req.role === "staff") {
            const staffFilter = { createdBy: req.staff._id };
            const [total, entered, addedToday, totalScannedByMe, scannedByMeToday] =
                await Promise.all([
                    Customer.countDocuments(staffFilter),
                    Customer.countDocuments({ ...staffFilter, isScanned: true }),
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
                stats: {
                    total,
                    pendingEntry: total - entered,
                    entered,
                    addedToday,
                    totalScannedByMe,
                    scannedByMeToday
                }
            });
        }

        const [total, entered, scannedToday, addedToday] = await Promise.all([
            Customer.countDocuments(),
            Customer.countDocuments({ isScanned: true }),
            Customer.countDocuments({ isScanned: true, scannedAt: { $gte: startOfToday } }),
            Customer.countDocuments({ createdAt: { $gte: startOfToday } })
        ]);

        return res.status(200).json({
            success: true,
            stats: {
                total,
                pendingEntry: total - entered,
                entered,
                addedToday,
                scannedToday
            }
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
// Body: { name } -> auto-generates sequential customerId, hidden unique ticketId & qrToken, and returns qrCodeImage
const createCustomer = async (req, res) => {
    try {
        const { name } = req.body;

        if (!name || !String(name).trim()) {
            return res.status(400).json({
                success: false,
                message: "Customer name is required"
            });
        }

        const seq = await Counter.getNextSequence("customer_seq");
        const customerId = formatCustomerId(seq);
        const { ticketId, qrToken, qrCodeImage } = await generateCustomerQr();

        const customer = await Customer.create({
            serialNumber: seq,
            name: String(name).trim(),
            customerId,
            ticketId,
            qrToken,
            qrCodeImage,
            createdBy: req.role === "staff" && req.staff ? req.staff._id : null,
            createdByAdmin: req.role === "admin" && req.admin ? req.admin._id : null
        });

        // ticketId and qrToken are NEVER exposed to Staff or Admin
        return res.status(201).json({
            success: true,
            message: "Customer pass created and QR generated successfully",
            customer: {
                id: customer._id,
                serialNumber: customer.serialNumber,
                name: customer.name,
                customerId: customer.customerId,
                qrCodeImage: customer.qrCodeImage,
                isScanned: customer.isScanned,
                scannedAt: customer.scannedAt,
                createdAt: customer.createdAt
            }
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to create customer pass",
            error: error.message
        });
    }
};

// GET /api/customers
// Staff sees ONLY customers they created (to view status & re-share QR). Admin sees all (or ?staffId=...).
const getCustomers = async (req, res) => {
    try {
        const { status, search, sort, includeQrImage, page, limit, staffId } = req.query;
        const filter = {};
        const baseStatsFilter = {};

        if (req.role === "staff") {
            filter.createdBy = req.staff._id;
            baseStatsFilter.createdBy = req.staff._id;
        } else if (staffId && mongoose.Types.ObjectId.isValid(staffId)) {
            filter.createdBy = staffId;
            baseStatsFilter.createdBy = staffId;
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

// GET /api/customers/:id
// Staff can view customers they created (including qrCodeImage to re-share); Admin can view any. ticketId is hidden.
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
            customer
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
// Streams PNG QR image directly (filename uses customerId, never ticketId)
const getCustomerQrPng = async (req, res) => {
    try {
        const query = buildCustomerLookupQuery(req.params.id);
        if (req.role === "staff") {
            query.createdBy = req.staff._id;
        }

        const customer = await Customer.findOne(query).select("+qrToken customerId");

        if (!customer) {
            return res.status(404).json({
                success: false,
                message: "Customer not found"
            });
        }

        const pngBuffer = await QRCode.toBuffer(customer.qrToken, {
            errorCorrectionLevel: "M",
            margin: 2,
            width: 400
        });

        res.setHeader("Content-Type", "image/png");
        res.setHeader(
            "Content-Disposition",
            `inline; filename="${customer.customerId}-qr.png"`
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

// POST /api/customers/verify
// Optional read-only check of a scanned QR payload before consuming the scan (never exposes ticketId)
const verifyCustomerQr = async (req, res) => {
    try {
        const rawInput = req.body.qrToken || req.body.code || req.body.ticketId;

        if (!rawInput || !String(rawInput).trim()) {
            return res.status(400).json({
                success: false,
                status: "MISSING_CODE",
                entryAllowed: false,
                message: "Scanned QR code is required"
            });
        }

        const scannedCode = String(rawInput).trim();

        const customer = await Customer.findOne({
            $or: [{ qrToken: scannedCode }, { ticketId: scannedCode }]
        })
            .select("-qrCodeImage")
            .populate("scannedBy", "name email")
            .populate("createdBy", "name email");

        if (!customer) {
            return res.status(404).json({
                success: false,
                status: "INVALID_QR",
                entryAllowed: false,
                message: "Invalid QR code. No matching pass found."
            });
        }

        if (customer.isScanned) {
            return res.status(200).json({
                success: true,
                status: "ALREADY_SCANNED",
                entryAllowed: false,
                isFirstScan: false,
                message: "This QR pass has already been used.",
                scannedAt: customer.scannedAt,
                customer
            });
        }

        return res.status(200).json({
            success: true,
            status: "VALID_UNUSED",
            entryAllowed: true,
            isFirstScan: true,
            message: "Valid unused pass. Ready for entry.",
            customer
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
// Primary 1-step QR scanner API:
// - 1st scan -> atomically marks isScanned=true & grants entry (200 OK)
// - 2nd+ scan -> rejects as ALREADY_SCANNED (409 Conflict)
// Never returns ticketId or qrToken in response.
const scanCustomerQr = async (req, res) => {
    try {
        const rawInput = req.body.qrToken || req.body.code || req.body.ticketId;

        if (!rawInput || !String(rawInput).trim()) {
            return res.status(400).json({
                success: false,
                status: "MISSING_CODE",
                entryAllowed: false,
                message: "Scanned QR code is required"
            });
        }

        const scannedCode = String(rawInput).trim();

        const existing = await Customer.findOne({
            $or: [{ qrToken: scannedCode }, { ticketId: scannedCode }]
        });

        if (!existing) {
            return res.status(404).json({
                success: false,
                status: "INVALID_QR",
                entryAllowed: false,
                isFirstScan: false,
                message: "Invalid QR code. No matching pass found."
            });
        }

        // Atomic one-time claim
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
            return res.status(200).json({
                success: true,
                status: "ENTRY_GRANTED",
                entryAllowed: true,
                isFirstScan: true,
                message: `First scan verified. Welcome ${claimedCustomer.name} — Entry Granted!`,
                customer: claimedCustomer
            });
        }

        const alreadyScannedCustomer = await Customer.findById(existing._id)
            .select("-qrCodeImage")
            .populate("scannedBy", "name email")
            .populate("createdBy", "name email");

        return res.status(409).json({
            success: false,
            status: "ALREADY_SCANNED",
            entryAllowed: false,
            isFirstScan: false,
            message: "QR pass has already been scanned earlier. Entry Denied!",
            scannedAt: alreadyScannedCustomer.scannedAt,
            customer: alreadyScannedCustomer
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
    getCustomers,
    getCustomerById,
    getCustomerQrPng,
    verifyCustomerQr,
    scanCustomerQr,
    deleteCustomer
};
