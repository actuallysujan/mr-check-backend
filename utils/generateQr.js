const crypto = require("crypto");
const {
    EVENT_BRAND_NAME,
    renderBrandedQrPngBuffer,
    renderBrandedQrDataUrl
} = require("./qrRenderer");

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
 * WYSHNAVI EVENTS + VIP/COUPLE/STAG center-badged scannable QR image
 */
const generateCustomerQr = async (CustomerModel, category = "Stag") => {
    let ticketId = createRandomAlphanumericTicketId(10);

    if (CustomerModel) {
        while (await CustomerModel.exists({ ticketId })) {
            ticketId = createRandomAlphanumericTicketId(10);
        }
    }

    const qrToken = ticketId;
    const qrCodeImage = renderBrandedQrDataUrl(qrToken, category);

    return { ticketId, qrToken, qrCodeImage };
};

/**
 * Builds ready-to-send share payload with WYSHNAVI EVENTS + Ticket Category + Ticket ID + QR
 */
const buildSharePayload = (customer, ticketId) => {
    const totalEntries = customer.totalEntries || 1;
    const passType = customer.passType || (totalEntries > 1 ? "bulk" : "single");
    const category = customer.category || "Stag";
    const members = Array.isArray(customer.members) ? customer.members : [];

    let shareText;
    if (passType === "bulk" || totalEntries > 1) {
        if (members.length > 0) {
            const numberedMembers = members.map((m, idx) => `${idx + 1}. ${m}`).join("\n");
            shareText = `*${EVENT_BRAND_NAME}*\nHello ${customer.name},\nHere is your Bulk Entry Pass (${totalEntries} Entries).\nCustomer ID: ${customer.customerId}\nCategory: ${category}\nTicket ID: ${ticketId}\nMembers:\n${numberedMembers}\nPlease show this QR code at entry.`;
        } else {
            shareText = `*${EVENT_BRAND_NAME}*\nHello ${customer.name},\nHere is your Bulk Entry Pass (${totalEntries} Entries).\nCustomer ID: ${customer.customerId}\nCategory: ${category}\nTicket ID: ${ticketId}\nPlease show this QR code at entry.`;
        }
    } else {
        shareText = `*${EVENT_BRAND_NAME}*\nHello ${customer.name},\nHere is your entry pass.\nCustomer ID: ${customer.customerId}\nCategory: ${category}\nTicket ID: ${ticketId}\nPlease show this QR code at entry.`;
    }

    return {
        eventName: EVENT_BRAND_NAME,
        customerName: customer.name,
        customerId: customer.customerId,
        category,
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
