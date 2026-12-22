import "reflect-metadata";
import { DataSource } from "typeorm";
import * as path from "path";
import { databaseSsl } from "./tls";

const dbUrl = process.env.DATABASE_URL;

export const AppDataSource = new DataSource({
  type: "postgres",
  ...(dbUrl
    ? { url: dbUrl }
    : {
        host: process.env.DB_HOST || "localhost",
        port: parseInt(process.env.DB_PORT || "5432", 10),
        username: process.env.DB_USER || "postgres",
        password: process.env.DB_PASSWORD || "postgres",
        database: process.env.DB_NAME || "quickerrand",
      }),
  ssl: databaseSsl(process.env.DB_SSL, process.env.DB_SSL_CA),
  synchronize: false,
  logging: process.env.NODE_ENV === "development",
  entities: [path.join(__dirname, "../**/*.entity{.ts,.js}")],
  migrations: [path.join(__dirname, "migrations/*{.ts,.js}")],
});
