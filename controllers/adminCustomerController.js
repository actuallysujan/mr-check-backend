const mongoose = require("mongoose");
const Staff = require("../models/Staff");
const Counter = require("../models/Counter");
const Customer = require("../models/Customer");
const {
    formatCustomerId,
    generateCustomerQr,
    buildSharePayload
} = require("../utils/generateQr");
const {
    normalizeTicketCategory,
    validateBulkPassInput,
    validateSingleOrBulkInput,
    formatCustomerUiPayload,
    aggregateHeadcountStats
} = require("../utils/passHelper");

const buildCustomerLookupById = (id) => {
    if (mongoose.Types.ObjectId.isValid(id)) {
        return { _id: id };
    }
    return { customerId: String(id).trim().toUpperCase() };
};

const verifyOptionalStaffId = async (staffId) => {
    if (!staffId) return { assignedStaffId: null };
    if (!mongoose.Types.ObjectId.isValid(staffId)) {
        return { errorStatus: 400, errorMessage: "Invalid staffId" };
    }
    const staffExists = await Staff.findById(staffId);
    if (!staffExists) {
        return { errorStatus: 404, errorMessage: "Assigned staff member not found" };
    }
    return { assignedStaffId: staffExists._id };
};

// GET /api/admin/customers
const getAllCustomersAdmin = async (req, res) => {
    try {
        const {
            staffId,
            status,
            category,
            passType,
            search,
            sort,
            includeQrImage,
            page,
            limit
        } = req.query;
        const filter = {};
        const baseStatsFilter = {};

        if (staffId) {
            if (!mongoose.Types.ObjectId.isValid(staffId)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid staffId filter"
                });
            }
            const objId = new mongoose.Types.ObjectId(staffId);
            filter.createdBy = objId;
            baseStatsFilter.createdBy = objId;
        }

        if (status === "pending") {
            filter.isScanned = false;
        } else if (status === "scanned") {
            filter.isScanned = true;
        }

        if (category) {
            const normCat = normalizeTicketCategory(category);
            if (normCat) {
                filter.category = normCat;
            }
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
            .populate("createdBy", "name email")
            .populate("createdByAdmin", "name email")
            .populate("scannedBy", "name email")
            .populate("scannedByAdmin", "name email")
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
            stats: {
                total: headcount.totalPasses,
                pendingEntry: headcount.pendingPasses,
                entered: headcount.enteredPasses,
                bulkPassesCount: headcount.bulkPassesCount,
                vipPasses: headcount.vipPasses,
                couplePasses: headcount.couplePasses,
                stagPasses: headcount.stagPasses,
                totalHeadcount: headcount.totalHeadcount,
                pendingHeadcount: headcount.pendingHeadcount,
                enteredHeadcount: headcount.enteredHeadcount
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

// POST /api/admin/customers
const createCustomerAdmin = async (req, res) => {
    try {
        const parsed = validateSingleOrBulkInput(req.body);
        if (parsed.error) {
            return res.status(400).json({
                success: false,
                message: parsed.error
            });
        }

        const { assignedStaffId, errorStatus, errorMessage } = await verifyOptionalStaffId(
            req.body.staffId
        );
        if (errorMessage) {
            return res.status(errorStatus).json({
                success: false,
                message: errorMessage
            });
        }

        const seq = await Counter.getNextSequence("customer_seq");
        const customerId = formatCustomerId(seq);
        const { ticketId, qrToken, qrCodeImage } = await generateCustomerQr(
            Customer,
            parsed.category
        );

        const customer = await Customer.create({
            serialNumber: seq,
            name: parsed.name,
            customerId,
            category: parsed.category,
            passType: parsed.passType,
            totalEntries: parsed.totalEntries,
            members: parsed.members,
            ticketId,
            qrToken,
            qrCodeImage,
            createdBy: assignedStaffId,
            createdByAdmin: req.admin._id
        });

        return res.status(201).json({
            success: true,
            message:
                parsed.passType === "bulk"
                    ? `Bulk ${parsed.category} pass for ${parsed.totalEntries} entries created successfully`
                    : `${parsed.category} pass created successfully`,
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

// POST /api/admin/customers/bulk
const createBulkCustomerAdmin = async (req, res) => {
    try {
        const parsed = validateBulkPassInput(req.body);
        if (parsed.error) {
            return res.status(400).json({
                success: false,
                message: parsed.error
            });
        }

        const { assignedStaffId, errorStatus, errorMessage } = await verifyOptionalStaffId(
            req.body.staffId
        );
        if (errorMessage) {
            return res.status(errorStatus).json({
                success: false,
                message: errorMessage
            });
        }

        const seq = await Counter.getNextSequence("customer_seq");
        const customerId = formatCustomerId(seq);
        const { ticketId, qrToken, qrCodeImage } = await generateCustomerQr(
            Customer,
            parsed.category
        );

        const customer = await Customer.create({
            serialNumber: seq,
            name: parsed.name,
            customerId,
            category: parsed.category,
            passType: parsed.totalEntries > 1 ? "bulk" : "single",
            totalEntries: parsed.totalEntries,
            members: parsed.members,
            ticketId,
            qrToken,
            qrCodeImage,
            createdBy: assignedStaffId,
            createdByAdmin: req.admin._id
        });

        return res.status(201).json({
            success: true,
            message: `Bulk ${parsed.category} QR pass created for ${parsed.totalEntries} entries successfully`,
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

// DELETE /api/admin/customers/:id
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
    getAllCustomersAdmin,
    createCustomerAdmin,
    createBulkCustomerAdmin,
    deleteCustomerAdmin
};
