import { NextResponse } from 'next/server';
import { db } from '@/lib/db/store';
import { SupabaseStore } from '@/lib/db/supabaseStore';
import { PerformanceGoal } from '@/lib/types';

export const dynamic = 'force-dynamic';
const RESOURCE = 'performance_goal';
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

    const [goals, employees] = await Promise.all([
      SupabaseStore.getResourceItems<PerformanceGoal>(tenant.id, RESOURCE),
      SupabaseStore.getEmployees(tenant.id)
    ]);

    return NextResponse.json(
      {
        success: true,
        data: {
          goals,
          employees: employees || db.getEmployees(tenant.id)
        }
      },
      NO_STORE
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch performance goals';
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
    const { employeeId, employeeName, departmentName, cycle, title, kpiTarget, weightage } = body;

    if (!employeeId || !title) {
      return NextResponse.json({ success: false, error: 'Employee and goal title are required' }, { status: 400 });
    }

    const goal: PerformanceGoal = {
      id: `goal-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      tenantId: tenant.id,
      employeeId,
      employeeName: employeeName || 'Employee',
      departmentName,
      cycle: cycle || `FY ${new Date().getFullYear()}-${String(new Date().getFullYear() + 1).slice(-2)}`,
      title: String(title).trim(),
      kpiTarget: String(kpiTarget || 'Meet target benchmarks').trim(),
      weightage: Math.min(100, Math.max(5, Number(weightage) || 25)),
      progress: 0,
      status: 'IN_PROGRESS',
      updatedAt: new Date().toISOString()
    };

    await SupabaseStore.saveResourceItem(RESOURCE, goal);
    return NextResponse.json({ success: true, message: 'Performance goal created', data: goal }, NO_STORE);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create performance goal';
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
    const { goalId, progress, selfRating, managerRating, managerFeedback, status } = body;
    if (!goalId) {
      return NextResponse.json({ success: false, error: 'Goal ID required' }, { status: 400 });
    }

    const existing = await SupabaseStore.getResourceItems<PerformanceGoal>(tenant.id, RESOURCE);
    const target = existing.find((g) => g.id === goalId);
    if (!target) {
      return NextResponse.json({ success: false, error: 'Goal not found' }, { status: 404 });
    }

    const updated: PerformanceGoal = {
      ...target,
      progress: progress !== undefined ? Math.min(100, Math.max(0, Number(progress))) : target.progress,
      selfRating: selfRating !== undefined ? Number(selfRating) : target.selfRating,
      managerRating: managerRating !== undefined ? Number(managerRating) : target.managerRating,
      managerFeedback: managerFeedback !== undefined ? String(managerFeedback) : target.managerFeedback,
      status: status || (managerRating ? 'REVIEWED' : target.status),
      updatedAt: new Date().toISOString()
    };

    await SupabaseStore.saveResourceItem(RESOURCE, updated);
    return NextResponse.json({ success: true, message: 'Performance goal updated', data: updated }, NO_STORE);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update goal';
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
      return NextResponse.json({ success: false, error: 'Goal ID required' }, { status: 400 });
    }

    await SupabaseStore.deleteResourceItem(tenant.id, RESOURCE, id);
    return NextResponse.json({ success: true, message: 'Goal deleted' }, NO_STORE);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete goal';
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
