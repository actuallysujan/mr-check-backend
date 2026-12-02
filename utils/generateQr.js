const crypto = require("crypto");
const QRCode = require("qrcode");

/**
 * Formats sequential numbers like CUST-0001 and TKT-0001
 */
const formatSequentialIds = (seq) => {
    const padded = String(seq).padStart(4, "0");
    return {
        customerId: `CUST-${padded}`,
        ticketId: `TKT-${padded}`
    };
};

/**
 * Generates an unguessable QR token and its Base64 PNG Data URL
 */
const generateCustomerQr = async (ticketId) => {
    const randomPart = crypto.randomBytes(8).toString("hex").toUpperCase();
    const qrToken = `MRC-${ticketId}-${randomPart}`;

    const qrCodeImage = await QRCode.toDataURL(qrToken, {
        errorCorrectionLevel: "M",
        margin: 2,
        width: 360
    });

    return { qrToken, qrCodeImage };
};

module.exports = {
    formatSequentialIds,
    generateCustomerQr
};
