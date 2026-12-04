// User model: every SQL query that touches the users table.
// All queries use "?" placeholders (prepared statements), so user input
// is never pasted into the SQL text. This prevents SQL injection.
const { pool } = require('../config/db');

// Columns that are safe to send to the browser (no password hash)
const SAFE_FIELDS = 'id, name, email, role, address, is_active AS isActive, created_at AS createdAt';

// MySQL returns TINYINT(1) as 0/1. Turn it into true/false for the JSON.
const withActiveFlag = (row) => (row ? { ...row, isActive: Boolean(row.isActive) } : null);

const createUser = async ({ name, email, passwordHash }) => {
  const [result] = await pool.execute(
    'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
    [name, email, passwordHash, 'user'] // new accounts are never admins
  );
  return result.insertId;
};

// Includes password_hash: only used to check a password, never sent to the browser
const findByEmailWithPassword = async (email) => {
  const [rows] = await pool.execute('SELECT * FROM users WHERE email = ?', [email]);
  return rows[0] || null;
};

const findByIdWithPassword = async (id) => {
  const [rows] = await pool.execute('SELECT * FROM users WHERE id = ?', [id]);
  return rows[0] || null;
};

const findById = async (id) => {
  const [rows] = await pool.execute(`SELECT ${SAFE_FIELDS} FROM users WHERE id = ?`, [id]);
  return withActiveFlag(rows[0]);
};

const updateDetails = async (id, { name, email, address }) => {
  await pool.execute(
    'UPDATE users SET name = ?, email = ?, address = ? WHERE id = ?',
    [name, email, address, id]
  );
};

const updatePassword = async (id, passwordHash) => {
  await pool.execute('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, id]);
};

// ----- Account status (used on every logged-in request) -----

// True only if the account exists AND is active. A deleted or deactivated
// account counts as "not active", so its old login token stops working.
const isActive = async (id) => {
  const [rows] = await pool.execute('SELECT is_active FROM users WHERE id = ?', [id]);
  return rows.length === 1 && rows[0].is_active === 1;
};

// ----- Admin: manage customers -----

// All customers (not admins) with how many orders each has placed
const findCustomers = async () => {
  const [rows] = await pool.execute(
    `SELECT u.id, u.name, u.email, u.is_active AS isActive, u.created_at AS createdAt,
            COUNT(o.id) AS orderCount
     FROM users u
     LEFT JOIN orders o ON o.user_id = u.id
     WHERE u.role = 'user'
     GROUP BY u.id
     ORDER BY u.created_at DESC, u.id DESC`
  );
  return rows.map(withActiveFlag);
};

// One customer. Returns null for admins, so admin accounts can't be managed here.
const findCustomerById = async (id) => {
  const [rows] = await pool.execute(
    `SELECT ${SAFE_FIELDS} FROM users WHERE id = ? AND role = 'user'`,
    [id]
  );
  return withActiveFlag(rows[0]);
};

// Activates or deactivates a customer. "AND role = 'user'" means an admin
// account can never be deactivated (so the admin can't lock themselves out).
// Returns 0 if no customer has this id.
const setActive = async (id, active) => {
  const [result] = await pool.execute(
    "UPDATE users SET is_active = ? WHERE id = ? AND role = 'user'",
    [active ? 1 : 0, id]
  );
  return result.affectedRows;
};

module.exports = {
  createUser,
  findByEmailWithPassword,
  findByIdWithPassword,
  findById,
  updateDetails,
  updatePassword,
  isActive,
  findCustomers,
  findCustomerById,
  setActive,
};
