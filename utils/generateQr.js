const crypto = require("crypto");
const QRCode = require("qrcode");

/**
 * Formats sequential Customer ID like CUST-0001
 * (ticketId is NOT sequential and is never shown to Staff or Admin)
 */
const formatCustomerId = (seq) => {
    const padded = String(seq).padStart(4, "0");
    return `CUST-${padded}`;
};

/**
 * Generates a 100% unique, unguessable hidden ticketId & QR code image.
 * Neither ticketId nor qrToken is ever returned in JSON responses — only qrCodeImage is returned.
 */
const generateCustomerQr = async () => {
    const uniqueSecret = crypto.randomUUID().replace(/-/g, "").toUpperCase();
    const ticketId = `TKT-${uniqueSecret}`;
    const qrToken = `MRC-${ticketId}`;

    const qrCodeImage = await QRCode.toDataURL(qrToken, {
        errorCorrectionLevel: "M",
        margin: 2,
        width: 360
    });

    return { ticketId, qrToken, qrCodeImage };
};

module.exports = {
    formatCustomerId,
    generateCustomerQr
};
