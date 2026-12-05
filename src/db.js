const { Pool } = require('pg');
const { databaseUrl } = require('./config');

const pool = new Pool({ connectionString: databaseUrl, max: process.env.VERCEL ? 1 : 10, idleTimeoutMillis: 10000, connectionTimeoutMillis: 5000 });
pool.on('error', (error) => console.error('Unexpected PostgreSQL pool error:', error.message));

module.exports = {
  query: (text, params) => pool.query(text, params),
  close: () => pool.end()
};
