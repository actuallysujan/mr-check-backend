const jwt = require("jsonwebtoken");
const Staff = require("../models/Staff");

const signStaffToken = (id) => {
    return jwt.sign(
        { id, role: "staff" },
        process.env.JWT_SECRET || "mr_check_super_secret_jwt_key_change_in_prod",
        { expiresIn: process.env.JWT_EXPIRES_IN || "30d" }
    );
};

// POST /api/staff/register — Disabled (only Admin can create staff)
const registerDisabled = (req, res) => {
    return res.status(403).json({
        success: false,
        message: "Direct staff registration is disabled. Only Admin can create staff accounts."
    });
};

// POST /api/staff/login (Public — Staff login with email & password)
const loginStaff = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: "Please provide email and password"
            });
        }

        const normalizedEmail = String(email).trim().toLowerCase();
        const staff = await Staff.findOne({ email: normalizedEmail }).select("+password");

        if (!staff || !(await staff.comparePassword(String(password)))) {
            return res.status(401).json({
                success: false,
                message: "Invalid staff email or password"
            });
        }

        const token = signStaffToken(staff._id);

        return res.status(200).json({
            success: true,
            message: "Staff login successful",
            token,
            staff: {
                id: staff._id,
                name: staff.name,
                email: staff.email,
                role: "staff"
            }
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Server error during staff login",
            error: error.message
        });
    }
};

// GET /api/staff/me (Staff only)
const getStaffMe = async (req, res) => {
    return res.status(200).json({
        success: true,
        staff: {
            id: req.staff._id,
            name: req.staff.name,
            email: req.staff.email,
            role: "staff"
        }
    });
};

module.exports = {
    registerDisabled,
    loginStaff,
    getStaffMe
};
