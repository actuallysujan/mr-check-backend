const jwt = require("jsonwebtoken");
const Staff = require("../models/Staff");

const protect = async (req, res, next) => {
    try {
        let token;

        if (
            req.headers.authorization &&
            req.headers.authorization.startsWith("Bearer ")
        ) {
            token = req.headers.authorization.split(" ")[1];
        }

        if (!token) {
            return res.status(401).json({
                success: false,
                message: "Not authorized, token missing"
            });
        }

        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET || "mr_check_super_secret_jwt_key_change_in_prod"
        );

        const staff = await Staff.findById(decoded.id);
        if (!staff) {
            return res.status(401).json({
                success: false,
                message: "Not authorized, staff account not found"
            });
        }

        req.staff = staff;
        next();
    } catch (error) {
        return res.status(401).json({
            success: false,
            message: "Not authorized, invalid or expired token"
        });
    }
};

module.exports = { protect };
