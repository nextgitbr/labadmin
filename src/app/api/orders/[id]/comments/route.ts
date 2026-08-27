import { NextRequest, NextResponse } from 'next/server';
import { Pool } from 'pg';
import '@/lib/sslFix';

// Postgres pool (Supabase/PG) com fallbacks de conexão
const PG_CONN = process.env.PG_URI || 
                process.env.DATABASE_URL || 
                process.env.POSTGRES_URL || 
                process.env.POSTGRES_PRISMA_URL || 
                process.env.POSTGRES_URL_NON_POOLING;

const pool = new Pool({
  connectionString: PG_CONN,
  ssl: /supabase\.(co|com)/.test(PG_CONN || '') || /sslmode=require/i.test(PG_CONN || '') ? { rejectUnauthorized: false } : undefined,
});

function isNumericId(val: string | null): boolean {
  if (!val) return false;
  return /^\d+$/.test(val);
}

async function getOrderRowById(id: string) {
  try {
    if (isNumericId(id)) {
      const res = await pool.query(`select * from public.orders where id = $1 and coalesce(is_active, true) = true limit 1`, [Number(id)]);
      return res.rows[0];
    } else {
      const res = await pool.query(`select * from public.orders where external_id = $1 and coalesce(is_active, true) = true limit 1`, [id]);
      return res.rows[0];
    }
  } catch (error) {
    console.error('❌ Erro ao buscar pedido:', error);
    throw error;
  }
}

// --- Helpers de Notificações ---
type NotifyType = 'comment_added' | 'status_changed' | 'order_updated' | 'order_assigned' | 'system' | 'order_created';
async function notifyUser(userId: string, type: NotifyType, title: string, message: string, data?: any) {
  try {
    const nowIso = new Date().toISOString();
    const payload = {
      userId: String(userId),
      type,
      title,
      message,
      data: data ?? {},
      isRead: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    await pool.query(`insert into public.notifications (data) values ($1)`, [JSON.stringify(payload)]);
  } catch (e) {
    console.error('⚠️ Falha ao inserir notificação (comentário):', e);
  }
}

async function getTeamUsers() {
  try {
    const roles = ['administrator', 'admin', 'manager', 'tecnico', 'atendente'];
    const { rows } = await pool.query(
      `select id, email from public.users where role = any($1::text[]) and coalesce(is_active, true) = true and coalesce(active::boolean, true) = true`,
      [roles]
    );
    return rows.map((r: any) => ({ id: String(r.id), email: String(r.email || '') }));
  } catch (error) {
    console.error('❌ Erro ao buscar usuários da equipe:', error);
    return [];
  }
}

// GET /api/orders/[id]/comments - listar comentários do pedido
export async function GET(
  req: NextRequest,
  context: any
) {
  try {
    const params = await (context?.params || {});
    const id = params?.id;
    if (!id) {
      return NextResponse.json({ error: 'ID do pedido é obrigatório' }, { status: 400 });
    }

    const order = await getOrderRowById(id);
    if (!order) {
      return NextResponse.json({ error: 'Pedido não encontrado' }, { status: 404 });
    }

    const { rows } = await pool.query(
      `SELECT * FROM public.order_comments WHERE order_id = $1 ORDER BY created_at ASC`,
      [Number(order.id)]
    );

    return NextResponse.json({ success: true, comments: rows });
  } catch (error: any) {
    console.error('❌ Erro ao listar comentários (PG):', error);
    return NextResponse.json({ error: 'Erro interno ao listar comentários' }, { status: 500 });
  }
}

// POST /api/orders/[id]/comments - adicionar comentário
export async function POST(
  req: NextRequest,
  context: any
) {
  try {
    const params = await (context?.params || {});
    const id = params?.id;
    if (!id) {
      return NextResponse.json({ error: 'ID do pedido é obrigatório' }, { status: 400 });
    }

    let message = '';
    let userName = 'Usuário';
    let userRole = 'user';
    let isInternal = false;
    let attachments: any[] = [];

    const contentType = req.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data') || contentType.includes('application/x-www-form-urlencoded')) {
      const formData = await req.formData();
      message = String(formData.get('message') || '').trim();
      userName = String(formData.get('userName') || 'Usuário');
      userRole = String(formData.get('userRole') || 'user');
      isInternal = formData.get('isInternal') === 'true';

      const uploadedJson = formData.get('uploaded');
      if (uploadedJson && typeof uploadedJson === 'string') {
        try {
          const arr = JSON.parse(uploadedJson);
          if (Array.isArray(arr)) attachments = arr;
        } catch {}
      }
      if (attachments.length === 0) {
        const files = formData.getAll('files') as File[];
        for (const file of files) {
          if (file && typeof file.size === 'number' && file.size > 0) {
            attachments.push({ name: file.name, size: file.size, type: file.type });
          }
        }
      }
    } else {
      // JSON body
      const json = await req.json().catch(() => ({}));
      message = String(json.comment || json.message || '').trim();
      userName = String(json.authorName || json.userName || 'Usuário');
      userRole = String(json.authorRole || json.userRole || 'user');
      isInternal = Boolean(json.isInternal);
      attachments = Array.isArray(json.attachments) ? json.attachments : [];
    }

    if (!message) {
      return NextResponse.json({ error: 'Mensagem é obrigatória' }, { status: 400 });
    }

    const order = await getOrderRowById(id);
    if (!order) {
      return NextResponse.json({ error: 'Pedido não encontrado' }, { status: 404 });
    }

    const orderIdNum = Number(order.id);
    const nowIso = new Date().toISOString();

    const newComment = {
      order_id: orderIdNum,
      user_name: userName,
      user_role: userRole,
      message,
      attachments,
      is_internal: isInternal,
      created_at: nowIso,
    };

    await pool.query(
      `insert into public.order_comments (order_id, user_id, user_name, user_role, message, attachments, is_internal, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        orderIdNum,
        null,
        userName,
        userRole,
        message,
        JSON.stringify(attachments),
        isInternal,
        new Date(nowIso),
      ]
    );

    // Atualizar updated_at do pedido
    await pool.query(`update public.orders set updated_at = now() where id = $1`, [orderIdNum]);

    // Notificações
    try {
      const orderNumber = order.order_number as string;
      const title = `Novo comentário no pedido ${orderNumber}`;
      const notifyMsg = `${userName}: ${message}`;
      const dataPayload = { orderId: String(order.external_id || order.id), orderNumber };

      const teamRoles = ['administrator', 'admin', 'manager', 'tecnico', 'atendente'];
      const isTeamMember = teamRoles.includes((userRole || '').toLowerCase());

      if (isTeamMember) {
        if (order.created_by) await notifyUser(String(order.created_by), 'comment_added', title, notifyMsg, dataPayload);
        if (order.assigned_to) await notifyUser(String(order.assigned_to), 'comment_added', title, notifyMsg, dataPayload);
      } else {
        const team = await getTeamUsers();
        for (const u of team) {
          await notifyUser(String(u.id), 'comment_added', title, notifyMsg, dataPayload);
        }
      }
    } catch (e) {
      console.error('⚠️ Falha no disparo de notificações:', e);
    }

    return NextResponse.json({ success: true, comment: newComment });
  } catch (error: any) {
    console.error('❌ Erro ao adicionar comentário (PG):', error);
    return NextResponse.json({ 
      error: 'Erro interno do servidor', 
      details: error?.message || 'Erro desconhecido'
    }, { status: 500 });
  }
}
