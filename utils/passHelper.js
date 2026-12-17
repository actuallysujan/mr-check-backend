const MAX_BULK_ENTRIES = 500;

const VALID_CATEGORIES_HELP =
    "Silver Stag, Silver Couple, Silver Bulk (Normal Bulk), VIP Stag, VIP Couple, or VIP Bulk";

/**
 * Formats the human-facing label without writing "Bulk":
 * - "Silver Stag"   -> "Silver Stag"
 * - "Silver Couple" -> "Silver Couple"
 * - "Silver Bulk"   -> "Silver - 5 Entries"
 * - "VIP Stag"      -> "VIP Stag"
 * - "VIP Couple"    -> "VIP Couple"
 * - "VIP Bulk"      -> "VIP - 3 Entries"
 */
const formatCategoryDisplayLabel = (category, totalEntries = 1) => {
    const entries = Math.max(1, Number(totalEntries) || 1);
    const entryText = entries === 1 ? "1 Entry" : `${entries} Entries`;

    if (category === "Silver Bulk") {
        return `Silver - ${entryText}`;
    }
    if (category === "VIP Bulk") {
        return `VIP - ${entryText}`;
    }
    if (category === "VIP" && entries > 1) {
        return `VIP - ${entryText}`;
    }
    if (category === "Stag" && entries > 1) {
        return `Silver - ${entryText}`;
    }
    return category || "Silver Stag";
};

const inferTierFromCategory = (category) => {
    if (!category) return "Silver";
    return String(category).toUpperCase().startsWith("VIP") ? "VIP" : "Silver";
};

/**
 * Resolves flexible frontend inputs into canonical { tier, category, isBulkCategory }:
 * Accepts combined strings ("Silver Stag", "silver-couple", "Normal Bulk", "Silver Bulk", "VIP Couple", "VIP Bulk")
 * OR separate { tier: "Silver"|"VIP", category/type/subType: "Stag"|"Couple"|"Bulk" }
 * OR tier-only ("Silver" / "Normal" / "VIP") when called on a bulk booking!
 */
