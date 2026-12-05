const mongoose = require("mongoose");
const Staff = require("../models/Staff");
const Counter = require("../models/Counter");
const Customer = require("../models/Customer");
const {
    formatCustomerId,
    generateCustomerQr,
    buildSharePayload
} = require("../utils/generateQr");

const buildCustomerLookupById = (id) => {
    if (mongoose.Types.ObjectId.isValid(id)) {
        return { _id: id };
    }
    return { customerId: String(id).trim().toUpperCase() };
};

// GET /api/admin/customers (All Admins — view all customers across all staff, filterable by ?staffId=...&status=pending|scanned)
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

// POST /api/admin/customers (All Admins — create customer pass, optionally under a staffId)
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

// DELETE /api/admin/customers/:id (All Admins — delete customer pass by _id or CUST-0001)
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
    deleteCustomerAdmin
};
