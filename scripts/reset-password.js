const { Pool } = require('pg');
require('dotenv').config({ path: './.env.local' });
const crypto = require('crypto');

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const PG_CONN = process.env.DATABASE_URL || process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL || process.env.POSTGRES_PRISMA_URL;


}

const targetEmail = 'admin@labadmin.com';
const newPassword = '123456';
const hashed = hashPassword(newPassword);

async function run() {
  try {
    const res = await pool.query('UPDATE public.users SET password = $1 WHERE LOWER(email) = LOWER($2)', [hashed, targetEmail]);
    console.log(`✅ Senha alterada com sucesso para ${targetEmail}: ${res.rowCount} linha(s) afetada(s)`);

    // Verificar login diretamente com a API do servidor
    const loginRes = await fetch('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: targetEmail, password: newPassword })
    });
    const loginData = await loginRes.json();
    console.log('🧪 Teste de autenticação via /api/auth/login:', loginRes.status, loginData.user ? '✅ Sucesso (User: ' + loginData.user.name + ', Role: ' + loginData.user.role + ')' : loginData);
  } catch (err) {
    console.error('❌ Erro:', err);
  } finally {
    await pool.end();
  }
}

run();