const resolveCategoryAndTier = (body = {}, isBulkContext = false) => {
    const rawTier = body.tier ? String(body.tier).trim().toLowerCase() : "";
    const rawCat =
        body.category ?? body.ticketCategory ?? body.subType ?? body.type ?? "";
    const cleanedCat = String(rawCat)
        .trim()
        .toLowerCase()
        .replace(/^category\s*:\s*/i, "")
        .replace(/[-_/()]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    const combined =
        rawTier && cleanedCat && !cleanedCat.startsWith(rawTier)
            ? `${rawTier} ${cleanedCat}`
            : cleanedCat || rawTier;

    if (!combined) {
        return null;
    }

    const DIRECT_MAP = {
        "silver stag": { tier: "Silver", category: "Silver Stag", isBulk: false },
        "normal stag": { tier: "Silver", category: "Silver Stag", isBulk: false },
        "silver couple": { tier: "Silver", category: "Silver Couple", isBulk: false },
        "normal couple": { tier: "Silver", category: "Silver Couple", isBulk: false },
        "silver bulk": { tier: "Silver", category: "Silver Bulk", isBulk: true },
        "normal bulk": { tier: "Silver", category: "Silver Bulk", isBulk: true },
        "silver normal bulk": { tier: "Silver", category: "Silver Bulk", isBulk: true },
        "silver group bulk": { tier: "Silver", category: "Silver Bulk", isBulk: true },

        "vip stag": { tier: "VIP", category: "VIP Stag", isBulk: false },
        "vip couple": { tier: "VIP", category: "VIP Couple", isBulk: false },
        "vip bulk": { tier: "VIP", category: "VIP Bulk", isBulk: true },
        "vip group bulk": { tier: "VIP", category: "VIP Bulk", isBulk: true },

        // Backwards-compatible shorthand aliases
        stag: { tier: "Silver", category: "Silver Stag", isBulk: false },
        couple: { tier: "Silver", category: "Silver Couple", isBulk: false },
        vip: { tier: "VIP", category: "VIP Stag", isBulk: false }
    };

    if (DIRECT_MAP[combined]) {
        if (isBulkContext) {
            const tier = DIRECT_MAP[combined].tier;
            return {
                tier,
                category: tier === "VIP" ? "VIP Bulk" : "Silver Bulk",
                isBulk: true
            };
        }
        return DIRECT_MAP[combined];
    }

    // In bulk context, allow passing just tier ("Silver", "Normal", or "VIP")
    if (isBulkContext) {
        if (combined === "silver" || combined === "normal" || combined === "bulk") {
            return { tier: "Silver", category: "Silver Bulk", isBulk: true };
        }
        if (combined === "vip") {
            return { tier: "VIP", category: "VIP Bulk", isBulk: true };
        }
    }

    return null;
};

/**
 * Normalizes query filter ?category=... or ?tier=... for GET list & export APIs
 */
const buildCategoryQueryFilter = (query = {}) => {
    const filter = {};
    if (query.tier) {
        const t = String(query.tier).trim().toLowerCase();
        if (t === "vip") {
            filter.category = { $in: ["VIP Stag", "VIP Couple", "VIP Bulk", "VIP"] };
        } else if (t === "silver" || t === "normal") {
            filter.category = {
                $in: ["Silver Stag", "Silver Couple", "Silver Bulk", "Stag", "Couple"]
            };
        }
    }

    if (query.category) {
        const resolved = resolveCategoryAndTier({ category: query.category }, false);
        if (resolved) {
            filter.category = resolved.category;
        } else {
            const raw = String(query.category).trim().toLowerCase();
            if (raw === "vip") {
                filter.category = { $in: ["VIP Stag", "VIP Couple", "VIP Bulk", "VIP"] };
            } else if (raw === "silver" || raw === "normal") {
                filter.category = {
                    $in: ["Silver Stag", "Silver Couple", "Silver Bulk"]
                };
            } else if (raw === "couple") {
                filter.category = { $in: ["Silver Couple", "VIP Couple", "Couple"] };
            } else if (raw === "stag") {
                filter.category = { $in: ["Silver Stag", "VIP Stag", "Stag"] };
            }
        }
    }

    return filter;
};

/**
 * Extracts & trims optional member names (never required)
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
 * - category / tier (required: Silver Bulk / Normal Bulk / Silver OR VIP Bulk / VIP)
 * - totalEntries / numberOfEntries (required integer >= 1)
 */
const validateBulkPassInput = (body = {}) => {
    const resolved = resolveCategoryAndTier(body, true);
    if (!resolved) {
        return {
            error: `Valid bulk category/tier is required (Silver Bulk / Normal Bulk or VIP Bulk)`
        };
    }

    // Ensure bulk category variant is used on bulk creation
    const bulkCategory = resolved.tier === "VIP" ? "VIP Bulk" : "Silver Bulk";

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
        tier: resolved.tier,
        category: bulkCategory,
        categoryLabel: formatCategoryDisplayLabel(bulkCategory, totalEntries),
        passType: "bulk",
        totalEntries,
        members
    };
};

/**
 * Validates input for general POST /api/customers (supports Silver Stag, Silver Couple, VIP Stag, VIP Couple, AND Bulk)
 */
const validateSingleOrBulkInput = (body = {}) => {
    const hasBulkCountField =
        body.totalEntries !== undefined ||
        body.numberOfEntries !== undefined ||
        body.entriesCount !== undefined ||
        body.count !== undefined;

    const resolved = resolveCategoryAndTier(body, hasBulkCountField);
    if (!resolved) {
        return {
            error: `Valid ticket category is required (${VALID_CATEGORIES_HELP})`
        };
    }

    if (resolved.isBulk || hasBulkCountField) {
        return validateBulkPassInput(body);
    }

    const rawName = body.leadName ?? body.name ?? body.groupName;
    if (!rawName || !String(rawName).trim()) {
        return { error: "Customer name is required" };
    }

    const trimmedName = String(rawName).trim();
    return {
        name: trimmedName,
        tier: resolved.tier,
        category: resolved.category,
        categoryLabel: formatCategoryDisplayLabel(resolved.category, 1),
        passType: "single",
        totalEntries: 1,
        members: []
    };
};

