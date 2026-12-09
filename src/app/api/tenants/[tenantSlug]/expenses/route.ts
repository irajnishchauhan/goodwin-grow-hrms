import { NextResponse } from 'next/server';
import { db } from '@/lib/db/store';
import { SupabaseStore } from '@/lib/db/supabaseStore';
import { ExpenseClaim, ExpenseStatus } from '@/lib/types';

export const dynamic = 'force-dynamic';
const RESOURCE = 'expense_claim';
const NO_STORE = { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' } };

export async function GET(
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
    const employeeId = searchParams.get('employeeId');

    const [claims, employees] = await Promise.all([
      SupabaseStore.getResourceItems<ExpenseClaim>(tenant.id, RESOURCE),
      SupabaseStore.getEmployees(tenant.id)
    ]);

    const filtered = employeeId ? claims.filter((c) => c.employeeId === employeeId) : claims;

    return NextResponse.json(
      {
        success: true,
        data: {
          claims: filtered,
          employees: employees || db.getEmployees(tenant.id),
          currency: tenant.currency || 'INR'
        }
      },
      NO_STORE
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch expense claims';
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
    const { employeeId, employeeName, employeeCode, title, category, amount, expenseDate, receiptRef, description } = body;

    if (!employeeId || !title || !amount || Number(amount) <= 0) {
      return NextResponse.json({ success: false, error: 'Employee, title, and valid amount are required' }, { status: 400 });
    }

    const claim: ExpenseClaim = {
      id: `exp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      tenantId: tenant.id,
      employeeId,
      employeeName: employeeName || 'Employee',
      employeeCode,
      title: String(title).trim(),
      category: category || 'TRAVEL',
      amount: Math.round(Number(amount)),
      expenseDate: expenseDate || new Date().toISOString().split('T')[0],
      receiptRef: receiptRef ? String(receiptRef).trim() : undefined,
      description: String(description || '').trim(),
      status: 'PENDING',
      submittedAt: new Date().toISOString()
    };

    await SupabaseStore.saveResourceItem(RESOURCE, claim);

    return NextResponse.json({ success: true, message: 'Expense claim submitted', data: claim }, NO_STORE);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to submit expense claim';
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
    const { claimId, claimIds, status, reviewedBy, reviewComment } = body as {
      claimId?: string;
      claimIds?: string[];
      status: ExpenseStatus;
      reviewedBy?: string;
      reviewComment?: string;
    };

    const ids = Array.isArray(claimIds) && claimIds.length > 0 ? claimIds : claimId ? [claimId] : [];
    if (ids.length === 0 || !status) {
      return NextResponse.json({ success: false, error: 'Claim ID(s) and status are required' }, { status: 400 });
    }

    const existing = await SupabaseStore.getResourceItems<ExpenseClaim>(tenant.id, RESOURCE);
    const updatedList: ExpenseClaim[] = [];

    for (const id of ids) {
      const target = existing.find((c) => c.id === id);
      if (!target) continue;
      const updated: ExpenseClaim = {
        ...target,
        status,
        reviewedBy: reviewedBy || 'Finance / HR Admin',
        reviewedAt: new Date().toISOString(),
        reviewComment: reviewComment || target.reviewComment
      };
      await SupabaseStore.saveResourceItem(RESOURCE, updated);
      updatedList.push(updated);
    }

    return NextResponse.json(
      {
        success: true,
        message: `${updatedList.length} expense claim(s) updated to ${status}`,
        data: updatedList
      },
      NO_STORE
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update expense claim';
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
      return NextResponse.json({ success: false, error: 'Claim ID required' }, { status: 400 });
    }

    await SupabaseStore.deleteResourceItem(tenant.id, RESOURCE, id);
    return NextResponse.json({ success: true, message: 'Expense claim deleted' }, NO_STORE);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete expense claim';
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
