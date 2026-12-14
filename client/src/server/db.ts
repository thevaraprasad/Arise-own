import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const localEnv = resolve(process.cwd(), '../server/.env');
if (existsSync(localEnv)) dotenv.config({ path: localEnv });

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
});

export async function query(sql: string, values: any[] = []) {
  const [rows] = await pool.query(sql, values);
  return rows as any;
}

export default pool;