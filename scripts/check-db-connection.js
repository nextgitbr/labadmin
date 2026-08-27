const fs = require('fs');
const dotenv = require('dotenv');
const { Pool } = require('pg');

async function testUrl(name, rawConnStr) {
  console.log(`\n========================================`);
  console.log(`🔍 Testando: ${name}`);
  
  // Clean connection string if sslmode query param is causing certificate enforcement in pg
  const cleanConnStr = rawConnStr.trim();
  const masked = cleanConnStr.replace(/:([^:@]+)@/, ':****@');
  console.log(`🎯 URL: ${masked}`);

  // Test 1: with direct Pool options
  const pool = new Pool({
    connectionString: cleanConnStr,
    ssl: {
      rejectUnauthorized: false
    },
    connectionTimeoutMillis: 10000
  });

  try {
    const client = await pool.connect();
    const res = await client.query('SELECT NOW() as now, version() as ver');
    console.log('✅ CONEXÃO BEM-SUCEDIDA!');
    console.log(`🕒 Timestamp no banco: ${res.rows[0].now}`);
    console.log(`🐘 Versão: ${res.rows[0].ver.split('\n')[0]}`);
    
    const tables = await client.query("SELECT count(*) as count FROM information_schema.tables WHERE table_schema='public'");
    console.log(`📋 Total de tabelas públicas: ${tables.rows[0].count}`);

    const keyTables = ['users', 'orders', 'production', 'products', 'settings_app'];
    console.log('📊 Contagem de registros:');
    for (const t of keyTables) {
      try {
        const c = await client.query(`SELECT count(*) as count FROM "${t}"`);
        console.log(`   - ${t}: ${c.rows[0].count} linhas`);
      } catch (err) {
        console.log(`   - ${t}: erro/inexistente (${err.message})`);
      }
    }

    client.release();
    await pool.end();
    return true;
  } catch (err) {
    console.error(`❌ FALHA: ${err.message}`);
    await pool.end().catch(() => {});
    return false;
  }
}

async function main() {
  const localEnv = fs.existsSync('.env.local') ? dotenv.parse(fs.readFileSync('.env.local', 'utf8')) : {};
  const vercelEnv = fs.existsSync('.env.vercel') ? dotenv.parse(fs.readFileSync('.env.vercel', 'utf8')) : {};

  // Let's test with NODE_TLS_REJECT_UNAUTHORIZED = '0' to see if it bypasses Node TLS chain verification for Supabase pooler
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

  console.log('=== TESTE DE CONEXÃO (com bypass SSL TLS ativo) ===');

  if (vercelEnv.POSTGRES_URL) {
    await testUrl('.env.vercel: POSTGRES_URL (Pooler 6543)', vercelEnv.POSTGRES_URL);
  }

  if (vercelEnv.POSTGRES_URL_NON_POOLING) {
    await testUrl('.env.vercel: POSTGRES_URL_NON_POOLING (Pooler 5432)', vercelEnv.POSTGRES_URL_NON_POOLING);
  }

  if (localEnv.DATABASE_URL || localEnv.POSTGRES_URL) {
    await testUrl('.env.local: POSTGRES_URL', localEnv.DATABASE_URL || localEnv.POSTGRES_URL);
  }
}

main();
