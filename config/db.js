const dns = require("dns");
const mongoose = require("mongoose");

const connectDB = async () => {
    const uri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/mr-check";

    const options = {};
    const hasDbName = /^mongodb(?:\+srv)?:\/\/[^/]+\/[^?]+/.test(uri);
    if (!hasDbName) {
        options.dbName = process.env.MONGO_DB_NAME || "mr-check";
    }

    try {
        // On Windows, Node c-ares sometimes defaults to 127.0.0.1 and fails SRV lookups
        if (process.platform === "win32" && uri.startsWith("mongodb+srv://")) {
            const currentServers = dns.getServers();
            if (
                currentServers.length === 0 ||
                (currentServers.length === 1 &&
                    (currentServers[0] === "127.0.0.1" || currentServers[0] === "::1"))
            ) {
                dns.setServers(["8.8.8.8", "1.1.1.1"]);
            }
        }

        const conn = await mongoose.connect(uri, options);
        console.log(`MongoDB Connected: ${conn.connection.host} (DB: ${conn.connection.name})`);
    } catch (error) {
        // Fallback retry with public DNS if SRV lookup was refused in any environment
        if (uri.startsWith("mongodb+srv://") && /querySrv ECONNREFUSED/i.test(error.message)) {
            try {
                dns.setServers(["8.8.8.8", "1.1.1.1"]);
                const conn = await mongoose.connect(uri, options);
                console.log(
                    `MongoDB Connected via fallback DNS: ${conn.connection.host} (DB: ${conn.connection.name})`
                );
                return;
            } catch (retryError) {
                console.error(`MongoDB Connection Error: ${retryError.message}`);
                process.exit(1);
            }
        }

        console.error(`MongoDB Connection Error: ${error.message}`);
        process.exit(1);
    }
};

module.exports = connectDB;
