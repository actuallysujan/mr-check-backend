const express = require("express");
const { registerDisabled, loginStaff, getStaffMe } = require("../controllers/staffController");
const { protectStaff } = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/register", registerDisabled);
router.post("/login", loginStaff);
router.get("/me", protectStaff, getStaffMe);

module.exports = router;
