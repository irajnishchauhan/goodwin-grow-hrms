import { NextResponse } from 'next/server';
import { db } from '@/lib/db/store';
import { SupabaseStore } from '@/lib/db/supabaseStore';
import { Employee, AttendanceRecord, RegularizationRequest, AttendanceStatus } from '@/lib/types';
import {
  buildDailyWorkforceRoster,
  evaluateAttendanceStatus,
  DEFAULT_SHIFT_POLICY,
  formatDateInTimezone,
  formatTimeInTimezone,
  formatTimeTo12Hour
} from '@/lib/attendanceCalculator';
import { isAsmEmployee, isValidGpsProof, PunchWorkMode } from '@/lib/punchProof';

export const dynamic = 'force-dynamic';

export async function GET(
  req: Request,
  context: { params: Promise<{ tenantSlug: string }> }
) {
  try {
    const { tenantSlug } = await context.params;
    const tenant =
      (await SupabaseStore.getTenantBySlug(tenantSlug)) ||
      (await db.getResolvedTenant(tenantSlug, true));
    if (!tenant) {
      return NextResponse.json({ success: false, error: 'Tenant not found' }, { status: 404 });
    }

    const timezone = tenant.timezone || 'Asia/Kolkata';
    const { searchParams } = new URL(req.url);
    const targetDate = searchParams.get('date') || formatDateInTimezone(new Date(), timezone);

    const [supaRecords, supaEmployees, supaRegularizations, supaShifts, supaLeaves, supaHolidays] =
      await Promise.all([
        SupabaseStore.getAttendance(tenant.id),
        SupabaseStore.getEmployees(tenant.id),
        SupabaseStore.getRegularizations(tenant.id),
        SupabaseStore.getShifts(tenant.id),
        SupabaseStore.getLeaveApplications(tenant.id),
        SupabaseStore.getHolidays(tenant.id)
      ]);

    if (supaEmployees && supaEmployees.length > 0) {
      db.syncEmployees(supaEmployees);
    }

    if (supaRegularizations && supaRegularizations.length > 0) {
      db.syncRegularizations(supaRegularizations);
    }

    const employees = supaEmployees !== null ? supaEmployees : db.getEmployees(tenant.id);
    const regularizations =
      supaRegularizations !== null ? supaRegularizations : db.getRegularizations(tenant.id);
    const shifts = supaShifts !== null ? supaShifts : db.getShifts(tenant.id);
    const leaves = supaLeaves !== null ? supaLeaves : db.getLeaveApplications(tenant.id);
    const holidays = supaHolidays !== null ? supaHolidays : db.getHolidays(tenant.id);

    // Filter out any automated/test benchmark entries
    const rawAttendance = supaRecords !== null ? supaRecords : db.getAttendance(tenant.id);
    const realPunchRecords = rawAttendance.filter((r) => {
      const noteLower = (r.notes || '').toLowerCase();
      return !noteLower.includes('benchmark') && !noteLower.includes('test punch');
    });

    if (searchParams.get('reset') === 'true') {
      db.clearExcludedAttendanceKeys(tenant.id, targetDate);
    }

    // Collect excluded deleted employees for this date
    const excludedEmployeeIds = new Set<string>();
    employees.forEach((emp) => {
      const hasPunch = realPunchRecords.some(
        (r) => r.employeeId === emp.id && r.date === targetDate && Boolean(r.clockInTime)
      );
      if (hasPunch) {
        db.clearExcludedAttendanceKey(tenant.id, emp.id, targetDate);
      } else if (db.isAttendanceKeyExcluded(tenant.id, emp.id, targetDate)) {
        excludedEmployeeIds.add(emp.id);
      }
    });

    // Build the complete daily attendance roster for all workforce members as per industry standards
    const { roster, stats } = buildDailyWorkforceRoster({
      date: targetDate,
      employees,
      punchRecords: realPunchRecords,
      leaveApplications: leaves,
      shifts,
      tenantId: tenant.id,
      excludedEmployeeIds,
      timezone,
      regularizations,
      holidays,
      workingDays: tenant.workingDays,
      weeklyOffDays: tenant.weeklyOffDays
    });

    // Real logged attendance records (only actual punches, admin marks, and approved leaves)
    const rosterPunches = roster.filter(
      (r) => !r.id.startsWith('absent-') && !r.id.startsWith('off-') && !r.id.startsWith('not-punched-')
    );

    const activeEmployees = employees.filter((e) => {
      const st = (e.status || '').trim().toUpperCase();
      return st !== 'EXITED' && st !== 'ARCHIVED' && st !== 'TERMINATED';
    });
    const activeEmployeeIds = new Set(activeEmployees.map((e) => e.id));

    // Merge with any direct target date punch records for active employees only
    const targetDatePunches = realPunchRecords.filter(
      (r) => r.date === targetDate && Boolean(r.clockInTime) && activeEmployeeIds.has(r.employeeId)
    );
    const recordMap = new Map<string, AttendanceRecord>();
    rosterPunches.forEach((r) => {
      if (activeEmployeeIds.has(r.employeeId)) {
        recordMap.set(r.employeeId, r);
      }
    });
    targetDatePunches.forEach((r) => {
      if (!recordMap.has(r.employeeId)) {
        recordMap.set(r.employeeId, r);
      }
    });
    const loggedRecords = Array.from(recordMap.values());

    const targetMonth = searchParams.get('month') || targetDate.substring(0, 7);
    const approvedRegMap = new Map<string, RegularizationRequest>();
    regularizations
      .filter((r) => r.status === 'APPROVED')
      .forEach((r) => {
        approvedRegMap.set(`${r.employeeId}::${r.attendanceDate}`, r);
      });

    const monthRecords = realPunchRecords
      .filter((r) => r.date.startsWith(targetMonth) && activeEmployeeIds.has(r.employeeId))
      .map((r) => {
        const approvedReg = approvedRegMap.get(`${r.employeeId}::${r.date}`);
        if (approvedReg) {
          return {
            ...r,
            status: 'PRESENT' as AttendanceStatus,
            clockInTime: approvedReg.requestedClockIn || r.clockInTime,
            clockOutTime: approvedReg.requestedClockOut || r.clockOutTime,
            notes: r.notes?.toLowerCase().includes('regulariz')
              ? r.notes
              : `Attendance Regularized & Approved (${approvedReg.reason})`
          };
        }
        return r;
      });

    const allProofs = await SupabaseStore.getResourceItems<any>(tenant.id, 'punch_proof');
    const punchProofs = allProofs.filter((p) => p && p.date === targetDate);

    const payload = {
      records: loggedRecords,
      monthRecords,
      leaves: leaves.filter((l) => activeEmployeeIds.has(l.employeeId)),
      roster,
      employees: activeEmployees,
      regularizations: regularizations.filter((r) => activeEmployeeIds.has(r.employeeId)),
      shifts,
      holidays,
      punchProofs,
      stats,
      workingDays: tenant.workingDays || ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'],
      weeklyOffDays: tenant.weeklyOffDays || [],
      lockedAttendanceMonths: tenant.lockedAttendanceMonths || [],
      date: targetDate,
      month: targetMonth,
      pendingRegularizationsCount: regularizations.filter((r) => r.status === 'PENDING').length
    };

    return NextResponse.json(
      { success: true, data: payload },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' } }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Error fetching attendance';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ tenantSlug: string }> }
) {
  try {
    const { tenantSlug } = await context.params;
    const tenant =
      (await SupabaseStore.getTenantBySlug(tenantSlug)) ||
      (await db.getResolvedTenant(tenantSlug, true));
    if (!tenant) {
      return NextResponse.json({ success: false, error: 'Tenant not found' }, { status: 404 });
    }

    const body = await req.json();
    db.invalidateCache(tenant.id);
    db.invalidateCache(tenantSlug);

    // Check if this is a regularization request
    const isRegularization =
      body.action === 'REGULARIZATION' ||
      body.type === 'REGULARIZATION' ||
      Boolean(body.requestedClockIn && body.attendanceDate);

    if (isRegularization) {
      const {
        employeeId,
        attendanceDate,
        requestedClockIn,
        requestedClockOut,
        reason,
        managerId,
        managerName,
        employeeName
      } = body;

      if (!employeeId || !attendanceDate) {
        return NextResponse.json(
          { success: false, error: 'Employee ID and attendance date required' },
          { status: 400 }
        );
      }

      // Check if attendance cycle is locked for this month
      const regMonth = attendanceDate.substring(0, 7);
      if (tenant.lockedAttendanceMonths?.includes(regMonth)) {
        return NextResponse.json(
          {
            success: false,
            error: `Attendance cycle for ${regMonth} is finalized and locked. Regularizations cannot be submitted.`
          },
          { status: 403 }
        );
      }

      let emp = db.getEmployeeById(tenant.id, employeeId);
      if (!emp) {
        const emps = await SupabaseStore.getEmployees(tenant.id);
        if (emps && emps.length > 0) {
          db.syncEmployees(emps);
          emp = db.getEmployeeById(tenant.id, employeeId);
        }
      }

      const reg = db.createRegularization(tenant.id, {
        employeeId,
        attendanceDate,
        requestedClockIn: requestedClockIn || '09:00',
        requestedClockOut: requestedClockOut || '18:00',
        reason: reason || 'Shift time adjustment requested',
        managerId: managerId || emp?.reportingManagerId,
        managerName: managerName || emp?.reportingManagerName || 'Executive Lead',
        employeeName: employeeName || (emp ? `${emp.firstName} ${emp.lastName}` : undefined)
      });

      await SupabaseStore.saveRegularization(reg);

      if (body.autoApprove) {
        const approvedReg = db.updateRegularizationStatus(
          tenant.id,
          reg.id,
          'APPROVED',
          body.reviewerName || 'Super Admin',
          body.reason ? `Direct Regularization: ${body.reason}` : 'Direct Regularization'
        );
        await SupabaseStore.saveRegularization(approvedReg);

        const att = db
          .getAttendance(tenant.id, attendanceDate)
          .find((a) => a.employeeId === employeeId);
        if (att) {
          await SupabaseStore.saveAttendance(att);
        }

        SupabaseStore.invalidate(tenant.id);
        SupabaseStore.invalidate(tenantSlug);
        db.invalidateCache(tenant.id);
        db.invalidateCache(tenantSlug);

        return NextResponse.json(
          {
            success: true,
            message: 'Attendance regularized and approved instantly!',
            data: approvedReg
          },
          { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' } }
        );
      }

      return NextResponse.json(
        {
          success: true,
          message: 'Attendance regularization request submitted successfully for manager approval',
          data: reg
        },
        { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' } }
      );
    }

    // Standard Clock-in / Clock-out punch (Initiated by Employee Only)
    const employeeId = body.employeeId;
    const rawAction = body.action || body.type;
    const notes = body.notes;
    const timezone = body.timezone || tenant.timezone || 'Asia/Kolkata';
    const clientTime = body.clientTime || body.time;
    const clientDate = body.clientDate || body.date;

    if (!employeeId || !rawAction) {
      return NextResponse.json(
        { success: false, error: 'Employee ID and action (IN/OUT) required' },
        { status: 400 }
      );
    }

    const action: 'IN' | 'OUT' = rawAction === 'PUNCH_IN' || rawAction === 'IN' ? 'IN' : 'OUT';

    const [supaRecords, supaEmployees, supaShifts] = await Promise.all([
      SupabaseStore.getAttendance(tenant.id),
      SupabaseStore.getEmployees(tenant.id),
      SupabaseStore.getShifts(tenant.id)
    ]);
    if (supaEmployees && supaEmployees.length > 0) {
      db.syncEmployees(supaEmployees);
    }
    if (supaRecords && supaRecords.length > 0) {
      db.syncAttendance(supaRecords);
    }
    if (supaShifts && supaShifts.length > 0) {
      db.syncShifts(supaShifts);
    }

    let emp = db.getEmployeeById(tenant.id, employeeId);
    if (!emp && body.employeeEmail) {
      emp =
        db.getEmployees(tenant.id).find(
          (e) => e.workEmail?.toLowerCase() === body.employeeEmail.toLowerCase()
        ) || null;
    }
    if (!emp) {
      return NextResponse.json(
        { success: false, error: 'Employee not found for attendance punch' },
        { status: 404 }
      );
    }

    const effectiveEmpId = emp.id;
    const today = clientDate || formatDateInTimezone(new Date(), timezone);
    const punchMonth = today.substring(0, 7);

    // Verify if cycle is locked
    if (tenant.lockedAttendanceMonths?.includes(punchMonth)) {
      return NextResponse.json(
        {
          success: false,
          error: `Attendance cycle for ${punchMonth} is locked for payroll processing. Punches cannot be registered.`
        },
        { status: 403 }
      );
    }

    db.clearExcludedAttendanceKey(tenant.id, effectiveEmpId, today);

    const gps = body.gps;
    const workMode: PunchWorkMode = body.workMode === 'ON_FIELD' ? 'ON_FIELD' : 'OFFICE';
    const selfieDataUrl = typeof body.selfieDataUrl === 'string' && body.selfieDataUrl.startsWith('data:image/')
      ? body.selfieDataUrl.slice(0, 120000)
      : undefined;

    // Mandatory GPS enforcement: no employee punch allowed without valid GPS coordinates
    if (!isValidGpsProof(gps)) {
      return NextResponse.json(
        {
          success: false,
          error: 'GPS location is mandatory for attendance punch. Please turn on Location/GPS and allow browser access.'
        },
        { status: 400 }
      );
    }

    // Mandatory Selfie enforcement for ASM when "On Field" is selected
    if (workMode === 'ON_FIELD' && isAsmEmployee(emp.designationTitle) && !selfieDataUrl) {
      return NextResponse.json(
        {
          success: false,
          error: 'Live selfie is mandatory for ASM when punching On Field. Please capture a selfie and try again.'
        },
        { status: 400 }
      );
    }

    const normalizedGps = {
      lat: Number(gps.lat.toFixed(5)),
      lng: Number(gps.lng.toFixed(5)),
      accuracy: typeof gps.accuracy === 'number' ? Math.round(gps.accuracy) : undefined,
      label: gps.label || `${Number(gps.lat.toFixed(5))}, ${Number(gps.lng.toFixed(5))}`,
      mapsUrl: gps.mapsUrl || `https://maps.google.com/?q=${Number(gps.lat.toFixed(5))},${Number(gps.lng.toFixed(5))}`
    };

    const baseNotes = notes || (action === 'IN' ? 'Web Clock-In' : 'Web Clock-Out');
    const extraTags: string[] = [];
    if (workMode === 'ON_FIELD' && !/on\s*field/i.test(baseNotes)) {
      extraTags.push('On Field');
    }
    if (selfieDataUrl && !/selfie\s+verified/i.test(baseNotes)) {
      extraTags.push('Selfie Verified');
    }
    if (!baseNotes.includes(normalizedGps.label)) {
      extraTags.push(`GPS ${normalizedGps.label}`);
    }
    const finalNotes = extraTags.length > 0 ? `${baseNotes} · ${extraTags.join(' · ')}` : baseNotes;

    const record = db.recordPunch(
      tenant.id,
      effectiveEmpId,
      action,
      finalNotes,
      clientTime,
      clientDate,
      timezone
    );
    await SupabaseStore.saveAttendance(record);

    await SupabaseStore.saveResourceItem(
      'punch_proof',
      {
        id: `proof-${effectiveEmpId}-${today}-${action}`,
        tenantId: tenant.id,
        employeeId: effectiveEmpId,
        employeeName: `${emp.firstName} ${emp.lastName}`.trim(),
        date: today,
        action,
        time: action === 'IN' ? record.clockInTime || clientTime : record.clockOutTime || clientTime,
        workMode,
        gps: normalizedGps,
        selfieDataUrl,
        createdAt: new Date().toISOString()
      },
      emp.workEmail || 'employee@goodwingrow.ai'
    );

    SupabaseStore.invalidate(tenant.id);
    SupabaseStore.invalidate(tenantSlug);

    const loggedDisplayTime =
      action === 'IN' ? record.clockInTime : record.clockOutTime || record.clockInTime;

    return NextResponse.json(
      {
        success: true,
        message: `Clock ${action === 'IN' ? 'In' : 'Out'} logged at ${loggedDisplayTime} (${record.status})`,
        data: record
      },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' } }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Error processing attendance request';
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ tenantSlug: string }> }
) {
  try {
    const { tenantSlug } = await context.params;
    const tenant =
      (await SupabaseStore.getTenantBySlug(tenantSlug)) ||
      (await db.getResolvedTenant(tenantSlug, true));
    if (!tenant) {
      return NextResponse.json({ success: false, error: 'Tenant not found' }, { status: 404 });
    }

    const body = await req.json();
    db.invalidateCache(tenant.id);
    db.invalidateCache(tenantSlug);

    // Handle Cycle Lock / Unlock
    if (body.action === 'TOGGLE_CYCLE_LOCK') {
      const monthToToggle = body.month; // e.g. '2026-11'
      if (!monthToToggle) {
        return NextResponse.json(
          { success: false, error: 'Month (YYYY-MM) is required to lock/unlock cycle' },
          { status: 400 }
        );
      }

      const currentLocked = new Set(tenant.lockedAttendanceMonths || []);
      let isNowLocked = false;
      if (currentLocked.has(monthToToggle)) {
        currentLocked.delete(monthToToggle);
        isNowLocked = false;
      } else {
        currentLocked.add(monthToToggle);
        isNowLocked = true;
      }

      const updatedMonths = Array.from(currentLocked);
      tenant.lockedAttendanceMonths = updatedMonths;
      db.upsertTenant(tenant);
      await SupabaseStore.saveTenant(tenant);

      return NextResponse.json({
        success: true,
        message: `Attendance cycle for ${monthToToggle} is now ${isNowLocked ? 'locked 🔒' : 'unlocked 🔓'}`,
        lockedAttendanceMonths: updatedMonths
      });
    }

    // Handle Bulk Regularization Approvals / Actions
    if (
      body.action === 'APPROVE_ALL_PENDING' ||
      body.action === 'BULK_REGULARIZATION_REVIEW' ||
      Array.isArray(body.regularizationIds)
    ) {
      const supaRegs = await SupabaseStore.getRegularizations(tenant.id);
      if (supaRegs && supaRegs.length > 0) {
        db.syncRegularizations(supaRegs);
      }

      let targetIds: string[] = [];
      const status: 'APPROVED' | 'REJECTED' = body.status || 'APPROVED';
      const reviewer = body.reviewedBy || 'Company Administrator';
      const comment = body.comment || (status === 'APPROVED' ? 'Approved in bulk' : 'Rejected in bulk');

      if (body.action === 'APPROVE_ALL_PENDING') {
        let allPending = db.getRegularizations(tenant.id).filter((r) => r.status === 'PENDING');
        if (body.employeeId) {
          allPending = allPending.filter((r) => r.employeeId === body.employeeId);
        }
        if (body.month) {
          allPending = allPending.filter((r) => r.attendanceDate.startsWith(body.month));
        }
        targetIds = allPending.map((r) => r.id);
      } else {
        targetIds = Array.isArray(body.regularizationIds) ? body.regularizationIds : [];
      }

      if (targetIds.length === 0) {
        return NextResponse.json({
          success: true,
          message: 'No pending regularization requests to process',
          count: 0
        });
      }

      // Filter out any requests in locked months
      const allowedIds: string[] = [];
      const currentRegs = db.getRegularizations(tenant.id);
      for (const id of targetIds) {
        const found = currentRegs.find((r) => r.id === id);
        if (found) {
          const m = found.attendanceDate.substring(0, 7);
          if (tenant.lockedAttendanceMonths?.includes(m)) {
            continue; // Skip locked month
          }
        }
        allowedIds.push(id);
      }

      const { updatedRegs, updatedAttendance } = db.updateRegularizationStatusBulk(
        tenant.id,
        allowedIds,
        status,
        reviewer,
        comment
      );

      if (updatedRegs.length > 0) {
        await SupabaseStore.saveRegularizationsBulk(updatedRegs);
      }
      if (updatedAttendance.length > 0) {
        await SupabaseStore.saveAttendanceBulk(updatedAttendance);
      }

      SupabaseStore.invalidate(tenant.id);
      SupabaseStore.invalidate(tenantSlug);
      db.invalidateCache(tenant.id);
      db.invalidateCache(tenantSlug);

      return NextResponse.json(
        {
          success: true,
          message: `Successfully ${status.toLowerCase()} ${updatedRegs.length} regularization request(s)`,
          count: updatedRegs.length,
          data: updatedRegs
        },
        { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' } }
      );
    }

    const { regularizationId, status, reviewedBy, comment } = body;

    if (!regularizationId || !status) {
      return NextResponse.json(
        { success: false, error: 'Regularization ID and status (APPROVED/REJECTED) required' },
        { status: 400 }
      );
    }

    const supaRegs = await SupabaseStore.getRegularizations(tenant.id);
    if (supaRegs && supaRegs.length > 0) {
      db.syncRegularizations(supaRegs);
    }

    const existingReg = db.getRegularizationById(tenant.id, regularizationId);
    if (existingReg) {
      const regMonth = existingReg.attendanceDate.substring(0, 7);
      if (tenant.lockedAttendanceMonths?.includes(regMonth)) {
        return NextResponse.json(
          {
            success: false,
            error: `Attendance cycle for ${regMonth} is locked. Regularization approvals are frozen.`
          },
          { status: 403 }
        );
      }
    }

    const updated = db.updateRegularizationStatus(
      tenant.id,
      regularizationId,
      status,
      reviewedBy || 'Manager Approver',
      comment
    );

    await SupabaseStore.saveRegularization(updated);

    if (status === 'APPROVED') {
      const att = db
        .getAttendance(tenant.id, updated.attendanceDate)
        .find((a) => a.employeeId === updated.employeeId);
      if (att) {
        await SupabaseStore.saveAttendance(att);
      }
    }

    SupabaseStore.invalidate(tenant.id);
    SupabaseStore.invalidate(tenantSlug);
    db.invalidateCache(tenant.id);
    db.invalidateCache(tenantSlug);

    return NextResponse.json(
      {
        success: true,
        message: `Regularization request ${status === 'APPROVED' ? 'approved' : 'rejected'} successfully`,
        data: updated
      },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' } }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Error updating regularization status';
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}

export async function PUT(
  req: Request,
  context: { params: Promise<{ tenantSlug: string }> }
) {
  try {
    const { tenantSlug } = await context.params;
    const tenant =
      (await SupabaseStore.getTenantBySlug(tenantSlug)) ||
      (await db.getResolvedTenant(tenantSlug, true));
    if (!tenant) {
      return NextResponse.json({ success: false, error: 'Tenant not found' }, { status: 404 });
    }

    const body = await req.json();
    const {
      recordId,
      employeeId,
      date,
      clockInTime,
      clockOutTime,
      workingHours,
      status,
      notes,
      shiftName
    } = body;

    if (!employeeId || !date) {
      return NextResponse.json(
        { success: false, error: 'Employee ID and date are required' },
        { status: 400 }
      );
    }

    const recMonth = date.substring(0, 7);
    if (tenant.lockedAttendanceMonths?.includes(recMonth)) {
      return NextResponse.json(
        {
          success: false,
          error: `Attendance cycle for ${recMonth} is locked. Modifications are disabled.`
        },
        { status: 403 }
      );
    }

    let emp = db.getEmployeeById(tenant.id, employeeId);
    if (!emp) {
      const emps = await SupabaseStore.getEmployees(tenant.id);
      if (emps && emps.length > 0) {
        db.syncEmployees(emps);
        emp = db.getEmployeeById(tenant.id, employeeId);
      }
    }

    const employeeName =
      body.employeeName || (emp ? `${emp.firstName} ${emp.lastName}`.trim() : 'Employee');

    // Resolve shift policy
    const shifts = (await SupabaseStore.getShifts(tenant.id)) || db.getShifts(tenant.id);
    const assignedShift =
      shifts.find((s) => s.name === (shiftName || emp?.shiftName) || s.isDefault) || shifts[0];

    const policy = assignedShift
      ? {
          startTime: assignedShift.startTime || '09:00',
          endTime: assignedShift.endTime || '18:00',
          graceMinutes: assignedShift.graceMinutes ?? 15,
          fullDayMinHours: 7.5,
          halfDayMinHours: 4.0
        }
      : DEFAULT_SHIFT_POLICY;

    const formattedClockIn = clockInTime ? formatTimeTo12Hour(clockInTime) : null;
    const formattedClockOut = clockOutTime ? formatTimeTo12Hour(clockOutTime) : null;

    let computedStatus = status;
    let computedHours = workingHours;

    if (!status || status === 'PRESENT' || status === 'LATE_ENTRY' || status === 'HALF_DAY') {
      if (formattedClockIn) {
        const evalRes = evaluateAttendanceStatus(formattedClockIn, formattedClockOut, policy);
        if (!status) computedStatus = evalRes.status;
        if (computedHours === undefined || computedHours === null) computedHours = evalRes.workingHours;
      }
    }

    const effectiveRecordId =
      recordId &&
      !recordId.startsWith('absent-') &&
      !recordId.startsWith('leave-') &&
      !recordId.startsWith('off-')
        ? recordId
        : `att-${Date.now()}`;

    const updatedRecord = db.updateAttendanceRecord(tenant.id, effectiveRecordId, {
      id: effectiveRecordId,
      tenantId: tenant.id,
      employeeId,
      employeeName,
      date,
      clockInTime: formattedClockIn || undefined,
      clockOutTime: formattedClockOut || undefined,
      workingHours: Number(computedHours) || 0,
      status: computedStatus || 'PRESENT',
      notes: notes || 'Updated by Super Admin',
      shiftName: assignedShift?.name || shiftName || 'General Day Shift'
    });

    await SupabaseStore.saveAttendance(updatedRecord);

    SupabaseStore.invalidate(tenant.id);
    SupabaseStore.invalidate(tenantSlug);
    db.invalidateCache(tenant.id);
    db.invalidateCache(tenantSlug);

    return NextResponse.json(
      {
        success: true,
        message: `Attendance for ${employeeName} updated successfully`,
        data: updatedRecord
      },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' } }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Error updating attendance record';
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ tenantSlug: string }> }
) {
  try {
    const { tenantSlug } = await context.params;
    const tenant =
      (await SupabaseStore.getTenantBySlug(tenantSlug)) ||
      (await db.getResolvedTenant(tenantSlug, true));
    if (!tenant) {
      return NextResponse.json({ success: false, error: 'Tenant not found' }, { status: 404 });
    }

    let recordId: string | null = null;
    let employeeId: string | null = null;
    let date: string | null = null;
    let deleteAllForDate: string | null = null;

    const url = new URL(req.url);
    const regularizationId = url.searchParams.get('regularizationId');
    if (regularizationId) {
      db.deleteRegularization(tenant.id, regularizationId);
      await SupabaseStore.deleteRegularization(tenant.id, regularizationId);
      SupabaseStore.invalidate(tenant.id);
      db.invalidateCache(tenant.id);
      return NextResponse.json({
        success: true,
        message: 'Regularization request withdrawn successfully'
      });
    }

    recordId = url.searchParams.get('recordId') || url.searchParams.get('id');
    employeeId = url.searchParams.get('employeeId');
    date = url.searchParams.get('date');
    deleteAllForDate = url.searchParams.get('deleteAllForDate');

    let items: { recordId?: string; employeeId?: string; date?: string }[] = [];

    if (req.headers.get('content-type')?.includes('application/json')) {
      const body = await req.json().catch(() => ({}));
      recordId = body.recordId || body.id || recordId;
      employeeId = body.employeeId || employeeId;
      date = body.date || date;
      deleteAllForDate = body.deleteAllForDate || deleteAllForDate;

      if (Array.isArray(body.items)) {
        items = body.items;
      } else if (Array.isArray(body.recordIds)) {
        items = body.recordIds.map((id: string) => ({ recordId: id, date: date || undefined }));
      }
    }

    const targetDeleteMonth = (date || deleteAllForDate || '').substring(0, 7);
    if (targetDeleteMonth && tenant.lockedAttendanceMonths?.includes(targetDeleteMonth)) {
      return NextResponse.json(
        {
          success: false,
          error: `Attendance cycle for ${targetDeleteMonth} is locked. Records cannot be deleted.`
        },
        { status: 403 }
      );
    }

    // Handle Bulk Deletion
    if (items.length > 0 || deleteAllForDate) {
      db.deleteAttendanceRecords(tenant.id, items, deleteAllForDate || undefined);
      await SupabaseStore.deleteAttendanceRecords(tenant.id, items, deleteAllForDate || undefined);

      SupabaseStore.invalidate(tenant.id);
      SupabaseStore.invalidate(tenantSlug);
      db.invalidateCache(tenant.id);
      db.invalidateCache(tenantSlug);

      return NextResponse.json(
        {
          success: true,
          message: deleteAllForDate
            ? `All attendance records for ${deleteAllForDate} deleted and reset to Unpunched successfully`
            : `${items.length} attendance record(s) deleted and reset to Unpunched successfully`,
          count: items.length
        },
        { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' } }
      );
    }

    // Handle Single Record Deletion
    if (!recordId && (!employeeId || !date)) {
      return NextResponse.json(
        { success: false, error: 'Record ID or (Employee ID + Date) required to delete' },
        { status: 400 }
      );
    }

    db.deleteAttendanceRecord(
      tenant.id,
      recordId || '',
      employeeId || undefined,
      date || undefined
    );
    await SupabaseStore.deleteAttendance(
      tenant.id,
      recordId || '',
      employeeId || undefined,
      date || undefined
    );

    SupabaseStore.invalidate(tenant.id);
    SupabaseStore.invalidate(tenantSlug);
    db.invalidateCache(tenant.id);
    db.invalidateCache(tenantSlug);

    return NextResponse.json(
      { success: true, message: 'Attendance record deleted and reset to Unpunched successfully' },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate' } }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Error deleting attendance record';
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
