const mongoose = require("mongoose");
const QRCode = require("qrcode");
const Counter = require("../models/Counter");
const Customer = require("../models/Customer");
const { formatSequentialIds, generateCustomerQr } = require("../utils/generateQr");

const buildCustomerLookupQuery = (id) => {
    if (mongoose.Types.ObjectId.isValid(id)) {
        return { _id: id };
    }
    const upper = String(id).trim().toUpperCase();
    return { $or: [{ customerId: upper }, { ticketId: upper }] };
};

// GET /api/customers/next-ids
// Preview next sequential Customer ID & Ticket ID for the opening form
const getNextIds = async (req, res) => {
    try {
        const counter = await Counter.findById("customer_seq");
        const nextSeq = (counter ? counter.seq : 0) + 1;
        const { customerId, ticketId } = formatSequentialIds(nextSeq);

        return res.status(200).json({
            success: true,
            nextSerialNumber: nextSeq,
            nextCustomerId: customerId,
            nextTicketId: ticketId
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to fetch next IDs",
            error: error.message
        });
    }
};

// GET /api/customers/stats
// Dashboard summary counts
const getDashboardStats = async (req, res) => {
    try {
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);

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
// Body: { name } -> auto-generates sequential customerId, ticketId, qrToken, qrCodeImage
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
        const { customerId, ticketId } = formatSequentialIds(seq);
        const { qrToken, qrCodeImage } = await generateCustomerQr(ticketId);

        const customer = await Customer.create({
            serialNumber: seq,
            name: String(name).trim(),
            customerId,
            ticketId,
            qrToken,
            qrCodeImage,
            createdBy: req.staff ? req.staff._id : null
        });

        return res.status(201).json({
            success: true,
            message: "Customer added and QR generated successfully",
            customer: {
                id: customer._id,
                serialNumber: customer.serialNumber,
                name: customer.name,
                customerId: customer.customerId,
                ticketId: customer.ticketId,
                qrToken: customer.qrToken,
                qrCodeImage: customer.qrCodeImage,
                isScanned: customer.isScanned,
                scannedAt: customer.scannedAt,
                createdAt: customer.createdAt
            }
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to create customer",
            error: error.message
        });
    }
};

// GET /api/customers
// Optional query: ?status=pending|scanned & ?search=keyword & ?sort=asc|desc & ?includeQrImage=false & ?page=1&limit=50
const getCustomers = async (req, res) => {
    try {
        const { status, search, sort, includeQrImage, page, limit } = req.query;
        const filter = {};

        if (status === "pending") {
            filter.isScanned = false;
        } else if (status === "scanned") {
            filter.isScanned = true;
        }

        if (search && String(search).trim()) {
            const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const regex = new RegExp(escaped, "i");
            filter.$or = [
                { name: regex },
                { customerId: regex },
                { ticketId: regex }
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

        const [customers, total, entered] = await Promise.all([
            listQuery,
            Customer.countDocuments(),
            Customer.countDocuments({ isScanned: true })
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
// Fetch single customer by Mongo _id, CUST-0001, or TKT-0001 (includes qrCodeImage for sharing)
const getCustomerById = async (req, res) => {
    try {
        const customer = await Customer.findOne(buildCustomerLookupQuery(req.params.id))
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
// Returns raw PNG image file of the customer's QR code (handy for direct download/share)
const getCustomerQrPng = async (req, res) => {
    try {
        const customer = await Customer.findOne(buildCustomerLookupQuery(req.params.id)).select(
            "ticketId qrToken"
        );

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
            `inline; filename="${customer.ticketId}-qr.png"`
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
// Read-only check of a QR token BEFORE consuming the scan (optional preview step)
const verifyCustomerQr = async (req, res) => {
    try {
        const rawInput = req.body.qrToken || req.body.code || req.body.ticketId;

        if (!rawInput || !String(rawInput).trim()) {
            return res.status(400).json({
                success: false,
                status: "MISSING_CODE",
                entryAllowed: false,
                message: "QR token is required"
            });
        }

        const scannedCode = String(rawInput).trim();

        const customer = await Customer.findOne({
            $or: [
                { qrToken: scannedCode },
                { ticketId: scannedCode.toUpperCase() }
            ]
        })
            .select("-qrCodeImage")
            .populate("scannedBy", "name email");

        if (!customer) {
            return res.status(404).json({
                success: false,
                status: "INVALID_QR",
                entryAllowed: false,
                message: "Invalid QR code. No matching ticket found."
            });
        }

        if (customer.isScanned) {
            return res.status(200).json({
                success: true,
                status: "ALREADY_SCANNED",
                entryAllowed: false,
                isFirstScan: false,
                message: "This QR code has already been used.",
                scannedAt: customer.scannedAt,
                customer
            });
        }

        return res.status(200).json({
            success: true,
            status: "VALID_UNUSED",
            entryAllowed: true,
            isFirstScan: true,
            message: "Valid unused ticket. Ready for entry.",
            customer
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            status: "SERVER_ERROR",
            entryAllowed: false,
            message: "Error while checking QR code",
            error: error.message
        });
    }
};

// POST /api/customers/scan
// Primary 1-step scanner API:
// - 1st scan -> atomically marks isScanned=true & grants entry (200 OK)
// - 2nd+ scan -> rejects as ALREADY_SCANNED (409 Conflict)
const scanCustomerQr = async (req, res) => {
    try {
        const rawInput = req.body.qrToken || req.body.code || req.body.ticketId;

        if (!rawInput || !String(rawInput).trim()) {
            return res.status(400).json({
                success: false,
                status: "MISSING_CODE",
                entryAllowed: false,
                message: "QR token is required for scanning"
            });
        }

        const scannedCode = String(rawInput).trim();

        const existing = await Customer.findOne({
            $or: [
                { qrToken: scannedCode },
                { ticketId: scannedCode.toUpperCase() }
            ]
        });

        if (!existing) {
            return res.status(404).json({
                success: false,
                status: "INVALID_QR",
                entryAllowed: false,
                isFirstScan: false,
                message: "Invalid QR code. No matching ticket found."
            });
        }

        // Atomic one-time claim
        const claimedCustomer = await Customer.findOneAndUpdate(
            { _id: existing._id, isScanned: false },
            {
                $set: {
                    isScanned: true,
                    scannedAt: new Date(),
                    scannedBy: req.staff ? req.staff._id : null
                }
            },
            { new: true }
        )
            .select("-qrCodeImage")
            .populate("scannedBy", "name email");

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
            .populate("scannedBy", "name email");

        return res.status(409).json({
            success: false,
            status: "ALREADY_SCANNED",
            entryAllowed: false,
            isFirstScan: false,
            message: "QR code has already been scanned earlier. Entry Denied!",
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

// DELETE /api/customers/:id
// Delete a customer entry (e.g. accidental typo entry)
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
            message: `Customer ${deleted.name} (${deleted.ticketId}) deleted successfully`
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
