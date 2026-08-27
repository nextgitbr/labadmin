import { NextRequest, NextResponse } from 'next/server';
import { Pool } from 'pg';
import '@/lib/sslFix';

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

function mapOrderRow(row: any) {
  return {
    _id: row.external_id ? String(row.external_id) : String(row.id),
    id: row.id,
    orderNumber: row.order_number,
    patientName: row.patient_name,
    workType: row.work_type,
    selectedMaterial: row.selected_material,
    selectedVitaShade: row.selected_vita_shade,
    toothConstructions: row.tooth_constructions || {},
    selectedTeeth: row.selected_teeth || [],
    uploadedFiles: row.uploaded_files || [],
    caseObservations: row.case_observations,
    status: row.status,
    priority: row.priority,
    estimatedDelivery: row.estimated_delivery,
    actualDelivery: row.actual_delivery,
    createdBy: row.created_by,
    assignedTo: row.assigned_to,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    isActive: row.is_active !== false,
  };
}

export async function GET(req: NextRequest, context: any) {
  try {
    const params = await (context?.params || {});
    const id = params?.id;
    if (!id) return NextResponse.json({ error: 'ID ausente' }, { status: 400 });

    let row;
    if (isNumericId(id)) {
      const res = await pool.query(
        `select * from public.orders where id = $1 and coalesce(is_active, true) = true limit 1`,
        [Number(id)]
      );
      row = res.rows[0];
    } else {
      const res = await pool.query(
        `select * from public.orders where external_id = $1 and coalesce(is_active, true) = true limit 1`,
        [id]
      );
      row = res.rows[0];
    }

    if (!row) {
      return NextResponse.json({ error: 'Pedido não encontrado' }, { status: 404 });
    }

    return NextResponse.json({ success: true, order: mapOrderRow(row), ...mapOrderRow(row) });
  } catch (error: any) {
    console.error('❌ Erro ao buscar pedido por ID:', error);
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}
