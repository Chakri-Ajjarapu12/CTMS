const readline = require('readline');
const { pool, closeDatabasePool } = require('../src/config/database');
const { hashPassword } = require('../src/utils/passwordUtils');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

function ask(question) {
  return new Promise((resolve) => rl.question(question, resolve));
}

async function main() {
  try {
    const name = (await ask('Administrator full name: ')).trim();
    const email = (await ask('Administrator email: ')).trim().toLowerCase();
    const password = await ask('Administrator password: ');

    if (!name || !email.includes('@') || password.length < 12) {
      throw new Error('Enter a valid name, email, and password of at least 12 characters.');
    }

    const passwordHash = await hashPassword(password);

    const result = await pool.query(
      `INSERT INTO users
        (role_id, full_name, email, password_hash,
         is_active, is_verified, account_status)
       SELECT id, $1, $2, $3, TRUE, TRUE, 'ACTIVE'
       FROM roles
       WHERE role_name = 'ADMIN'
       RETURNING id, full_name, email`,
      [name, email, passwordHash]
    );

    if (result.rowCount === 0) {
      throw new Error('ADMIN role was not found.');
    }

    console.log('\nAdministrator account created successfully.');
    console.log(result.rows[0]);
  } finally {
    rl.close();
    await closeDatabasePool();
  }
}

main().catch((error) => {
  console.error('\nAdministrator creation failed:', error.message);
  process.exitCode = 1;
});