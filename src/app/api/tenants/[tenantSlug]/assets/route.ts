import { NextResponse } from 'next/server';
import { db } from '@/lib/db/store';
import { SupabaseStore } from '@/lib/db/supabaseStore';
import { CompanyAsset } from '@/lib/types';

export const dynamic = 'force-dynamic';
const RESOURCE = 'company_asset';
const NO_STORE = { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' } };

export async function GET(
  _req: Request,
  context: { params: Promise<{ tenantSlug: string }> }
) {
  try {
    const { tenantSlug } = await context.params;
    const tenant = (await SupabaseStore.getTenantBySlug(tenantSlug)) || (await db.getResolvedTenant(tenantSlug, true));
    if (!tenant) {
      return NextResponse.json({ success: false, error: 'Tenant not found' }, { status: 404 });
    }

    const [assets, employees] = await Promise.all([
      SupabaseStore.getResourceItems<CompanyAsset>(tenant.id, RESOURCE),
      SupabaseStore.getEmployees(tenant.id)
    ]);

    return NextResponse.json(
      {
        success: true,
        data: {
          assets,
          employees: employees || db.getEmployees(tenant.id),
          currency: tenant.currency || 'INR'
        }
      },
      NO_STORE
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch assets';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ tenantSlug: string }> }
) {
  try {
    const { tenantSlug } = await context.params;
    const tenant = (await SupabaseStore.getTenantBySlug(tenantSlug)) || (await db.getResolvedTenant(tenantSlug, true));
    if (!tenant) {
      return NextResponse.json({ success: false, error: 'Tenant not found' }, { status: 404 });
    }

    const body = await req.json();
    const {
      assetCode,
      name,
      category,
      serialNumber,
      purchaseDate,
      purchaseCost,
      condition,
      assignedEmployeeId,
      assignedEmployeeName,
      notes
    } = body;

    if (!name) {
      return NextResponse.json({ success: false, error: 'Asset name is required' }, { status: 400 });
    }

    const isAssigned = Boolean(assignedEmployeeId);
    const asset: CompanyAsset = {
      id: `ast-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      tenantId: tenant.id,
      assetCode: assetCode ? String(assetCode).trim().toUpperCase() : `AST-${String(Date.now()).slice(-4)}`,
      name: String(name).trim(),
      category: category || 'LAPTOP',
      serialNumber: serialNumber ? String(serialNumber).trim() : undefined,
      purchaseDate: purchaseDate || new Date().toISOString().split('T')[0],
      purchaseCost: purchaseCost ? Number(purchaseCost) : undefined,
      condition: condition || 'NEW',
      status: isAssigned ? 'ASSIGNED' : 'AVAILABLE',
      assignedEmployeeId: assignedEmployeeId || undefined,
      assignedEmployeeName: assignedEmployeeName || undefined,
      assignedDate: isAssigned ? new Date().toISOString().split('T')[0] : undefined,
      notes: notes ? String(notes).trim() : undefined,
      updatedAt: new Date().toISOString()
    };

    await SupabaseStore.saveResourceItem(RESOURCE, asset);
    return NextResponse.json({ success: true, message: 'Company asset created', data: asset }, NO_STORE);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create asset';
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ tenantSlug: string }> }
) {
  try {
    const { tenantSlug } = await context.params;
    const tenant = (await SupabaseStore.getTenantBySlug(tenantSlug)) || (await db.getResolvedTenant(tenantSlug, true));
    if (!tenant) {
      return NextResponse.json({ success: false, error: 'Tenant not found' }, { status: 404 });
    }

    const body = await req.json();
    const { assetId, status, assignedEmployeeId, assignedEmployeeName, condition, notes } = body;
    if (!assetId) {
      return NextResponse.json({ success: false, error: 'Asset ID required' }, { status: 400 });
    }

    const existing = await SupabaseStore.getResourceItems<CompanyAsset>(tenant.id, RESOURCE);
    const target = existing.find((a) => a.id === assetId);
    if (!target) {
      return NextResponse.json({ success: false, error: 'Asset not found' }, { status: 404 });
    }

    const updated: CompanyAsset = {
      ...target,
      status: status || target.status,
      condition: condition || target.condition,
      notes: notes !== undefined ? notes : target.notes,
      assignedEmployeeId:
        status === 'AVAILABLE' || status === 'RETIRED'
          ? undefined
          : assignedEmployeeId !== undefined
          ? assignedEmployeeId
          : target.assignedEmployeeId,
      assignedEmployeeName:
        status === 'AVAILABLE' || status === 'RETIRED'
          ? undefined
          : assignedEmployeeName !== undefined
          ? assignedEmployeeName
          : target.assignedEmployeeName,
      assignedDate:
        status === 'ASSIGNED' && assignedEmployeeId
          ? new Date().toISOString().split('T')[0]
          : status === 'AVAILABLE'
          ? undefined
          : target.assignedDate,
      updatedAt: new Date().toISOString()
    };

    await SupabaseStore.saveResourceItem(RESOURCE, updated);
    return NextResponse.json({ success: true, message: 'Asset updated', data: updated }, NO_STORE);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update asset';
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ tenantSlug: string }> }
) {
  try {
    const { tenantSlug } = await context.params;
    const tenant = (await SupabaseStore.getTenantBySlug(tenantSlug)) || (await db.getResolvedTenant(tenantSlug, true));
    if (!tenant) {
      return NextResponse.json({ success: false, error: 'Tenant not found' }, { status: 404 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ success: false, error: 'Asset ID required' }, { status: 400 });
    }

    await SupabaseStore.deleteResourceItem(tenant.id, RESOURCE, id);
    return NextResponse.json({ success: true, message: 'Asset deleted' }, NO_STORE);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete asset';
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
