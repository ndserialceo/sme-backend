import mysql from 'mysql2/promise';

let pool;

export async function initDb() {
  pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '3306'),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'sme_pwa',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
  });

  await pool.query(`CREATE DATABASE IF NOT EXISTS \`${process.env.DB_NAME || 'sme_pwa'}\``);
  await pool.query(`USE \`${process.env.DB_NAME || 'sme_pwa'}\``);

  return pool;
}

export function getPool() {
  if (!pool) throw new Error('Database not initialized');
  return pool;
}

export async function query(sql, params) {
  const [rows] = await getPool().execute(sql, params);
  return rows;
}

export async function queryOne(sql, params) {
  const rows = await query(sql, params);
  return rows[0] || null;
}
