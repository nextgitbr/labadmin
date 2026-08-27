process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
require('dotenv').config({ path: './.env.local' });

const BASE_URL = 'http://localhost:3000';

const results = {
  total: 0,
  passed: 0,
  failed: 0,
  tests: []
};

async function test(name, fn) {
  results.total++;
  const start = Date.now();
  try {
    const details = await fn();
    const duration = Date.now() - start;
    results.passed++;
    results.tests.push({ name, status: 'PASS', duration: `${duration}ms`, details });
    console.log(`✅ [PASS] ${name} (${duration}ms) ${details ? '→ ' + details : ''}`);
  } catch (err) {
    const duration = Date.now() - start;
    results.failed++;
    results.tests.push({ name, status: 'FAIL', duration: `${duration}ms`, error: err.message });
    console.error(`❌ [FAIL] ${name} (${duration}ms) - ${err.message}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message || 'Assertion failed');
}

async function runSuite() {
  console.log('====================================================');
  console.log('🔬 INICIANDO BATERIA DE TESTES DE QA - LABADMIN API');
  console.log('====================================================\n');

  let authToken = '';
  let authHeaders = {};
  let testUserId = null;
  let testOrderId = null;

  // --- 1. AUTENTICAÇÃO E PIN ---
  await test('Auth: Login com credenciais válidas (admin@labadmin.com)', async () => {
    const res = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@labadmin.com', password: '123456' })
    });
    assert(res.status === 200, `Esperado 200, recebido ${res.status}`);
    const data = await res.json();
    assert(data.token, 'Token JWT ausente na resposta');
    assert(data.user && data.user.email === 'admin@labadmin.com', 'Dados de usuário incorretos');
    authToken = data.token;
    authHeaders = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${authToken}`,
      'Cookie': `token=${authToken}; auth-token=${authToken}`
    };
    return `Usuário: ${data.user.name}, Role: ${data.user.role}`;
  });

  await test('Auth: Login com senha incorreta', async () => {
    const res = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@labadmin.com', password: 'wrongpassword' })
    });
    assert(res.status === 401, `Esperado 401, recebido ${res.status}`);
    return 'Rejeição 401 OK';
  });

  await test('Auth: Login com usuário inexistente', async () => {
    const res = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'naoexiste@labadmin.com', password: '123' })
    });
    assert(res.status === 401, `Esperado 401, recebido ${res.status}`);
    return 'Rejeição 401 OK';
  });

  await test('PIN: Validação com PIN correto (1234)', async () => {
    const res = await fetch(`${BASE_URL}/api/user/validate-pin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@labadmin.com', pin: '1234' })
    });
    assert(res.status === 200, `Esperado 200, recebido ${res.status}`);
    const data = await res.json();
    assert(data.valid === true, 'PIN deveria ser válido');
    return 'PIN Validado com Sucesso';
  });

  await test('PIN: Validação com PIN incorreto (9999)', async () => {
    const res = await fetch(`${BASE_URL}/api/user/validate-pin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@labadmin.com', pin: '9999' })
    });
    assert(res.status === 401, `Esperado 401, recebido ${res.status}`);
    return 'Rejeição 401 OK';
  });

  // --- 2. USUÁRIOS E PERMISSÕES ---
  await test('Users: Listar usuários (GET /api/users)', async () => {
    const res = await fetch(`${BASE_URL}/api/users`, { headers: authHeaders });
    assert(res.status === 200, `Esperado 200, recebido ${res.status}`);
    const data = await res.json();
    const list = data.users || (Array.isArray(data) ? data : []);
    assert(list.length > 0, 'Nenhum usuário retornado');
    return `Total de usuários: ${list.length}`;
  });

  await test('Roles: Obter perfis de acesso (GET /api/roles)', async () => {
    const res = await fetch(`${BASE_URL}/api/roles`, { headers: authHeaders });
    assert(res.status === 200, `Esperado 200, recebido ${res.status}`);
    const data = await res.json();
    const list = data.roles || (Array.isArray(data) ? data : []);
    return `Roles disponíveis: ${list.length}`;
  });

  await test('Permissions: Obter matriz de permissões (GET /api/permissions)', async () => {
    const res = await fetch(`${BASE_URL}/api/permissions`, { headers: authHeaders });
    assert(res.status === 200, `Esperado 200, recebido ${res.status}`);
    const data = await res.json();
    assert(data, 'Matriz de permissões vazia');
    return 'Matriz RBAC Carregada';
  });

  await test('Users: Criar usuário de teste (POST /api/users)', async () => {
    const testEmail = `qa_test_${Date.now()}@labadmin.com`;
    const res = await fetch(`${BASE_URL}/api/users`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        firstName: 'QA',
        lastName: 'Tester',
        email: testEmail,
        password: 'password123',
        role: 'technician',
        phone: '+351912345678',
        company: 'QA Dental Lab',
        securityPin: '4321'
      })
    });
    assert(res.status === 200 || res.status === 201, `Esperado 200/201, recebido ${res.status}`);
    const data = await res.json();
    const created = data.user || data;
    assert(created.id, 'ID do usuário criado não retornado');
    testUserId = created.id;
    return `Criado ID: ${testUserId} (${testEmail})`;
  });

  // --- 3. PRODUTOS E CATÁLOGO ---
  await test('Products: Listar produtos do catálogo (GET /api/products)', async () => {
    const res = await fetch(`${BASE_URL}/api/products`, { headers: authHeaders });
    assert(res.status === 200, `Esperado 200, recebido ${res.status}`);
    const data = await res.json();
    const list = Array.isArray(data) ? data : data.products;
    assert(list && list.length > 0, 'Catálogo de produtos vazio');
    return `Total de produtos: ${list.length}`;
  });

  await test('Product Categories: Listar categorias (GET /api/product-categories)', async () => {
    const res = await fetch(`${BASE_URL}/api/product-categories`, { headers: authHeaders });
    assert(res.status === 200, `Esperado 200, recebido ${res.status}`);
    const data = await res.json();
    const list = Array.isArray(data) ? data : data.categories;
    assert(list && list.length > 0, 'Categorias vazias');
    return `Categorias: ${list.length}`;
  });

  // --- 4. PEDIDOS E ODONTOGRAMA ---
  await test('Orders: Listar pedidos (GET /api/orders)', async () => {
    const res = await fetch(`${BASE_URL}/api/orders`, { headers: authHeaders });
    assert(res.status === 200, `Esperado 200, recebido ${res.status}`);
    const data = await res.json();
    const list = Array.isArray(data) ? data : (data.orders || []);
    return `Total de pedidos existentes: ${list.length}`;
  });

  await test('Orders: Criar novo pedido completo com odontograma (POST /api/orders)', async () => {
    const payload = {
      patientName: 'Paciente Teste QA',
      workType: 'Coroa Zircônia',
      selectedMaterial: 'Zircônia Multilayer',
      selectedVitaShade: 'A2',
      selectedTeeth: ['11', '12', '21'],
      toothConstructions: {
        '11': { type: 'coroa', material: 'Zircônia', shade: 'A2' },
        '12': { type: 'coroa', material: 'Zircônia', shade: 'A2' },
        '21': { type: 'faceta', material: 'Zircônia', shade: 'A2' }
      },
      priority: 'high',
      notes: 'Pedido de teste gerado pelo sistema de QA',
      createdBy: 1
    };
    const res = await fetch(`${BASE_URL}/api/orders`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify(payload)
    });
    assert(res.status === 200 || res.status === 201, `Esperado 200/201, recebido ${res.status}`);
    const data = await res.json();
    const order = data.order || data;
    assert(order && (order.id || order._id), 'ID do pedido criado não retornado');
    testOrderId = order.id || order._id;
    return `Pedido criado ID: ${testOrderId}, Número: ${order.order_number || order.orderNumber || testOrderId}`;
  });

  if (testOrderId) {
    await test(`Orders: Obter detalhes do pedido (GET /api/orders/${testOrderId})`, async () => {
      const res = await fetch(`${BASE_URL}/api/orders/${testOrderId}`, { headers: authHeaders });
      assert(res.status === 200, `Esperado 200, recebido ${res.status}`);
      const data = await res.json();
      assert(data.patient_name === 'Paciente Teste QA' || data.patientName === 'Paciente Teste QA', 'Dados do pedido não correspondem');
      return 'Dados do Pedido Íntegros';
    });

    await test(`Orders: Adicionar comentário no pedido (POST /api/orders/${testOrderId}/comments)`, async () => {
      const res = await fetch(`${BASE_URL}/api/orders/${testOrderId}/comments`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          authorId: 1,
          authorName: 'Renato Xavier (Admin)',
          authorRole: 'administrator',
          comment: 'Comentário de teste do QA.',
          isInternal: false
        })
      });
      assert(res.status === 200 || res.status === 201, `Esperado 200/201, recebido ${res.status}`);
      return 'Comentário Registrado';
    });
  }

  // --- 5. PRODUÇÃO E KANBAN ---
  await test('Production Stages: Obter etapas da esteira (GET /api/production/stages)', async () => {
    const res = await fetch(`${BASE_URL}/api/production/stages`, { headers: authHeaders });
    assert(res.status === 200, `Esperado 200, recebido ${res.status}`);
    const data = await res.json();
    const list = Array.isArray(data) ? data : data.stages;
    assert(list && list.length > 0, 'Etapas de produção vazias');
    return `Etapas ativas: ${list.length} (${list.map(s => s.nome || s.name).join(', ')})`;
  });

  await test('Production: Listar fluxo de produção (GET /api/production)', async () => {
    const res = await fetch(`${BASE_URL}/api/production`, { headers: authHeaders });
    assert(res.status === 200, `Esperado 200, recebido ${res.status}`);
    const data = await res.json();
    const list = Array.isArray(data) ? data : (data.items || data.production || []);
    return `Itens em produção: ${list.length}`;
  });

  // --- 6. CONFIGURAÇÕES E SISTEMA ---
  await test('Settings: Obter configurações gerais da aplicação (GET /api/settings/app)', async () => {
    const res = await fetch(`${BASE_URL}/api/settings/app`, { headers: authHeaders });
    assert(res.status === 200, `Esperado 200, recebido ${res.status}`);
    const data = await res.json();
    assert(data.appName || data.app_name || data.settings, 'Configurações de app não retornadas');
    return `App: ${data.appName || data.app_name || 'LabAdmin'}`;
  });

  await test('Notice Settings: Obter barra de aviso (GET /api/settings/notice)', async () => {
    const res = await fetch(`${BASE_URL}/api/settings/notice`, { headers: authHeaders });
    assert(res.status === 200, `Esperado 200, recebido ${res.status}`);
    return 'Banner Config Retornado';
  });

  await test('System: Build status (GET /api/system/build)', async () => {
    const res = await fetch(`${BASE_URL}/api/system/build`, { headers: authHeaders });
    assert(res.status === 200, `Esperado 200, recebido ${res.status}`);
    const data = await res.json();
    return `Ambiente: ${data.environment || 'development'}, Node: ${process.version}`;
  });

  await test('System: Monitor de Erros (GET /api/system/errors)', async () => {
    const res = await fetch(`${BASE_URL}/api/system/errors`, { headers: authHeaders });
    assert(res.status === 200, `Esperado 200, recebido ${res.status}`);
    const data = await res.json();
    const list = Array.isArray(data) ? data : (data.errors || []);
    return `Erros registrados no log: ${list.length}`;
  });

  await test('System: Usuários Ativos (GET /api/system/active-users)', async () => {
    const res = await fetch(`${BASE_URL}/api/system/active-users`, { headers: authHeaders });
    assert(res.status === 200, `Esperado 200, recebido ${res.status}`);
    const data = await res.json();
    return `Usuários ativos: ${data.activeCount ?? 0}`;
  });

  // --- LIMPEZA DE DADOS DE TESTE ---
  if (testUserId || testOrderId) {
    const { Pool } = require('pg');
    const pool = new Pool({ connectionString: process.env.POSTGRES_URL, ssl: { rejectUnauthorized: false } });
    try {
      if (testOrderId) {
        await pool.query('DELETE FROM public.order_comments WHERE order_id = $1', [testOrderId]);
        await pool.query('DELETE FROM public.production WHERE order_id = $1', [testOrderId]);
        await pool.query('DELETE FROM public.orders WHERE id = $1', [testOrderId]);
        console.log(`🧹 Limpeza: Pedido de teste ID ${testOrderId} removido.`);
      }
      if (testUserId) {
        await pool.query('DELETE FROM public.users WHERE id = $1', [testUserId]);
        console.log(`🧹 Limpeza: Usuário de teste ID ${testUserId} removido.`);
      }
      await pool.end();
    } catch(e) {
      console.error('Erro na limpeza:', e.message);
      await pool.end().catch(()=>{});
    }
  }

  console.log('\n====================================================');
  console.log(`📊 RESUMO DOS TESTES: ${results.passed}/${results.total} PASSARAM (${results.failed} FALHAS)`);
  console.log('====================================================');

  return results;
}

runSuite().catch(console.error);
