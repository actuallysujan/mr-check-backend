const mongoose = require("mongoose");

const stripInternalFields = (doc, ret) => {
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
            required: [true, "Customer or group name is required"],
            trim: true
        },
        customerId: {
            type: String,
            required: true,
            unique: true,
            index: true
        },
        tier: {
            type: String,
            enum: ["Silver", "VIP"],
            default: "Silver",
            index: true
        },
        category: {
            type: String,
            enum: [
                "Silver Stag",
                "Silver Couple",
                "Silver Bulk",
                "VIP Stag",
                "VIP Couple",
                "VIP Bulk",
                // Legacy values kept valid for backwards compatibility with older passes
                "VIP",
                "Couple",
                "Stag"
            ],
            required: [true, "Ticket category is required"],
            index: true
        },
        passType: {
            type: String,
            enum: ["single", "bulk"],
            default: "single",
            index: true
        },
        totalEntries: {
            type: Number,
            required: true,
            default: 1,
            min: [1, "Total entries must be at least 1"]
        },
        members: {
            type: [String],
            default: []
        },
        ticketId: {
            type: String,
            required: true,
            unique: true,
            index: true,
            select: false
        },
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
        toJSON: { transform: stripInternalFields },
        toObject: { transform: stripInternalFields }
    }
);

module.exports = mongoose.model("Customer", customerSchema);