/**
 * Formats a Customer document cleanly for UI responses (never exposes ticketId)
 */
const formatCustomerUiPayload = (customer) => {
    const totalEntries = customer.totalEntries || 1;
    const category = customer.category || "Silver Stag";
    const tier = customer.tier || inferTierFromCategory(category);

    return {
        id: customer._id,
        serialNumber: customer.serialNumber,
        name: customer.name,
        customerId: customer.customerId,
        tier,
        category,
        categoryLabel: formatCategoryDisplayLabel(category, totalEntries),
        passType: customer.passType || (totalEntries > 1 ? "bulk" : "single"),
        totalEntries,
        members: Array.isArray(customer.members) ? customer.members : [],
        qrCodeImage: customer.qrCodeImage,
        isScanned: customer.isScanned,
        scannedAt: customer.scannedAt,
        ...(customer.createdBy !== undefined ? { createdBy: customer.createdBy } : {}),
        createdAt: customer.createdAt
    };
};

/**
 * Aggregates headcount and all 6 Silver & VIP category counts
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
                silverStagPasses: {
                    $sum: {
                        $cond: [{ $in: ["$category", ["Silver Stag", "Stag"]] }, 1, 0]
                    }
                },
                silverCouplePasses: {
                    $sum: {
                        $cond: [
                            { $in: ["$category", ["Silver Couple", "Couple"]] },
                            1,
                            0
                        ]
                    }
                },
                silverBulkPasses: {
                    $sum: { $cond: [{ $eq: ["$category", "Silver Bulk"] }, 1, 0] }
                },
                vipStagPasses: {
                    $sum: {
                        $cond: [{ $in: ["$category", ["VIP Stag", "VIP"]] }, 1, 0]
                    }
                },
                vipCouplePasses: {
                    $sum: { $cond: [{ $eq: ["$category", "VIP Couple"] }, 1, 0] }
                },
                vipBulkPasses: {
                    $sum: { $cond: [{ $eq: ["$category", "VIP Bulk"] }, 1, 0] }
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
            silverPasses: 0,
            vipPasses: 0,
            silverStagPasses: 0,
            silverCouplePasses: 0,
            silverBulkPasses: 0,
            vipStagPasses: 0,
            vipCouplePasses: 0,
            vipBulkPasses: 0,
            totalHeadcount: 0,
            pendingHeadcount: 0,
            enteredHeadcount: 0
        };
    }

    const silverPasses =
        result.silverStagPasses + result.silverCouplePasses + result.silverBulkPasses;
    const vipPasses =
        result.vipStagPasses + result.vipCouplePasses + result.vipBulkPasses;

    return {
        totalPasses: result.totalPasses,
        pendingPasses: result.totalPasses - result.enteredPasses,
        enteredPasses: result.enteredPasses,
        bulkPassesCount: result.bulkPassesCount,
        silverPasses,
        vipPasses,
        silverStagPasses: result.silverStagPasses,
        silverCouplePasses: result.silverCouplePasses,
        silverBulkPasses: result.silverBulkPasses,
        vipStagPasses: result.vipStagPasses,
        vipCouplePasses: result.vipCouplePasses,
        vipBulkPasses: result.vipBulkPasses,
        totalHeadcount: result.totalHeadcount,
        pendingHeadcount: result.totalHeadcount - result.enteredHeadcount,
        enteredHeadcount: result.enteredHeadcount
    };
};

module.exports = {
    formatCategoryDisplayLabel,
    inferTierFromCategory,
    resolveCategoryAndTier,
    buildCategoryQueryFilter,
    validateBulkPassInput,
    validateSingleOrBulkInput,
    formatCustomerUiPayload,
    aggregateHeadcountStats
};
