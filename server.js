const bcrypt = require('bcryptjs');
const { app } = require('./index.js');
const { db, createTables, sampleBooks, sampleUsers } = require('./db.js');
const dotenv = require('dotenv');
dotenv.config();

const PORT = process.env.PORT || 3000;

async function startServer() {
  // The server must not start without a secret for signing login tokens
  if (!process.env.JWT_SECRET) {
    console.error('JWT_SECRET is missing in the .env file.');
    process.exitCode = 1;
    return;
  }

  try {
    // 1. Create the tables (does nothing if they already exist)
    for (const query of createTables) {
      await db.query(query);
    }
    console.log('Tables created or already exist.');

    // 2. Add the sample books if the books table is empty
    const [bookRows] = await db.query('SELECT COUNT(*) AS count FROM books');
    if (bookRows[0].count === 0) {
      await db.query(sampleBooks);
      console.log('Sample books added.');
    }

    // 3. Add the sample admin and customer if they don't exist yet
    for (const user of sampleUsers) {
      const [found] = await db.query('SELECT id FROM users WHERE email = ?', [user.email]);
      if (found.length === 0) {
        const hashedPassword = await bcrypt.hash(user.password, 10);
        await db.query(
          'INSERT INTO users (name, email, password_hash, role, address) VALUES (?, ?, ?, ?, ?)',
          [user.name, user.email, hashedPassword, user.role, user.address]
        );
        console.log(`Sample account added: ${user.email}`);
      }
    }

    app.listen(PORT, () => {
      console.log(`BookBay API is running at http://127.0.0.1:${PORT}/api/v1`);
    });
  } catch (error) {
    console.error('Error initializing the database:', error.message);
    process.exitCode = 1;
    await db.end();
  }
}

startServer();
