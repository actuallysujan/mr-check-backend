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
 * Generates a guaranteed-unique alphanumeric ticketId and encodes it into the QR image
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
 * Builds ready-to-send share payload (QR + alphanumeric Ticket ID) for sharing to the customer
 */
const buildSharePayload = (customer, ticketId) => {
    return {
        customerName: customer.name,
        customerId: customer.customerId,
        ticketId,
        qrCodeImage: customer.qrCodeImage,
        shareText: `Hello ${customer.name},\nHere is your entry pass.\nCustomer ID: ${customer.customerId}\nTicket ID: ${ticketId}\nPlease show this QR code at entry.`
    };
};

module.exports = {
    formatCustomerId,
    generateCustomerQr,
    buildSharePayload
};
