const express = require("express");
const { registerStaff, loginStaff, getMe } = require("../controllers/staffController");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.post("/register", registerStaff);
router.post("/login", loginStaff);
router.get("/me", protect, getMe);

module.exports = router;
