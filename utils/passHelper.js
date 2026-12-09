const MAX_BULK_ENTRIES = 500;

const CATEGORY_MAP = {
    vip: "VIP",
    couple: "Couple",
    stag: "Stag"
};

/**
 * Normalizes ticket category input (case-insensitive) to "VIP", "Couple", or "Stag"
 */
const normalizeTicketCategory = (rawCategory) => {
    if (rawCategory === undefined || rawCategory === null || !String(rawCategory).trim()) {
        return null;
    }
    const key = String(rawCategory).trim().toLowerCase();
    return CATEGORY_MAP[key] || null;
};

/**
 * Extracts & trims optional member names (ignores blank entries; never required)
 */
const extractOptionalMemberNames = (rawMembers) => {
    if (!Array.isArray(rawMembers)) {
        return [];
    }

    const cleaned = [];
    for (const item of rawMembers) {
        const rawName = typeof item === "object" && item !== null ? item.name : item;
        if (rawName !== undefined && rawName !== null && String(rawName).trim()) {
            cleaned.push(String(rawName).trim());
        }
    }
    return cleaned;
};

/**
 * Validates input for Bulk Pass creation:
 * - leadName / name / groupName (required)
 * - category / ticketCategory (required: VIP, Couple, or Stag)
 * - totalEntries / numberOfEntries (required integer >= 1)
 * - members / memberNames (optional)
 */
const validateBulkPassInput = (body = {}) => {
    const category = normalizeTicketCategory(body.category ?? body.ticketCategory);
    if (!category) {
        return { error: "Valid ticket category is required (VIP, Couple, or Stag)" };
    }

    const rawTotal =
        body.totalEntries ?? body.numberOfEntries ?? body.entriesCount ?? body.count;

    if (rawTotal === undefined || rawTotal === null || rawTotal === "") {
        return { error: "totalEntries (number of entries) is required" };
    }

    const totalEntries = Number(rawTotal);
    if (!Number.isInteger(totalEntries) || totalEntries < 1) {
        return { error: "totalEntries must be a whole number of at least 1" };
    }

    if (totalEntries > MAX_BULK_ENTRIES) {
        return { error: `totalEntries cannot exceed ${MAX_BULK_ENTRIES} per QR pass` };
    }

    const rawMembers = body.members ?? body.memberNames ?? body.names;
    const members = extractOptionalMemberNames(rawMembers);

    const rawLeadName = body.leadName ?? body.name ?? body.groupName;
    const name =
        rawLeadName && String(rawLeadName).trim()
            ? String(rawLeadName).trim()
            : members[0] || "";

    if (!name) {
        return { error: "Customer or group lead name is required" };
    }

    return {
        name,
        category,
        passType: totalEntries > 1 ? "bulk" : "single",
        totalEntries,
        members
    };
};

/**
 * Validates input for general POST /api/customers (supports standard single { name, category } OR bulk)
 */
const validateSingleOrBulkInput = (body = {}) => {
    const hasBulkFields =
        body.totalEntries !== undefined ||
        body.numberOfEntries !== undefined ||
        body.entriesCount !== undefined ||
        body.count !== undefined ||
        Array.isArray(body.members) ||
        Array.isArray(body.memberNames);

    if (hasBulkFields) {
        return validateBulkPassInput(body);
    }

    const category = normalizeTicketCategory(body.category ?? body.ticketCategory);
    if (!category) {
        return { error: "Valid ticket category is required (VIP, Couple, or Stag)" };
    }

    const rawName = body.leadName ?? body.name ?? body.groupName;
    if (!rawName || !String(rawName).trim()) {
        return { error: "Customer name is required" };
    }

    const trimmedName = String(rawName).trim();
    return {
        name: trimmedName,
        category,
        passType: "single",
        totalEntries: 1,
        members: []
    };
};

/**
 * Formats a Customer document cleanly for UI responses (never exposes ticketId)
 */
const formatCustomerUiPayload = (customer) => ({
    id: customer._id,
    serialNumber: customer.serialNumber,
    name: customer.name,
    customerId: customer.customerId,
    category: customer.category || "Stag",
    passType: customer.passType || (customer.totalEntries > 1 ? "bulk" : "single"),
    totalEntries: customer.totalEntries || 1,
    members: Array.isArray(customer.members) ? customer.members : [],
    qrCodeImage: customer.qrCodeImage,
    isScanned: customer.isScanned,
    scannedAt: customer.scannedAt,
    ...(customer.createdBy !== undefined ? { createdBy: customer.createdBy } : {}),
    createdAt: customer.createdAt
});

/**
 * Aggregates headcount (sum of totalEntries), bulk pass count, and VIP/Couple/Stag breakdown
 */
const aggregateHeadcountStats = async (CustomerModel, matchFilter = {}) => {
    const [result] = await CustomerModel.aggregate([
        { $match: matchFilter },
        {
            $group: {
                _id: null,
                totalPasses: { $sum: 1 },
                enteredPasses: {
                    $sum: { $cond: [{ $eq: ["$isScanned", true] }, 1, 0] }
                },
                bulkPassesCount: {
                    $sum: {
                        $cond: [
                            {
                                $or: [
                                    { $eq: ["$passType", "bulk"] },
                                    { $gt: ["$totalEntries", 1] }
                                ]
                            },
                            1,
                            0
                        ]
                    }
                },
                vipPasses: {
                    $sum: { $cond: [{ $eq: ["$category", "VIP"] }, 1, 0] }
                },
                couplePasses: {
                    $sum: { $cond: [{ $eq: ["$category", "Couple"] }, 1, 0] }
                },
                stagPasses: {
                    $sum: { $cond: [{ $eq: ["$category", "Stag"] }, 1, 0] }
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
    ]);

    if (!result) {
        return {
            totalPasses: 0,
            pendingPasses: 0,
            enteredPasses: 0,
            bulkPassesCount: 0,
            vipPasses: 0,
            couplePasses: 0,
            stagPasses: 0,
            totalHeadcount: 0,
            pendingHeadcount: 0,
            enteredHeadcount: 0
        };
    }

    return {
        totalPasses: result.totalPasses,
        pendingPasses: result.totalPasses - result.enteredPasses,
        enteredPasses: result.enteredPasses,
        bulkPassesCount: result.bulkPassesCount,
        vipPasses: result.vipPasses,
        couplePasses: result.couplePasses,
        stagPasses: result.stagPasses,
        totalHeadcount: result.totalHeadcount,
        pendingHeadcount: result.totalHeadcount - result.enteredHeadcount,
        enteredHeadcount: result.enteredHeadcount
    };
};

module.exports = {
    normalizeTicketCategory,
    validateBulkPassInput,
    validateSingleOrBulkInput,
    formatCustomerUiPayload,
    aggregateHeadcountStats
};
