const crypto = require("crypto");
const {
    EVENT_BRAND_NAME,
    renderBrandedQrPngBuffer,
    renderBrandedQrDataUrl
} = require("./qrRenderer");
const {
    formatCategoryDisplayLabel,
    inferTierFromCategory
} = require("./passHelper");

const ALPHANUMERIC_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/**
 * Formats sequential Customer ID like CUST-0001
 */
const formatCustomerId = (seq) => {
    const padded = String(seq).padStart(4, "0");
    return `CUST-${padded}`;
};

/**
 * Generates a complex uppercase alphanumeric Ticket ID like TKT-9K4X7M2P8R
 */
const createRandomAlphanumericTicketId = (length = 10) => {
    let code = "";
    for (let i = 0; i < length; i++) {
        const idx = crypto.randomInt(0, ALPHANUMERIC_CHARS.length);
        code += ALPHANUMERIC_CHARS[idx];
    }
    return `TKT-${code}`;
};

/**
 * Generates a guaranteed-unique alphanumeric ticketId and renders a branded
 * WYSHNAVI EVENTS + distinct-colored category/entries QR image
 */
const generateCustomerQr = async (
    CustomerModel,
    category = "Silver Stag",
    totalEntries = 1
) => {
    let ticketId = createRandomAlphanumericTicketId(10);

    if (CustomerModel) {
        while (await CustomerModel.exists({ ticketId })) {
            ticketId = createRandomAlphanumericTicketId(10);
        }
    }

    const qrToken = ticketId;
    const qrCodeImage = renderBrandedQrDataUrl(qrToken, category, totalEntries);

    return { ticketId, qrToken, qrCodeImage };
};

/**
 * Builds ready-to-send share payload with WYSHNAVI EVENTS + formatted Category Label
 * (Never writes "Bulk" — shows "Silver - 3 Entries", "VIP - 5 Entries", "Silver Couple", "VIP Stag", etc.)
 */
const buildSharePayload = (customer, ticketId) => {
    const totalEntries = customer.totalEntries || 1;
    const passType = customer.passType || (totalEntries > 1 ? "bulk" : "single");
    const category = customer.category || "Silver Stag";
    const tier = customer.tier || inferTierFromCategory(category);
    const categoryLabel = formatCategoryDisplayLabel(category, totalEntries);
    const members = Array.isArray(customer.members) ? customer.members : [];

    let shareText;
    if (members.length > 0 && (passType === "bulk" || totalEntries > 1)) {
        const numberedMembers = members.map((m, idx) => `${idx + 1}. ${m}`).join("\n");
        shareText = `*${EVENT_BRAND_NAME}*\nHello ${customer.name},\nHere is your entry pass.\nCustomer ID: ${customer.customerId}\nCategory: ${categoryLabel}\nTicket ID: ${ticketId}\nMembers:\n${numberedMembers}\nPlease show this QR code at entry.`;
    } else {
        shareText = `*${EVENT_BRAND_NAME}*\nHello ${customer.name},\nHere is your entry pass.\nCustomer ID: ${customer.customerId}\nCategory: ${categoryLabel}\nTicket ID: ${ticketId}\nPlease show this QR code at entry.`;
    }

    return {
        eventName: EVENT_BRAND_NAME,
        customerName: customer.name,
        customerId: customer.customerId,
        tier,
        category,
        categoryLabel,
        passType,
        totalEntries,
        members,
        ticketId,
        qrCodeImage: customer.qrCodeImage,
        shareText
    };
};

module.exports = {
    EVENT_BRAND_NAME,
    formatCustomerId,
    generateCustomerQr,
    renderBrandedQrPngBuffer,
    buildSharePayload
};
