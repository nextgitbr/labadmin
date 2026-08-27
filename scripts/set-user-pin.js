const { Pool } = require('pg');
require('dotenv').config({ path: './.env.local' });
const crypto = require('crypto');

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const PG_CONN = process.env.DATABASE_URL || process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL || process.env.POSTGRES_PRISMA_URL;
const ENCRYPTION_KEY = process.env.NEXTAUTH_SECRET || 'fallback-key-for-development';
const ALGORITHM = 'aes-256-gcm';

function getEncryptionKey() {
  return crypto.createHash('sha256').update(ENCRYPTION_KEY).digest();
}

function encrypt(text) {
  const iv = crypto.randomBytes(16);
  const key = getEncryptionKey();
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
}

async function setPin(email, pin) {
  const pool = new Pool({
    connectionString: PG_CONN,
    ssl: { rejectUnauthorized: false }
  });

  try {
    const encryptedPin = encrypt(pin);
    const res = await pool.query(
      'UPDATE public.users SET security_pin = $1, updated_at = NOW() WHERE LOWER(email) = LOWER($2) RETURNING id, email, role',
      [encryptedPin, email]
    );

    if (res.rowCount === 0) {
      console.log('❌ Usuário não encontrado:', email);
    } else {
      console.log(`✅ PIN (${pin}) configurado com sucesso para ${email}!`);
      console.log(res.rows[0]);
    }
  } catch (err) {
    console.error('❌ Erro ao configurar PIN:', err.message);
  } finally {
    await pool.end();
  }
}

const targetEmail = process.argv[2] || 'admin@labadmin.com';
const targetPin = process.argv[3] || '1234';

setPin(targetEmail, targetPin);
