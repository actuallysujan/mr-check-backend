const Admin = require("../models/Admin");

const ensureDefaultAdmin = async () => {
    const email = (process.env.ADMIN_EMAIL || "admin@mrcheck.com").trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD || "admin123";
    const name = (process.env.ADMIN_NAME || "Main Admin").trim();

    const count = await Admin.countDocuments();
    if (count === 0) {
        await Admin.create({
            name,
            email,
            password
        });
        console.log(`Default Admin seeded: ${email}`);
    }
};

module.exports = ensureDefaultAdmin;
