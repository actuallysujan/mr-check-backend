const Admin = require("../models/Admin");

const ensureDefaultAdmin = async () => {
    const email = (process.env.ADMIN_EMAIL || "admin@mrcheck.com").trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD || "admin123";
    const name = (process.env.ADMIN_NAME || "Main Admin").trim();

    const totalAdmins = await Admin.countDocuments();
    if (totalAdmins === 0) {
        await Admin.create({
            name,
            email,
            password,
            isSuperAdmin: true
        });
        console.log(`Default Main Admin seeded: ${email}`);
        return;
    }

    // Ensure at least the primary .env Admin (or oldest Admin) is marked as Main Admin (isSuperAdmin: true)
    const superAdminCount = await Admin.countDocuments({ isSuperAdmin: true });
    if (superAdminCount === 0) {
        let targetAdmin = await Admin.findOne({ email });
        if (!targetAdmin) {
            targetAdmin = await Admin.findOne().sort({ createdAt: 1 });
        }
        if (targetAdmin) {
            targetAdmin.isSuperAdmin = true;
            await targetAdmin.save();
            console.log(`Upgraded existing Admin to Main Admin: ${targetAdmin.email}`);
        }
    }
};

module.exports = ensureDefaultAdmin;
