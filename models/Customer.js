const mongoose = require("mongoose");

const stripHiddenSecrets = (doc, ret) => {
    delete ret.ticketId;
    delete ret.qrToken;
    delete ret.__v;
    return ret;
};

const customerSchema = new mongoose.Schema(
    {
        serialNumber: {
            type: Number,
            required: true,
            unique: true
        },
        name: {
            type: String,
            required: [true, "Customer name is required"],
            trim: true
        },
        customerId: {
            type: String,
            required: true,
            unique: true,
            index: true
        },
        // Strictly hidden from both Staff and Admin responses — embedded only inside the QR image
        ticketId: {
            type: String,
            required: true,
            unique: true,
            index: true,
            select: false
        },
        // Strictly hidden QR payload string
        qrToken: {
            type: String,
            required: true,
            unique: true,
            index: true,
            select: false
        },
        qrCodeImage: {
            type: String,
            required: true
        },
        isScanned: {
            type: Boolean,
            default: false,
            index: true
        },
        scannedAt: {
            type: Date,
            default: null
        },
        scannedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Staff",
            default: null,
            index: true
        },
        scannedByAdmin: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Admin",
            default: null
        },
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Staff",
            default: null,
            index: true
        },
        createdByAdmin: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Admin",
            default: null
        }
    },
    {
        timestamps: true,
        toJSON: { transform: stripHiddenSecrets },
        toObject: { transform: stripHiddenSecrets }
    }
);

module.exports = mongoose.model("Customer", customerSchema);
