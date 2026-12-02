const mongoose = require("mongoose");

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
        ticketId: {
            type: String,
            required: true,
            unique: true,
            index: true
        },
        qrToken: {
            type: String,
            required: true,
            unique: true,
            index: true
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
            default: null
        },
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Staff",
            default: null
        }
    },
    { timestamps: true }
);

module.exports = mongoose.model("Customer", customerSchema);
