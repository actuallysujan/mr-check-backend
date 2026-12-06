const MAX_BULK_ENTRIES = 500;

/**
 * Extracts & trims member names from an array of strings or { name } objects
 */
const extractCleanMemberNames = (rawMembers) => {
    if (!Array.isArray(rawMembers)) {
        return { error: "members (array of member names) is required" };
    }

    const cleaned = [];
    for (let i = 0; i < rawMembers.length; i++) {
        const item = rawMembers[i];
        const rawName = typeof item === "object" && item !== null ? item.name : item;

        if (rawName === undefined || rawName === null || !String(rawName).trim()) {
            return { error: `Member name at position ${i + 1} cannot be empty` };
        }
        cleaned.push(String(rawName).trim());
    }

    return { members: cleaned };
};

/**
 * Validates input strictly for the Bulk Pass endpoint:
 * - groupName / name (optional; falls back to 1st member's name)
 * - totalEntries / numberOfEntries (required integer >= 1)
 * - members / memberNames (required non-empty array whose length === totalEntries)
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
    const { members, error } = extractCleanMemberNames(rawMembers);
    if (error) {
        return { error };
    }

    if (members.length !== totalEntries) {
        return {
            error: `Please provide all ${totalEntries} member names (received ${members.length})`
        };
    }

    const rawLeadName = body.groupName ?? body.name;
    const name =
        rawLeadName && String(rawLeadName).trim()
            ? String(rawLeadName).trim()
            : members[0];

    return {
        name,
        passType: totalEntries > 1 ? "bulk" : "single",
        totalEntries,
        members
    };
};

/**
 * Validates input for general POST /api/customers (supports standard single { name } OR bulk payload)
 */
const validateSingleOrBulkInput = (body = {}) => {
    const hasBulkFields =
        body.totalEntries !== undefined ||
        body.numberOfEntries !== undefined ||
        body.entriesCount !== undefined ||
        Array.isArray(body.members) ||
        Array.isArray(body.memberNames);

    if (hasBulkFields) {
        return validateBulkPassInput(body);
    }

    const { name } = body;
    if (!name || !String(name).trim()) {
        return { error: "Customer name is required" };
    }

    const trimmedName = String(name).trim();
    return {
        name: trimmedName,
        passType: "single",
        totalEntries: 1,
        members: [trimmedName]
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
    members:
        Array.isArray(customer.members) && customer.members.length > 0
            ? customer.members
            : [customer.name],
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
