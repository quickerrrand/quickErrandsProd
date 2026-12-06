"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppDataSource = void 0;
require("reflect-metadata");
const typeorm_1 = require("typeorm");
const path = require("path");
const dbUrl = process.env.DATABASE_URL;
const isSsl = process.env.DB_SSL === "true";
exports.AppDataSource = new typeorm_1.DataSource({
    type: "postgres",
    ...(dbUrl
        ? { url: dbUrl }
        : {
            host: process.env.DB_HOST || "localhost",
            port: parseInt(process.env.DB_PORT || "5433", 10),
            username: process.env.DB_USER || "postgres",
            password: process.env.DB_PASSWORD || "postgres",
            database: process.env.DB_NAME || "quickerrand",
        }),
    ssl: isSsl ? { rejectUnauthorized: false } : false,
    synchronize: false,
    logging: process.env.NODE_ENV === "development",
    entities: [path.join(__dirname, "../**/*.entity{.ts,.js}")],
    migrations: [path.join(__dirname, "migrations/*{.ts,.js}")],
});
//# sourceMappingURL=data-source.js.map