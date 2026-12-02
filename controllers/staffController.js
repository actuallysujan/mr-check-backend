const jwt = require("jsonwebtoken");
const Staff = require("../models/Staff");

const signToken = (id) => {
    return jwt.sign(
        { id },
        process.env.JWT_SECRET || "mr_check_super_secret_jwt_key_change_in_prod",
        { expiresIn: process.env.JWT_EXPIRES_IN || "30d" }
    );
};

// POST /api/staff/register (Public - direct staff signup, no admin required)
const registerStaff = async (req, res) => {
    try {
        const { name, email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: "Email and password are required"
            });
        }

        if (String(password).length < 6) {
            return res.status(400).json({
                success: false,
                message: "Password must be at least 6 characters"
            });
        }

        const normalizedEmail = String(email).trim().toLowerCase();
        const existingStaff = await Staff.findOne({ email: normalizedEmail });

        if (existingStaff) {
            return res.status(409).json({
                success: false,
                message: "Staff with this email already exists"
            });
        }

        const displayName =
            name && String(name).trim()
                ? String(name).trim()
                : normalizedEmail.split("@")[0];

        const staff = await Staff.create({
            name: displayName,
            email: normalizedEmail,
            password: String(password)
        });

        const token = signToken(staff._id);

        return res.status(201).json({
            success: true,
            message: "Staff registered successfully",
            token,
            staff: {
                id: staff._id,
                name: staff.name,
                email: staff.email
            }
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to register staff",
            error: error.message
        });
    }
};

// POST /api/staff/login (Public - staff login with email & password)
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
                message: "Invalid email or password"
            });
        }

        const token = signToken(staff._id);

        return res.status(200).json({
            success: true,
            message: "Login successful",
            token,
            staff: {
                id: staff._id,
                name: staff.name,
                email: staff.email
            }
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Server error during login",
            error: error.message
        });
    }
};

// GET /api/staff/me (Protected - get logged-in staff profile)
const getMe = async (req, res) => {
    return res.status(200).json({
        success: true,
        staff: {
            id: req.staff._id,
            name: req.staff.name,
            email: req.staff.email
        }
    });
};

module.exports = {
    registerStaff,
    loginStaff,
    getMe
};
