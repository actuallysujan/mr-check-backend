const crypto = require("crypto");
const QRCode = require("qrcode");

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
 * Generates a guaranteed-unique alphanumeric ticketId and encodes it into ONE QR image
 */
const generateCustomerQr = async (CustomerModel) => {
    let ticketId = createRandomAlphanumericTicketId(10);

    if (CustomerModel) {
        while (await CustomerModel.exists({ ticketId })) {
            ticketId = createRandomAlphanumericTicketId(10);
        }
    }

    const qrToken = ticketId;

    const qrCodeImage = await QRCode.toDataURL(qrToken, {
        errorCorrectionLevel: "M",
        margin: 2,
        width: 360
    });

    return { ticketId, qrToken, qrCodeImage };
};

/**
 * Builds ready-to-send share payload (1 QR + alphanumeric Ticket ID + entry count)
 */
const buildSharePayload = (customer, ticketId) => {
    const totalEntries = customer.totalEntries || 1;
    const passType = customer.passType || (totalEntries > 1 ? "bulk" : "single");
    const members = Array.isArray(customer.members) ? customer.members : [];

    let shareText;
    if (passType === "bulk" || totalEntries > 1) {
        if (members.length > 0) {
            const numberedMembers = members.map((m, idx) => `${idx + 1}. ${m}`).join("\n");
            shareText = `Hello ${customer.name},\nHere is your Bulk Entry Pass (${totalEntries} Entries).\nCustomer ID: ${customer.customerId}\nTicket ID: ${ticketId}\nMembers:\n${numberedMembers}\nPlease show this QR code at entry.`;
        } else {
            shareText = `Hello ${customer.name},\nHere is your Bulk Entry Pass (${totalEntries} Entries).\nCustomer ID: ${customer.customerId}\nTicket ID: ${ticketId}\nPlease show this QR code at entry.`;
        }
    } else {
        shareText = `Hello ${customer.name},\nHere is your entry pass.\nCustomer ID: ${customer.customerId}\nTicket ID: ${ticketId}\nPlease show this QR code at entry.`;
    }

    return {
        customerName: customer.name,
        customerId: customer.customerId,
        passType,
        totalEntries,
        members,
        ticketId,
        qrCodeImage: customer.qrCodeImage,
        shareText
    };
};

module.exports = {
    formatCustomerId,
    generateCustomerQr,
    buildSharePayload
};
