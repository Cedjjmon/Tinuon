import mysql, { RowDataPacket } from "mysql2/promise";
import { env } from "../config/env";

export const pool = mysql.createPool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  namedPlaceholders: false,
});

interface VersionRow extends RowDataPacket {
  version: string;
  server_time: string;
}

interface CountRow extends RowDataPacket {
  table_count: number;
}

/**
 * Verifies MySQL connectivity using parameterized queries only.
 */
export async function checkDatabaseHealth(): Promise<{
  connected: boolean;
  database: string;
  version: string;
  serverTime: string;
  tableCount: number;
}> {
  const [versionRows] = await pool.execute<VersionRow[]>(
    "SELECT VERSION() AS version, DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s') AS server_time"
  );

  const [tableRows] = await pool.execute<CountRow[]>(
    "SELECT COUNT(*) AS table_count FROM information_schema.tables WHERE table_schema = ?",
    [env.DB_NAME]
  );

  return {
    connected: true,
    database: env.DB_NAME,
    version: versionRows[0]?.version ?? "unknown",
    serverTime: versionRows[0]?.server_time ?? "unknown",
    tableCount: Number(tableRows[0]?.table_count ?? 0),
  };
}
