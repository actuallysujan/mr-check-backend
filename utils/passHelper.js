const MAX_BULK_ENTRIES = 500;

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
 * - name / groupName (required unless at least 1 member name is provided)
 * - totalEntries / numberOfEntries (required integer >= 1)
 * - members / memberNames (completely OPTIONAL — not required when booking in bulk)
 */
const validateBulkPassInput = (body = {}) => {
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
        return { error: "Customer or group name is required" };
    }

    return {
        name,
        passType: totalEntries > 1 ? "bulk" : "single",
        totalEntries,
        members
    };
};

/**
 * Validates input for general POST /api/customers (supports standard single { name } OR bulk { name, totalEntries })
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

    const rawName = body.leadName ?? body.name ?? body.groupName;
    if (!rawName || !String(rawName).trim()) {
        return { error: "Customer name is required" };
    }

    const trimmedName = String(rawName).trim();
    return {
        name: trimmedName,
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
 * Aggregates headcount (sum of totalEntries) and bulk pass count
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
        totalHeadcount: result.totalHeadcount,
        pendingHeadcount: result.totalHeadcount - result.enteredHeadcount,
        enteredHeadcount: result.enteredHeadcount
    };
};

module.exports = {
    validateBulkPassInput,
    validateSingleOrBulkInput,
    formatCustomerUiPayload,
    aggregateHeadcountStats
};
