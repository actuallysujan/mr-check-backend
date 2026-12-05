const jwt = require("jsonwebtoken");
const Admin = require("../models/Admin");
const Staff = require("../models/Staff");

const extractBearerToken = (req) => {
    if (req.headers.authorization && req.headers.authorization.startsWith("Bearer ")) {
        return req.headers.authorization.split(" ")[1];
    }
    return null;
};

const verifyJwt = (token) => {
    return jwt.verify(
        token,
        process.env.JWT_SECRET || "mr_check_super_secret_jwt_key_change_in_prod"
    );
};

// Allows either authenticated Admin (Main or Regular) OR authenticated Staff
const protect = async (req, res, next) => {
    try {
        const token = extractBearerToken(req);
        if (!token) {
            return res.status(401).json({
                success: false,
                message: "Not authorized, token missing"
            });
        }

        const decoded = verifyJwt(token);
        const role = decoded.role || "staff";

        if (role === "admin" || role === "super_admin") {
            const admin = await Admin.findById(decoded.id);
            if (!admin) {
                return res.status(401).json({
                    success: false,
                    message: "Not authorized, admin account not found"
                });
            }
            req.role = "admin";
            req.isSuperAdmin = Boolean(admin.isSuperAdmin);
            req.admin = admin;
            req.user = admin;
            return next();
        }

        const staff = await Staff.findById(decoded.id);
        if (!staff) {
            return res.status(401).json({
                success: false,
                message: "Not authorized, staff account not found"
            });
        }

        req.role = "staff";
        req.isSuperAdmin = false;
        req.staff = staff;
        req.user = staff;
        return next();
    } catch (error) {
        return res.status(401).json({
            success: false,
            message: "Not authorized, invalid or expired token"
        });
    }
};

// Requires any Admin token (Main Admin or Regular Admin)
const protectAdmin = async (req, res, next) => {
    try {
        const token = extractBearerToken(req);
        if (!token) {
            return res.status(401).json({
                success: false,
                message: "Not authorized, admin token missing"
            });
        }

        const decoded = verifyJwt(token);
        if (decoded.role !== "admin" && decoded.role !== "super_admin") {
            return res.status(403).json({
                success: false,
                message: "Access denied. Admin privileges required."
            });
        }

        const admin = await Admin.findById(decoded.id);
        if (!admin) {
            return res.status(401).json({
                success: false,
                message: "Not authorized, admin account not found"
            });
        }

        req.role = "admin";
        req.isSuperAdmin = Boolean(admin.isSuperAdmin);
        req.admin = admin;
        req.user = admin;
        return next();
    } catch (error) {
        return res.status(401).json({
            success: false,
            message: "Not authorized, invalid or expired admin token"
        });
    }
};

// Strictly requires Main Admin (isSuperAdmin === true)
const protectSuperAdmin = async (req, res, next) => {
    await protectAdmin(req, res, () => {
        if (!req.admin || !req.admin.isSuperAdmin) {
            return res.status(403).json({
                success: false,
                message: "Access denied. Only Main Admin can perform this action."
            });
        }
        return next();
    });
};

// Strictly requires Staff token
const protectStaff = async (req, res, next) => {
    try {
        const token = extractBearerToken(req);
        if (!token) {
            return res.status(401).json({
                success: false,
                message: "Not authorized, staff token missing"
            });
        }

        const decoded = verifyJwt(token);
        if (decoded.role && decoded.role !== "staff") {
            return res.status(403).json({
                success: false,
                message: "Access denied. Staff token required."
            });
        }

        const staff = await Staff.findById(decoded.id);
        if (!staff) {
            return res.status(401).json({
                success: false,
                message: "Not authorized, staff account not found"
            });
        }

        req.role = "staff";
        req.isSuperAdmin = false;
        req.staff = staff;
        req.user = staff;
        return next();
    } catch (error) {
        return res.status(401).json({
            success: false,
            message: "Not authorized, invalid or expired staff token"
        });
    }
};

module.exports = {
    protect,
    protectAdmin,
    protectSuperAdmin,
    protectStaff
};
