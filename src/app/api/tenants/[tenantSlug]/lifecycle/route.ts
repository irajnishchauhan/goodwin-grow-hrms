import { NextResponse } from 'next/server';
import { db } from '@/lib/db/store';
import { SupabaseStore } from '@/lib/db/supabaseStore';
import { EmployeeLifecycleRecord, LifecycleTaskItem } from '@/lib/types';

export const dynamic = 'force-dynamic';
const RESOURCE = 'employee_lifecycle';
const NO_STORE = { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' } };

const DEFAULT_ONBOARDING_TASKS = (): LifecycleTaskItem[] => [
  { id: 'ob-1', label: 'Aadhaar, PAN & Identity KYC Verified', category: 'Compliance', completed: false },
  { id: 'ob-2', label: 'Bank Account, IFSC & EPFO UAN Updated', category: 'Payroll', completed: false },
  { id: 'ob-3', label: 'Offer Letter & Appointment Contract Signed', category: 'HR', completed: false },
  { id: 'ob-4', label: 'HRMS Login & Biometric Shift Assigned', category: 'IT & Access', completed: false },
  { id: 'ob-5', label: 'Company Assets / ID Badge Issued', category: 'Assets', completed: false },
  { id: 'ob-6', label: 'Leave Policy (1.5d/mo Paid) & Safety Induction Complete', category: 'Induction', completed: false }
];

const DEFAULT_EXIT_TASKS = (): LifecycleTaskItem[] => [
  { id: 'ex-1', label: 'Resignation Letter Accepted & Last Working Day Confirmed', category: 'HR', completed: false },
  { id: 'ex-2', label: 'Knowledge Transfer & Handover Approved by Manager', category: 'Operations', completed: false },
  { id: 'ex-3', label: 'All Company Assets (Laptop, Phone, ID, Vehicle) Returned', category: 'Assets', completed: false },
  { id: 'ex-4', label: 'Email, HRMS & Biometric Access Revoked', category: 'IT & Access', completed: false },
  { id: 'ex-5', label: 'Attendance, Notice Period & F&F Settlement Calculated', category: 'Payroll', completed: false },
  { id: 'ex-6', label: 'Full & Final Payout Credited & Relieving Letter Issued', category: 'Finance', completed: false }
];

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

    const [records, employees] = await Promise.all([
      SupabaseStore.getResourceItems<EmployeeLifecycleRecord>(tenant.id, RESOURCE),
      SupabaseStore.getEmployees(tenant.id)
    ]);

    return NextResponse.json(
      {
        success: true,
        data: {
          records,
          employees: employees || db.getEmployees(tenant.id)
        }
      },
      NO_STORE
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch lifecycle records';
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
    const { employeeId, employeeName, employeeCode, departmentName, type, targetDate, exitReason, noticePeriodDays } = body;

    if (!employeeId || !type) {
      return NextResponse.json({ success: false, error: 'Employee and lifecycle type (ONBOARDING/EXIT) required' }, { status: 400 });
    }

    const record: EmployeeLifecycleRecord = {
      id: `lc-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      tenantId: tenant.id,
      employeeId,
      employeeName: employeeName || 'Employee',
      employeeCode,
      departmentName,
      type: type === 'EXIT' ? 'EXIT' : 'ONBOARDING',
      status: 'IN_PROGRESS',
      targetDate: targetDate || new Date().toISOString().split('T')[0],
      exitReason: exitReason ? String(exitReason).trim() : undefined,
      noticePeriodDays: noticePeriodDays !== undefined ? Number(noticePeriodDays) : type === 'EXIT' ? 30 : undefined,
      tasks: type === 'EXIT' ? DEFAULT_EXIT_TASKS() : DEFAULT_ONBOARDING_TASKS(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    await SupabaseStore.saveResourceItem(RESOURCE, record);
    return NextResponse.json({ success: true, message: `${record.type} checklist created`, data: record }, NO_STORE);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create lifecycle checklist';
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
    const { recordId, taskId, completed, completedBy } = body;
    if (!recordId || !taskId) {
      return NextResponse.json({ success: false, error: 'Record ID and Task ID are required' }, { status: 400 });
    }

    const existing = await SupabaseStore.getResourceItems<EmployeeLifecycleRecord>(tenant.id, RESOURCE);
    const target = existing.find((r) => r.id === recordId);
    if (!target) {
      return NextResponse.json({ success: false, error: 'Lifecycle record not found' }, { status: 404 });
    }

    const updatedTasks = target.tasks.map((t) =>
      t.id === taskId
        ? {
            ...t,
            completed: Boolean(completed),
            completedAt: completed ? new Date().toISOString() : undefined,
            completedBy: completed ? completedBy || 'HR Admin' : undefined
          }
        : t
    );

    const allDone = updatedTasks.every((t) => t.completed);
    const updated: EmployeeLifecycleRecord = {
      ...target,
      tasks: updatedTasks,
      status: allDone ? 'COMPLETED' : 'IN_PROGRESS',
      updatedAt: new Date().toISOString()
    };

    await SupabaseStore.saveResourceItem(RESOURCE, updated);
    return NextResponse.json({ success: true, message: 'Checklist updated', data: updated }, NO_STORE);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update checklist';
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
      return NextResponse.json({ success: false, error: 'Record ID required' }, { status: 400 });
    }

    await SupabaseStore.deleteResourceItem(tenant.id, RESOURCE, id);
    return NextResponse.json({ success: true, message: 'Lifecycle record deleted' }, NO_STORE);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete lifecycle record';
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
