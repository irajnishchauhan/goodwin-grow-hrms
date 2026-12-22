'use client';

import React, { useState, useEffect, useMemo, Suspense } from 'react';
import { useParams, useSearchParams, useRouter } from 'next/navigation';
import {
  Clock,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Play,
  Square,
  FileText,
  Check,
  X,
  History,
  Send,
  Sparkles,
  MapPin,
  Filter,
  UserCheck,
  ShieldCheck,
  AlertTriangle,
  UserX,
  ChevronRight,
  Edit2,
  Trash2,
  Settings,
  Plus,
  CheckSquare,
  Download,
  Lock,
  Unlock,
  CheckCheck,
  Search,
  Users,
  RotateCcw,
  Loader2,
  Share2,
  Copy,
  Camera,
  ExternalLink
} from 'lucide-react';
import {
  AttendanceRecord,
  AttendanceStatus,
  Employee,
  Tenant,
  RegularizationRequest,
  Shift,
  Holiday
} from '@/lib/types';
import { formatTimeTo12Hour, getLateCutoffDisplay } from '@/lib/attendanceCalculator';
import {
  buildDailyTeamWhatsAppReport,
  openWhatsAppShare,
  PunchProofRecord,
  captureMandatoryGps,
  isAsmEmployee,
  PunchWorkMode
} from '@/lib/punchProof';
import { useCurrentUser } from '@/lib/auth/useCurrentUser';
import RoleGuard from '@/components/RoleGuard';
import HolidayCalendarManager from '@/components/HolidayCalendarManager';
import PunchSelfieModal from '@/components/PunchSelfieModal';
import MonthlyAttendanceCalendar from '@/components/MonthlyAttendanceCalendar';

function AttendanceContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const tenantSlug = params.tenantSlug as string;

  const { user, isEmployeeOnly, isCompanyAdmin, isSuperAdmin } = useCurrentUser(tenantSlug);

  const getLocalTodayDate = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  // Core Attendance & Roster State
  const [selectedDate, setSelectedDate] = useState(
    searchParams.get('date') || getLocalTodayDate()
  );
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [monthRecords, setMonthRecords] = useState<AttendanceRecord[]>([]);
  const [roster, setRoster] = useState<AttendanceRecord[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [regularizations, setRegularizations] = useState<RegularizationRequest[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [punchProofs, setPunchProofs] = useState<PunchProofRecord[]>([]);
  const [viewingProof, setViewingProof] = useState<PunchProofRecord | null>(null);
  const [waReportCopied, setWaReportCopied] = useState(false);
  const [stats, setStats] = useState<{
    totalEmployees: number;
    presentCount: number;
    onTimeCount: number;
    lateCount: number;
    halfDayCount: number;
    onLeaveCount: number;
    absentCount: number;
    notPunchedInCount?: number;
    activeShift?: {
      id: string;
      name: string;
      startTime: string;
      endTime: string;
      graceMinutes: number;
      formattedStart: string;
      formattedEnd: string;
      lateCutoff: string;
    };
  }>({
    totalEmployees: 0,
    presentCount: 0,
    onTimeCount: 0,
    lateCount: 0,
    halfDayCount: 0,
    onLeaveCount: 0,
    absentCount: 0,
    notPunchedInCount: 0
  });

  const [loading, setLoading] = useState(true);
  const [punchLoading, setPunchLoading] = useState(false);
  const [punchWorkMode, setPunchWorkMode] = useState<PunchWorkMode>('OFFICE');
  const [selfieModalAction, setSelfieModalAction] = useState<'IN' | 'OUT' | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const router = useRouter();
  const searchTab = searchParams.get('tab') as 'attendance' | 'calendar' | 'regularizations' | 'shifts' | 'holidays' | null;

  // Tab View: Daily Roster | Monthly Calendar | Regularizations | Shift Schedules | Holiday Calendar
  const [activeTab, setActiveTab] = useState<'attendance' | 'calendar' | 'regularizations' | 'shifts' | 'holidays'>(
    searchTab && ['attendance', 'calendar', 'regularizations', 'shifts', 'holidays'].includes(searchTab)
      ? searchTab
      : 'attendance'
  );

  useEffect(() => {
    const t = searchParams.get('tab') as any;
    if (t && ['attendance', 'calendar', 'regularizations', 'shifts', 'holidays'].includes(t)) {
      setActiveTab(t);
    } else if (!t) {
      setActiveTab('attendance');
    }
  }, [searchParams]);

  const handleTabChange = (t: 'attendance' | 'calendar' | 'regularizations' | 'shifts' | 'holidays') => {
    setActiveTab(t);
    const url = `/app/${tenantSlug}/attendance${t !== 'attendance' ? `?tab=${t}` : ''}`;
    router.replace(url, { scroll: false });
  };

  // Super Admin & Company Admin Detection
  const canManageAttendance = Boolean(
    isSuperAdmin ||
    isCompanyAdmin ||
    user?.isSuperAdmin ||
    user?.email === 'admin@goodwingrow.ai' ||
    user?.email === 'rajnish.chauhan@goodwinbatteries.com' ||
    user?.email === 'rajnish.goodwinbatteries@gmail.com' ||
    user?.memberships?.some(
      (m) => m.tenantSlug === tenantSlug && (m.role === 'SUPER_ADMIN' || m.role === 'COMPANY_ADMIN')
    )
  );

  // Attendance Cycle Lock State
  const selectedMonth = selectedDate.substring(0, 7);
  const isCycleLocked = Boolean(tenant?.lockedAttendanceMonths?.includes(selectedMonth));
  const [lockingCycle, setLockingCycle] = useState(false);

  const handleToggleCycleLock = async () => {
    if (!canManageAttendance) return;
    setLockingCycle(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/tenants/${tenantSlug}/attendance`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'TOGGLE_CYCLE_LOCK',
          month: selectedMonth
        })
      });
      const json = await res.json();
      if (json.success) {
        setStatusMsg(json.message);
        setTenant((prev) =>
          prev
            ? { ...prev, lockedAttendanceMonths: json.lockedAttendanceMonths }
            : prev
        );
        fetchAttendance(selectedDate);
      } else {
        setStatusMsg(json.error || 'Failed to toggle cycle lock');
      }
    } catch (err) {
      console.error(err);
      setStatusMsg('Failed to update cycle lock status');
    } finally {
      setLockingCycle(false);
    }
  };

  // Multi-Record Selection & Bulk Actions State
  const [selectedRecordIds, setSelectedRecordIds] = useState<string[]>([]);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState(false);
  const [markingHalfDayId, setMarkingHalfDayId] = useState<string | null>(null);
  const [bulkMarkingHalfDay, setBulkMarkingHalfDay] = useState(false);

  // Track locally deleted attendance entries for date (empId::date)
  const [deletedRosterKeys, setDeletedRosterKeys] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const stored = localStorage.getItem(`hrms_deleted_att_${tenantSlug}`);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  const saveDeletedKeys = (keys: string[]) => {
    setDeletedRosterKeys(keys);
    try {
      localStorage.setItem(`hrms_deleted_att_${tenantSlug}`, JSON.stringify(keys));
    } catch (e) {
      console.warn('Failed to save deleted keys to localStorage', e);
    }
  };

  // Super Admin Attendance Edit State
  const [editingRecord, setEditingRecord] = useState<AttendanceRecord | null>(null);
  const [editClockIn, setEditClockIn] = useState('');
  const [editClockOut, setEditClockOut] = useState('');
  const [editStatus, setEditStatus] = useState<AttendanceStatus>('PRESENT');
  const [editHours, setEditHours] = useState<number>(0);
  const [editNotes, setEditNotes] = useState('');
  const [editShiftName, setEditShiftName] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editFeedback, setEditFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Super Admin Attendance Delete Confirmation State
  const [deletingRecord, setDeletingRecord] = useState<AttendanceRecord | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);

  // Shifts Management Tab State
  const [editingShiftMap, setEditingShiftMap] = useState<
    Record<string, { startTime: string; endTime: string; graceMinutes: number; name: string }>
  >({});
  const [newShiftName, setNewShiftName] = useState('');
  const [newShiftStart, setNewShiftStart] = useState('09:00');
  const [newShiftEnd, setNewShiftEnd] = useState('18:00');
  const [newShiftGrace, setNewShiftGrace] = useState(15);
  const [shiftSavingId, setShiftSavingId] = useState<string | null>(null);
  const [shiftMsg, setShiftMsg] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Attendance Status Filter
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'PRESENT' | 'LATE_ENTRY' | 'HALF_DAY' | 'ON_LEAVE' | 'ABSENT' | 'NOT_PUNCHED_IN' | 'ROSTER'
  >('ALL');

  // Regularization Filters & Bulk Selection State
  const [regFilter, setRegFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('ALL');
  const [regEmployeeFilter, setRegEmployeeFilter] = useState<string>('');
  const [regMonthFilter, setRegMonthFilter] = useState<string>('');
  const [regSearchQuery, setRegSearchQuery] = useState<string>('');
  const [selectedRegIds, setSelectedRegIds] = useState<string[]>([]);
  const [bulkRegSubmitting, setBulkRegSubmitting] = useState<boolean>(false);
  const [inlineApprovingId, setInlineApprovingId] = useState<string | null>(null);
  const [inlineRejectingId, setInlineRejectingId] = useState<string | null>(null);

  // Request Regularization Modal State
  const [isRegModalOpen, setIsRegModalOpen] = useState(searchParams.get('action') === 'request');
  const [regEmpId, setRegEmpId] = useState('');
  const [regDate, setRegDate] = useState(getLocalTodayDate());
  const [regClockIn, setRegClockIn] = useState('09:00');
  const [regClockOut, setRegClockOut] = useState('18:00');
  const [regReasonCategory, setRegReasonCategory] = useState('Missed Punch / Forgot to Clock In or Out');
  const [regRemarks, setRegRemarks] = useState('');
  const [regSubmitting, setRegSubmitting] = useState(false);
  const [regFeedback, setRegFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  // Manager Review Modal State
  const [reviewingReg, setReviewingReg] = useState<RegularizationRequest | null>(null);
  const [reviewAction, setReviewAction] = useState<'APPROVED' | 'REJECTED' | null>(null);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const fetchAttendance = async (dateToFetch?: string) => {
    try {
      const d = dateToFetch || selectedDate;
      const [res, empRes] = await Promise.all([
        fetch(`/api/tenants/${tenantSlug}/attendance?date=${d}&t=${Date.now()}`, {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache, no-store' }
        }),
        fetch(`/api/tenants/${tenantSlug}/employees?t=${Date.now()}`, {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache, no-store' }
        })
      ]);

      const [json, empJson] = await Promise.all([
        res.json().catch(() => ({})),
        empRes.json().catch(() => ({}))
      ]);

      if (json.success) {
        const fetchedRecords: AttendanceRecord[] = json.data.records || [];
        setRecords(fetchedRecords);
        if (json.data.monthRecords) {
          setMonthRecords(json.data.monthRecords);
        }
        if (json.data.roster) {
          setRoster(json.data.roster);
        }

        // Cleanse deleted keys for anyone who has an active punch record
        const punchedKeys = new Set(
          fetchedRecords
            .filter((r) => Boolean(r.clockInTime))
            .map((r) => `${r.employeeId}::${r.date}`)
        );
        if (punchedKeys.size > 0) {
          setDeletedRosterKeys((prev) => {
            const next = prev.filter((k) => !punchedKeys.has(k));
            try {
              localStorage.setItem(`hrms_deleted_att_${tenantSlug}`, JSON.stringify(next));
            } catch {
              // ignore
            }
            return next;
          });
        }

        if (json.data.regularizations) {
          setRegularizations(json.data.regularizations);
        }
        if (json.data.shifts) {
          setShifts(json.data.shifts);
          const map: Record<string, { startTime: string; endTime: string; graceMinutes: number; name: string }> = {};
          json.data.shifts.forEach((s: Shift) => {
            map[s.id] = { startTime: s.startTime, endTime: s.endTime, graceMinutes: s.graceMinutes, name: s.name };
          });
          setEditingShiftMap(map);
        }
        if (json.data.stats) {
          setStats(json.data.stats);
        }
        if (Array.isArray(json.data.holidays)) {
          setHolidays(json.data.holidays);
        }
        if (Array.isArray(json.data.punchProofs)) {
          setPunchProofs(json.data.punchProofs);
        }
        if (json.data.lockedAttendanceMonths) {
          setTenant((prev) =>
            prev ? { ...prev, lockedAttendanceMonths: json.data.lockedAttendanceMonths } : prev
          );
        }
      }

      if (empJson.success) {
        const emps: Employee[] = empJson.data.employees || [];
        setEmployees(emps);
        setTenant(empJson.data.tenant);

        if (emps.length > 0) {
          const myEmp = emps.find(
            (e) =>
              user &&
              (e.workEmail?.toLowerCase() === user.email?.toLowerCase() ||
                e.firstName?.toLowerCase() === user.name?.toLowerCase().split(' ')[0])
          );
          if (myEmp) {
            setRegEmpId(myEmp.id);
          } else if (!regEmpId) {
            setRegEmpId(emps[0].id);
          }
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSelectedRecordIds([]);
    if (tenantSlug) {
      fetchAttendance(selectedDate);
    }
  }, [tenantSlug, selectedDate]);

  // Synchronize whenever a punch event fires globally from top bar or other tabs
  useEffect(() => {
    const handlePunchEvent = () => {
      fetchAttendance(selectedDate);
    };
    window.addEventListener('hrms-attendance-punch', handlePunchEvent);
    return () => {
      window.removeEventListener('hrms-attendance-punch', handlePunchEvent);
    };
  }, [selectedDate, tenantSlug]);

  const FOUNDER_EMAILS = ['rajnish.chauhan@goodwinbatteries.com', 'rajnish.goodwinbatteries@gmail.com'];
  const isFounderUser = Boolean(user?.email && FOUNDER_EMAILS.includes(user.email.toLowerCase()));

  // Current logged in employee record
  const currentEmp =
    employees.find(
      (e) =>
        user &&
        (e.workEmail?.toLowerCase() === user.email?.toLowerCase() ||
          (user.id && (e.userId === user.id || e.id === user.id)) ||
          e.firstName?.toLowerCase() === user.name?.toLowerCase().split(' ')[0] ||
          (isFounderUser && (FOUNDER_EMAILS.includes(e.workEmail?.toLowerCase() || '') || ['director', 'founder', 'owner'].includes((e.designationTitle || '').toLowerCase()))))
    ) ||
    (user && (isFounderUser || user.isSuperAdmin || isCompanyAdmin)
      ? ({
          id: `emp-${user.id || 'owner'}`,
          tenantId: tenant?.id || '',
          employeeCode: 'GB-OWNER',
          firstName: user.name?.split(' ')[0] || 'Rajnish',
          lastName: user.name?.split(' ').slice(1).join(' ') || 'Chauhan',
          workEmail: user.email || 'rajnish.chauhan@goodwinbatteries.com',
          status: 'ACTIVE',
          shiftName: 'General Day Shift'
        } as Employee)
      : null);

  const isAdmin = !isEmployeeOnly;

  // Find logged-in user's punch record for selected date
  const myTodayRecord =
    records.find((r) => currentEmp && r.employeeId === currentEmp.id && r.date === selectedDate) ||
    roster.find(
      (r) =>
        currentEmp &&
        r.employeeId === currentEmp.id &&
        r.date === selectedDate &&
        (Boolean(r.clockInTime) || Boolean(r.clockOutTime))
    );

  // Handle Punch In / Out (Strictly by logged in employee for themselves)
  const handlePunch = async (action: 'IN' | 'OUT') => {
    if (!currentEmp) {
      setStatusMsg('No employee profile associated with your user session.');
      return;
    }

    // ASM On-Field punches require live Selfie + GPS via modal
    if (punchWorkMode === 'ON_FIELD' && isAsmEmployee(currentEmp.designationTitle)) {
      setSelfieModalAction(action);
      return;
    }

    setPunchLoading(true);
    setStatusMsg('Detecting mandatory GPS location...');

    // Immediately remove from deleted keys so punch shows up without delay
    const delKey = `${currentEmp.id}::${selectedDate}`;
    const unblocked = deletedRosterKeys.filter((k) => k !== delKey);
    saveDeletedKeys(unblocked);

    try {
      const gpsResult = await captureMandatoryGps(7000);
      if (!gpsResult.gps) {
        setStatusMsg(
          gpsResult.error || 'GPS is mandatory to punch. Please turn on Location/GPS and allow browser access.'
        );
        return;
      }

      const now = new Date();
      const clientTime = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const clientDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';

      const res = await fetch(`/api/tenants/${tenantSlug}/attendance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId: currentEmp.id,
          employeeEmail: currentEmp.workEmail,
          action,
          workMode: punchWorkMode,
          notes: `${action === 'IN' ? 'Keka Web Punch-In' : 'Keka Web Punch-Out'}${punchWorkMode === 'ON_FIELD' ? ' (On Field)' : ''}`,
          clientTime,
          clientDate,
          timezone: tz,
          gps: gpsResult.gps
        })
      });
      const json = await res.json();
      if (json.success) {
        setStatusMsg(json.message);
        if (json.data) {
          setRecords((prev) => {
            const next = [json.data, ...prev.filter((r) => !(r.employeeId === currentEmp.id && r.date === selectedDate))];
            return next;
          });
          setRoster((prev) => {
            const next = [json.data, ...prev.filter((r) => !(r.employeeId === currentEmp.id && r.date === selectedDate))];
            return next;
          });
        }
        await fetchAttendance(selectedDate);
        window.dispatchEvent(new Event('hrms-attendance-punch'));
      } else {
        setStatusMsg(json.error || 'Failed to record punch');
      }
    } catch (e) {
      console.error(e);
      setStatusMsg('Connection error logging punch');
    } finally {
      setPunchLoading(false);
    }
  };

  // Submit Regularization Request
  const handleSubmitRegularization = async (e: React.FormEvent, autoApprove: boolean = false) => {
    e.preventDefault();
    const effectiveEmpId = isEmployeeOnly ? currentEmp?.id || regEmpId : regEmpId;
    if (!effectiveEmpId) {
      setRegFeedback({ type: 'error', message: 'Please select an employee' });
      return;
    }
    if (!regDate) {
      setRegFeedback({ type: 'error', message: 'Please select the attendance date to regularize' });
      return;
    }

    setRegSubmitting(true);
    setRegFeedback(null);

    const emp = employees.find((e) => e.id === effectiveEmpId);
    const fullReason = `${regReasonCategory}${regRemarks ? ` — ${regRemarks}` : ''}`;
    const reviewerName = user?.name || (isSuperAdmin ? 'Super Admin' : 'Company Admin');

    try {
      const res = await fetch(`/api/tenants/${tenantSlug}/attendance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'REGULARIZATION',
          employeeId: effectiveEmpId,
          employeeName: emp ? `${emp.firstName} ${emp.lastName}` : undefined,
          attendanceDate: regDate,
          requestedClockIn: regClockIn,
          requestedClockOut: regClockOut,
          reason: fullReason,
          managerId: emp?.reportingManagerId,
          managerName: emp?.reportingManagerName,
          autoApprove,
          reviewerName
        })
      });

      const json = await res.json();
      if (json.success) {
        setRegFeedback({
          type: 'success',
          message: autoApprove
            ? 'Attendance regularized and approved immediately!'
            : 'Attendance regularization request submitted successfully for manager approval!'
        });
        fetchAttendance(selectedDate);
        setTimeout(() => {
          setIsRegModalOpen(false);
          setRegRemarks('');
          setRegFeedback(null);
        }, 1200);
      } else {
        setRegFeedback({ type: 'error', message: json.error || 'Failed to submit regularization' });
      }
    } catch (err) {
      console.error(err);
      setRegFeedback({ type: 'error', message: 'Network error submitting request' });
    } finally {
      setRegSubmitting(false);
    }
  };

  // Review & Approve/Reject Regularization
  const handleReviewRegularization = async () => {
    if (!reviewingReg || !reviewAction) return;
    setReviewSubmitting(true);
    setReviewFeedback(null);

    const reviewerName = user?.name || (isCompanyAdmin ? 'Company Administrator' : 'Reporting Manager');

    try {
      const res = await fetch(`/api/tenants/${tenantSlug}/attendance`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          regularizationId: reviewingReg.id,
          status: reviewAction,
          reviewedBy: reviewerName,
          comment: reviewComment.trim() || undefined
        })
      });

      const json = await res.json();
      if (json.success) {
        setReviewFeedback({
          type: 'success',
          message: `Regularization request successfully ${reviewAction.toLowerCase()}!`
        });
        fetchAttendance(selectedDate);
        setTimeout(() => {
          setReviewingReg(null);
          setReviewAction(null);
          setReviewComment('');
          setReviewFeedback(null);
        }, 1000);
      } else {
        setReviewFeedback({ type: 'error', message: json.error || 'Failed to update regularization' });
      }
    } catch (err) {
      console.error(err);
      setReviewFeedback({ type: 'error', message: 'Failed to communicate with server' });
    } finally {
      setReviewSubmitting(false);
    }
  };

  // Withdraw Regularization Request
  const handleWithdrawRegularization = async (regId: string) => {
    if (!confirm('Are you sure you want to withdraw this regularization request?')) return;
    try {
      const res = await fetch(`/api/tenants/${tenantSlug}/attendance?regularizationId=${encodeURIComponent(regId)}`, {
        method: 'DELETE'
      });
      const json = await res.json();
      if (json.success) {
        setRegularizations((prev) => prev.filter((r) => r.id !== regId));
        setStatusMsg('Regularization request withdrawn successfully.');
        setTimeout(() => setStatusMsg(null), 3000);
      } else {
        setStatusMsg(json.error || 'Failed to withdraw regularization');
      }
    } catch (err) {
      console.error('Error withdrawing regularization:', err);
      setStatusMsg('Error communicating with server');
    }
  };

  // 1-Click Inline Approve for a single Regularization Request
  const handleQuickApproveInline = async (reg: RegularizationRequest) => {
    setInlineApprovingId(reg.id);
    const reviewerName = user?.name || (isCompanyAdmin ? 'Company Administrator' : 'Reporting Manager');

    // Optimistic UI update
    setRegularizations((prev) =>
      prev.map((r) => (r.id === reg.id ? { ...r, status: 'APPROVED', reviewedBy: reviewerName } : r))
    );

    try {
      const res = await fetch(`/api/tenants/${tenantSlug}/attendance`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          regularizationId: reg.id,
          status: 'APPROVED',
          reviewedBy: reviewerName,
          comment: 'Approved directly from attendance roster'
        })
      });

      const json = await res.json();
      if (json.success) {
        setStatusMsg(`Regularization for ${reg.employeeName} (${reg.attendanceDate}) approved.`);
        setTimeout(() => setStatusMsg(null), 3000);
        fetchAttendance(selectedDate);
      } else {
        alert(json.error || 'Failed to approve regularization');
        fetchAttendance(selectedDate);
      }
    } catch (err) {
      console.error(err);
      fetchAttendance(selectedDate);
    } finally {
      setInlineApprovingId(null);
    }
  };

  // 1-Click Inline Reject
  const handleQuickRejectInline = async (reg: RegularizationRequest) => {
    if (!confirm(`Reject regularization request for ${reg.employeeName} on ${reg.attendanceDate}?`)) return;
    setInlineRejectingId(reg.id);
    const reviewerName = user?.name || (isCompanyAdmin ? 'Company Administrator' : 'Reporting Manager');

    setRegularizations((prev) =>
      prev.map((r) => (r.id === reg.id ? { ...r, status: 'REJECTED', reviewedBy: reviewerName } : r))
    );

    try {
      const res = await fetch(`/api/tenants/${tenantSlug}/attendance`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          regularizationId: reg.id,
          status: 'REJECTED',
          reviewedBy: reviewerName,
          comment: 'Rejected by administrator'
        })
      });

      const json = await res.json();
      if (json.success) {
        setStatusMsg(`Regularization for ${reg.employeeName} on ${reg.attendanceDate} rejected.`);
        setTimeout(() => setStatusMsg(null), 3000);
        fetchAttendance(selectedDate);
      } else {
        alert(json.error || 'Failed to reject regularization');
        fetchAttendance(selectedDate);
      }
    } catch (err) {
      console.error(err);
      fetchAttendance(selectedDate);
    } finally {
      setInlineRejectingId(null);
    }
  };

  // Bulk Review (Approve or Reject selected items)
  const handleBulkReviewRegularizations = async (status: 'APPROVED' | 'REJECTED') => {
    if (selectedRegIds.length === 0) return;
    setBulkRegSubmitting(true);
    const reviewerName = user?.name || (isCompanyAdmin ? 'Company Administrator' : 'Reporting Manager');

    try {
      const res = await fetch(`/api/tenants/${tenantSlug}/attendance`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'BULK_REGULARIZATION_REVIEW',
          regularizationIds: selectedRegIds,
          status,
          reviewedBy: reviewerName,
          comment: `Bulk ${status.toLowerCase()} by ${reviewerName}`
        })
      });

      const json = await res.json();
      if (json.success) {
        setStatusMsg(`Successfully ${status.toLowerCase()} ${json.count || selectedRegIds.length} regularization request(s).`);
        setSelectedRegIds([]);
        setTimeout(() => setStatusMsg(null), 3500);
        fetchAttendance(selectedDate);
      } else {
        alert(json.error || `Failed to ${status.toLowerCase()} selected requests`);
      }
    } catch (err) {
      console.error(err);
      alert('Network error while processing bulk action');
    } finally {
      setBulkRegSubmitting(false);
    }
  };

  // 1-Click "Approve All Pending"
  const handleApproveAllPending = async () => {
    const pendingToApprove = filteredRegularizations.filter((r) => r.status === 'PENDING');
    if (pendingToApprove.length === 0) {
      alert('No pending regularization requests matching your current filters.');
      return;
    }

    if (!confirm(`Are you sure you want to approve all ${pendingToApprove.length} pending regularization request(s)?`)) {
      return;
    }

    setBulkRegSubmitting(true);
    const reviewerName = user?.name || (isCompanyAdmin ? 'Company Administrator' : 'Reporting Manager');

    try {
      const res = await fetch(`/api/tenants/${tenantSlug}/attendance`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'BULK_REGULARIZATION_REVIEW',
          regularizationIds: pendingToApprove.map((r) => r.id),
          status: 'APPROVED',
          reviewedBy: reviewerName,
          comment: `Bulk approved by ${reviewerName}`
        })
      });

      const json = await res.json();
      if (json.success) {
        setStatusMsg(`All ${json.count || pendingToApprove.length} pending regularizations approved successfully!`);
        setSelectedRegIds([]);
        setTimeout(() => setStatusMsg(null), 3500);
        fetchAttendance(selectedDate);
      } else {
        alert(json.error || 'Failed to approve pending requests');
      }
    } catch (err) {
      console.error(err);
      alert('Network error while approving all pending requests');
    } finally {
      setBulkRegSubmitting(false);
    }
  };

  const handleToggleSelectAllRegs = () => {
    if (selectedRegIds.length === filteredRegularizations.length && filteredRegularizations.length > 0) {
      setSelectedRegIds([]);
    } else {
      setSelectedRegIds(filteredRegularizations.map((r) => r.id));
    }
  };

  const handleToggleSelectRegRow = (id: string) => {
    setSelectedRegIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Quick Open Regularization Modal for a specific unpunched, late, or half-day record
  const handleQuickRegularize = (empId: string, attDate: string, defaultReason?: string) => {
    setRegEmpId(empId);
    setRegDate(attDate);
    if (defaultReason) {
      setRegReasonCategory(defaultReason);
      setRegRemarks(defaultReason);
    }
    const emp = employees.find((e) => e.id === empId);
    const empShift = shifts.find((s) => s.name === emp?.shiftName) || shifts[0];
    if (empShift) {
      setRegClockIn(empShift.startTime || '10:00');
      setRegClockOut(empShift.endTime || '19:00');
    }
    setRegFeedback(null);
    setIsRegModalOpen(true);
  };

  // Super Admin: Open Edit Attendance Record Modal
  const handleOpenEditRecord = (rec: AttendanceRecord) => {
    setEditingRecord(rec);
    setEditClockIn(rec.clockInTime || '');
    setEditClockOut(rec.clockOutTime || '');
    setEditStatus(rec.status);
    setEditHours(rec.workingHours || 0);
    setEditNotes(rec.notes || '');
    setEditShiftName(rec.shiftName || shifts[0]?.name || 'General Day Shift');
    setEditFeedback(null);
  };

  // Super Admin: Submit Edited Record
  const handleSaveAttendanceRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord) return;
    setEditSubmitting(true);
    setEditFeedback(null);

    try {
      const res = await fetch(`/api/tenants/${tenantSlug}/attendance`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recordId: editingRecord.id,
          employeeId: editingRecord.employeeId,
          employeeName: editingRecord.employeeName,
          date: editingRecord.date,
          clockInTime: editClockIn.trim() || null,
          clockOutTime: editClockOut.trim() || null,
          status: editStatus,
          workingHours: Number(editHours) || 0,
          notes: editNotes.trim() || 'Updated by Super Admin',
          shiftName: editShiftName
        })
      });

      const json = await res.json();
      if (json.success) {
        setEditFeedback({ type: 'success', message: 'Attendance record updated successfully!' });
        fetchAttendance(selectedDate);
        setTimeout(() => {
          setEditingRecord(null);
          setEditFeedback(null);
        }, 900);
      } else {
        setEditFeedback({ type: 'error', message: json.error || 'Failed to update record' });
      }
    } catch (err) {
      console.error(err);
      setEditFeedback({ type: 'error', message: 'Communication error with server' });
    } finally {
      setEditSubmitting(false);
    }
  };

  // Super Admin: Confirm Delete Attendance Record
  const handleConfirmDeleteRecord = async () => {
    if (!deletingRecord) return;
    setDeleteSubmitting(true);

    const empId = deletingRecord.employeeId;
    const attDate = deletingRecord.date;
    const recId = deletingRecord.id;
    const delKey = `${empId}::${attDate}`;

    // Optimistically remove immediately from table
    const updatedKeys = [...new Set([...deletedRosterKeys, delKey])];
    saveDeletedKeys(updatedKeys);
    setRecords((prev) => prev.filter((r) => r.id !== recId && !(r.employeeId === empId && r.date === attDate)));
    setSelectedRecordIds((prev) => prev.filter((id) => id !== recId));

    try {
      const res = await fetch(`/api/tenants/${tenantSlug}/attendance`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recordId: recId,
          employeeId: empId,
          date: attDate
        })
      });

      const json = await res.json();
      if (json.success) {
        setStatusMsg(`Attendance record for ${deletingRecord.employeeName} deleted successfully.`);
        setDeletingRecord(null);
        fetchAttendance(selectedDate);
      } else {
        setStatusMsg(json.error || 'Failed to delete attendance record');
      }
    } catch (err) {
      console.error(err);
      setStatusMsg('Failed to communicate with server');
    } finally {
      setDeleteSubmitting(false);
    }
  };

  // 1-Click Mark Single Employee as Half Day (0.5d)
  const handleMarkHalfDay = async (r: AttendanceRecord) => {
    if (!canManageAttendance || isCycleLocked) return;
    setMarkingHalfDayId(r.id);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/tenants/${tenantSlug}/attendance`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recordId: r.id,
          employeeId: r.employeeId,
          employeeName: r.employeeName,
          date: r.date || selectedDate,
          clockInTime: r.clockInTime || '10:00 AM',
          clockOutTime: r.clockOutTime || '02:30 PM',
          workingHours: 4.5,
          status: 'HALF_DAY',
          notes: 'Marked Half Day (0.5d) by Admin',
          shiftName: r.shiftName || activeShift.name
        })
      });
      const json = await res.json();
      if (json.success) {
        setStatusMsg(`${r.employeeName || 'Employee'} marked as Half Day (0.5d) for ${r.date || selectedDate}.`);
        setTimeout(() => setStatusMsg(null), 3500);
        fetchAttendance(selectedDate);
      } else {
        setStatusMsg(json.error || 'Failed to mark Half Day');
      }
    } catch (err) {
      console.error(err);
      setStatusMsg('Network error marking Half Day');
    } finally {
      setMarkingHalfDayId(null);
    }
  };

  // Bulk Mark Selected Employees as Half Day (0.5d)
  const handleBulkMarkHalfDay = async () => {
    if (!canManageAttendance || isCycleLocked || selectedRecordIds.length === 0) return;
    setBulkMarkingHalfDay(true);
    setStatusMsg(null);
    const selectedRecs = visibleRecords.filter((r) => selectedRecordIds.includes(r.id));
    try {
      await Promise.all(
        selectedRecs.map((r) =>
          fetch(`/api/tenants/${tenantSlug}/attendance`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              recordId: r.id,
              employeeId: r.employeeId,
              employeeName: r.employeeName,
              date: r.date || selectedDate,
              clockInTime: r.clockInTime || '10:00 AM',
              clockOutTime: r.clockOutTime || '02:30 PM',
              workingHours: 4.5,
              status: 'HALF_DAY',
              notes: 'Marked Half Day (0.5d) by Admin',
              shiftName: r.shiftName || activeShift.name
            })
          })
        )
      );
      setStatusMsg(`Marked ${selectedRecs.length} employee(s) as Half Day (0.5d) for ${selectedDate}.`);
      setSelectedRecordIds([]);
      setTimeout(() => setStatusMsg(null), 3500);
      fetchAttendance(selectedDate);
    } catch (err) {
      console.error(err);
      setStatusMsg('Error marking selected records as Half Day');
    } finally {
      setBulkMarkingHalfDay(false);
    }
  };

  // Super Admin: Confirm Bulk Delete Attendance Records
  const handleConfirmBulkDelete = async () => {
    if (selectedRecordIds.length === 0) return;
    setBulkDeleting(true);

    const selectedRecords = records.filter((r) => selectedRecordIds.includes(r.id));
    const items = selectedRecords.map((r) => ({
      recordId: r.id,
      employeeId: r.employeeId,
      date: r.date
    }));

    const newKeys = items.map((i) => `${i.employeeId}::${i.date}`);
    const updatedKeys = [...new Set([...deletedRosterKeys, ...newKeys])];

    // Optimistically remove all selected records from table immediately
    saveDeletedKeys(updatedKeys);
    setRecords((prev) =>
      prev.filter(
        (r) =>
          !selectedRecordIds.includes(r.id) &&
          !items.some((i) => i.employeeId === r.employeeId && i.date === r.date)
      )
    );
    setSelectedRecordIds([]);

    try {
      const res = await fetch(`/api/tenants/${tenantSlug}/attendance`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items,
          recordIds: selectedRecordIds,
          date: selectedDate
        })
      });

      const json = await res.json();
      if (json.success) {
        setStatusMsg(
          `Successfully deleted ${items.length} attendance record(s).`
        );
        setIsBulkDeleteModalOpen(false);
        fetchAttendance(selectedDate);
      } else {
        setStatusMsg(json.error || 'Failed to delete selected records');
      }
    } catch (err) {
      console.error(err);
      setStatusMsg('Failed to communicate with server');
    } finally {
      setBulkDeleting(false);
    }
  };

  // Shift Management: Save Shift Timing
  const handleSaveShiftTiming = async (shiftId: string) => {
    const edit = editingShiftMap[shiftId];
    if (!edit) return;
    setShiftSavingId(shiftId);
    setShiftMsg(null);

    try {
      const res = await fetch(`/api/tenants/${tenantSlug}/shifts`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shiftId,
          name: edit.name,
          startTime: edit.startTime,
          endTime: edit.endTime,
          graceMinutes: Number(edit.graceMinutes) || 15
        })
      });

      const json = await res.json();
      if (json.success) {
        setShiftMsg({
          type: 'success',
          message: `Shift "${json.data.name}" updated successfully (${edit.startTime} - ${edit.endTime}, ${edit.graceMinutes}m grace)!`
        });
        fetchAttendance(selectedDate);
      } else {
        setShiftMsg({ type: 'error', message: json.error || 'Failed to update shift' });
      }
    } catch (err) {
      console.error(err);
      setShiftMsg({ type: 'error', message: 'Failed to communicate with server' });
    } finally {
      setShiftSavingId(null);
    }
  };

  // Shift Management: Add Shift
  const handleAddShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newShiftName.trim()) return;
    setShiftSavingId('new');
    setShiftMsg(null);

    try {
      const res = await fetch(`/api/tenants/${tenantSlug}/shifts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newShiftName.trim(),
          startTime: newShiftStart,
          endTime: newShiftEnd,
          graceMinutes: Number(newShiftGrace) || 15
        })
      });

      const json = await res.json();
      if (json.success) {
        setNewShiftName('');
        setShiftMsg({ type: 'success', message: `Shift "${json.data.name}" added successfully!` });
        fetchAttendance(selectedDate);
      } else {
        setShiftMsg({ type: 'error', message: json.error || 'Failed to add shift' });
      }
    } catch (err) {
      console.error(err);
      setShiftMsg({ type: 'error', message: 'Failed to communicate with server' });
    } finally {
      setShiftSavingId(null);
    }
  };

  // Shift Management: Delete Shift
  const handleDeleteShift = async (shiftId: string, shiftName: string) => {
    if (!confirm(`Are you sure you want to delete shift "${shiftName}"?`)) return;
    try {
      const res = await fetch(`/api/tenants/${tenantSlug}/shifts`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shiftId, shiftName })
      });
      const json = await res.json();
      if (json.success) {
        setShiftMsg({ type: 'success', message: `Shift "${shiftName}" deleted successfully` });
        fetchAttendance(selectedDate);
      } else {
        setShiftMsg({ type: 'error', message: json.error || 'Failed to delete shift' });
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Filter records by status, deleted exclusions, and role
  const sourceList =
    statusFilter === 'ABSENT' || statusFilter === 'NOT_PUNCHED_IN' || statusFilter === 'ROSTER'
      ? roster.length > 0
        ? roster
        : records
      : records;

  const visibleRecords = sourceList.filter((r) => {
    // If an employee clocked in with a real punch, NEVER filter it out with stale deleted keys
    if (!r.clockInTime && deletedRosterKeys.includes(`${r.employeeId}::${r.date}`)) {
      return false;
    }

    if (isEmployeeOnly) {
      if (!currentEmp) return true;
      if (r.employeeId !== currentEmp.id) return false;
    }

    if (statusFilter === 'PRESENT') return r.status === 'PRESENT';
    if (statusFilter === 'LATE_ENTRY') return r.status === 'LATE_ENTRY';
    if (statusFilter === 'HALF_DAY') return r.status === 'HALF_DAY';
    if (statusFilter === 'ON_LEAVE') return r.status === 'ON_LEAVE';
    if (statusFilter === 'ABSENT') return r.status === 'ABSENT';
    if (statusFilter === 'NOT_PUNCHED_IN') return r.status === 'NOT_PUNCHED_IN';
    return true;
  });

  // Selection helpers
  const isAllVisibleSelected =
    visibleRecords.length > 0 && visibleRecords.every((r) => selectedRecordIds.includes(r.id));
  const isSomeVisibleSelected =
    visibleRecords.some((r) => selectedRecordIds.includes(r.id)) && !isAllVisibleSelected;

  const toggleSelectAll = () => {
    if (isAllVisibleSelected) {
      setSelectedRecordIds([]);
    } else {
      setSelectedRecordIds(visibleRecords.map((r) => r.id));
    }
  };

  const toggleSelectRecord = (id: string) => {
    setSelectedRecordIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSelectAllWorkforce = () => {
    setSelectedRecordIds(records.map((r) => r.id));
  };

  const handleClearSelection = () => {
    setSelectedRecordIds([]);
  };

  const handleExportAttendanceCSV = () => {
    if (visibleRecords.length === 0) return;

    const headers = [
      'Date',
      'Employee Code',
      'Employee Name',
      'Department',
      'Shift',
      'Clock In',
      'Clock Out',
      'Working Hours',
      'Status',
      'Late Minutes',
      'Overtime Hours',
      'Notes'
    ];

    const rows = visibleRecords.map((r) => {
      const rAny = r as any;
      const emp = employees.find((e) => e.id === r.employeeId);
      return [
        r.date || selectedDate,
        emp?.employeeCode || rAny.employeeCode || 'N/A',
        r.employeeName || (emp ? `${emp.firstName} ${emp.lastName}` : 'N/A'),
        emp?.departmentName || 'Operations',
        r.shiftName || activeShift.name,
        r.clockInTime || 'Not Punched',
        r.clockOutTime || 'Not Punched',
        r.workingHours ? r.workingHours.toFixed(2) : '0',
        r.status,
        rAny.lateMinutes || 0,
        rAny.overtimeHours ? Number(rAny.overtimeHours).toFixed(2) : '0',
        r.notes || ''
      ];
    });

    const csvContent = [
      headers.join(','),
      ...rows.map((row) =>
        row
          .map((cell) => {
            const str = String(cell ?? '');
            if (str.includes(',') || str.includes('"') || str.includes('\n')) {
              return `"${str.replace(/"/g, '""')}"`;
            }
            return str;
          })
          .join(',')
      )
    ].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Attendance_Roster_${tenant?.slug || 'company'}_${selectedDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Monthly Aggregate Workforce Metrics (Overtime & Hours)
  const monthlyStats = useMemo(() => {
    const relevant = isEmployeeOnly && currentEmp
      ? monthRecords.filter((r) => r.employeeId === currentEmp.id)
      : monthRecords;

    const daysPresent = relevant.filter((r) => r.status === 'PRESENT' || r.status === 'LATE_ENTRY').length;
    const totalHours = relevant.reduce((sum, r) => sum + (r.workingHours || 0), 0);
    const overtimeHours = relevant.reduce((sum, r) => {
      const rAny = r as any;
      const ot = Number(rAny.overtimeHours) || Math.max(0, (r.workingHours || 0) - 8.5);
      return sum + ot;
    }, 0);
    const lateDays = relevant.filter((r) => r.status === 'LATE_ENTRY' || ((r as any).lateMinutes && (r as any).lateMinutes > 0)).length;

    return {
      daysPresent,
      totalHours: Number(totalHours.toFixed(1)),
      overtimeHours: Number(overtimeHours.toFixed(1)),
      lateDays
    };
  }, [monthRecords, isEmployeeOnly, currentEmp]);

  const pendingRegsCount = regularizations.filter((r) => r.status === 'PENDING').length;
  const approvedRegsCount = regularizations.filter((r) => r.status === 'APPROVED').length;
  const rejectedRegsCount = regularizations.filter((r) => r.status === 'REJECTED').length;

  const filteredRegularizations = useMemo(() => {
    return regularizations.filter((r) => {
      if (regFilter === 'PENDING' && r.status !== 'PENDING') return false;
      if (regFilter === 'APPROVED' && r.status !== 'APPROVED') return false;
      if (regFilter === 'REJECTED' && r.status !== 'REJECTED') return false;
      if (regEmployeeFilter && r.employeeId !== regEmployeeFilter) return false;
      if (regMonthFilter && !r.attendanceDate.startsWith(regMonthFilter)) return false;
      if (regSearchQuery.trim()) {
        const q = regSearchQuery.toLowerCase().trim();
        const empName = (r.employeeName || '').toLowerCase();
        const reason = (r.reason || '').toLowerCase();
        const mgrName = (r.managerName || '').toLowerCase();
        const date = (r.attendanceDate || '').toLowerCase();
        if (!empName.includes(q) && !reason.includes(q) && !mgrName.includes(q) && !date.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [regularizations, regFilter, regEmployeeFilter, regMonthFilter, regSearchQuery]);

  const uniqueRegEmployees = useMemo(() => {
    const map = new Map<string, { id: string; name: string; pendingCount: number }>();
    regularizations.forEach((r) => {
      if (!map.has(r.employeeId)) {
        map.set(r.employeeId, { id: r.employeeId, name: r.employeeName, pendingCount: 0 });
      }
      if (r.status === 'PENDING') {
        map.get(r.employeeId)!.pendingCount += 1;
      }
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [regularizations]);

  const filteredPendingCount = useMemo(() => {
    return filteredRegularizations.filter((r) => r.status === 'PENDING').length;
  }, [filteredRegularizations]);

  const targetRegEmp = employees.find((e) => e.id === (isEmployeeOnly ? currentEmp?.id || regEmpId : regEmpId));

  const getRequestedHours = (inTime: string, outTime: string) => {
    try {
      const [inH, inM] = inTime.split(':').map(Number);
      const [outH, outM] = outTime.split(':').map(Number);
      if (!isNaN(inH) && !isNaN(outH)) {
        const diff = outH * 60 + outM - (inH * 60 + inM);
        if (diff > 0) return `${(diff / 60).toFixed(1)} hrs`;
      }
    } catch {
      // fallback
    }
    return '8.5 hrs';
  };

  const activeShift = stats?.activeShift || (shifts.length > 0 ? {
    id: shifts[0].id,
    name: shifts[0].name,
    startTime: shifts[0].startTime,
    endTime: shifts[0].endTime,
    graceMinutes: shifts[0].graceMinutes ?? 15,
    formattedStart: formatTimeTo12Hour(shifts[0].startTime),
    formattedEnd: formatTimeTo12Hour(shifts[0].endTime),
    lateCutoff: getLateCutoffDisplay(shifts[0].startTime, shifts[0].graceMinutes ?? 15)
  } : {
    id: 'default',
    name: 'General Day Shift',
    startTime: '09:00',
    endTime: '18:00',
    graceMinutes: 15,
    formattedStart: '09:00 AM',
    formattedEnd: '06:00 PM',
    lateCutoff: '09:15 AM'
  });

  return (
    <RoleGuard
      tenantSlug={tenantSlug}
      requiredRoles={['EMPLOYEE', 'MANAGER', 'HR_ADMIN', 'COMPANY_ADMIN', 'SUPER_ADMIN']}
      moduleName="Attendance, Shifts & Regularization"
    >
      <div className="space-y-6 max-w-7xl text-slate-900 pb-16 font-sans">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200">
          <div>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
              <Clock className="w-6 h-6 text-emerald-600" />
              {isEmployeeOnly ? 'My Attendance & Regularization' : 'Workforce Attendance & Shifts'}
            </h1>
            <p className="text-xs text-slate-500 font-medium mt-1">
              Industry standard shift timings, grace periods, half-day calculations, approved leave sync, and manager regularizations for{' '}
              {tenant?.name || 'Workspace'}
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {/* Shift Policy Badge (Synced dynamically) */}
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 shadow-xs">
              <Calendar className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                {activeShift.name}: <strong>{activeShift.formattedStart} - {activeShift.formattedEnd}</strong> ({activeShift.graceMinutes}m grace)
              </span>
            </div>

            {/* Cycle Lock Status / Toggle (Admin Only) */}
            {canManageAttendance && (
              <button
                onClick={handleToggleCycleLock}
                disabled={lockingCycle}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs shadow-xs transition-all cursor-pointer ${
                  isCycleLocked
                    ? 'bg-rose-100 hover:bg-rose-200 text-rose-800 border border-rose-300'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300'
                }`}
                title={
                  isCycleLocked
                    ? `Unlock attendance cycle for ${selectedMonth}`
                    : `Lock attendance cycle for ${selectedMonth} (prevents retroactive changes)`
                }
              >
                {isCycleLocked ? <Lock className="w-3.5 h-3.5 text-rose-600" /> : <Unlock className="w-3.5 h-3.5 text-slate-600" />}
                <span>
                  {lockingCycle ? 'Updating...' : isCycleLocked ? `Cycle Locked (${selectedMonth})` : `Lock Cycle (${selectedMonth})`}
                </span>
              </button>
            )}

            {/* Request Regularization Action Button */}
            <button
              onClick={() => {
                setRegFeedback(null);
                setIsRegModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition-all hover:scale-102 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Request Regularization</span>
            </button>
          </div>
        </div>

        {statusMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between animate-fade-in shadow-xs">
            <span>✓ {statusMsg}</span>
            <button
              onClick={() => setStatusMsg(null)}
              className="text-emerald-700 hover:text-emerald-900 font-bold cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Locked Cycle Warning Banner */}
        {isCycleLocked && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-2.5">
              <Lock className="w-4 h-4 text-amber-700 shrink-0" />
              <div>
                <strong className="font-extrabold text-amber-950">Attendance Month Locked ({selectedMonth}):</strong>{' '}
                <span>
                  This payroll cycle is locked for statutory compliance. Attendance punches, edits, and regularizations are frozen.
                </span>
              </div>
            </div>
            {canManageAttendance && (
              <button
                onClick={handleToggleCycleLock}
                disabled={lockingCycle}
                className="px-3 py-1 bg-amber-200 hover:bg-amber-300 text-amber-900 font-bold rounded-lg text-xs cursor-pointer shrink-0 transition-colors"
              >
                {lockingCycle ? 'Unlocking...' : 'Unlock Month'}
              </button>
            )}
          </div>
        )}

        {/* Primary Navigation Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-200">
          <button
            onClick={() => handleTabChange('attendance')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold transition-all border-b-2 cursor-pointer ${
              activeTab === 'attendance'
                ? 'border-emerald-600 text-emerald-700 bg-emerald-50/50'
                : 'border-transparent text-slate-500 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>Daily Workforce Roster</span>
            <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-100 text-emerald-800 font-bold">
              {stats.presentCount} Present
            </span>
          </button>

          <button
            onClick={() => handleTabChange('calendar')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold transition-all border-b-2 cursor-pointer ${
              activeTab === 'calendar'
                ? 'border-emerald-600 text-emerald-700 bg-emerald-50/50'
                : 'border-transparent text-slate-500 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Calendar className="w-4 h-4 text-emerald-600" />
            <span>Monthly Attendance Calendar</span>
            <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-100 text-emerald-800 font-bold">
              Full Month
            </span>
          </button>

          <button
            onClick={() => handleTabChange('regularizations')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold transition-all border-b-2 cursor-pointer ${
              activeTab === 'regularizations'
                ? 'border-emerald-600 text-emerald-700 bg-emerald-50/50'
                : 'border-transparent text-slate-500 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <History className="w-4 h-4" />
            <span>Regularization Approvals</span>
            {pendingRegsCount > 0 ? (
              <span className="px-2 py-0.5 rounded-full text-[10px] bg-amber-500 text-white font-extrabold animate-pulse">
                {pendingRegsCount} Pending
              </span>
            ) : (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-slate-200 text-slate-700 font-semibold">
                {regularizations.length}
              </span>
            )}
          </button>

          <button
            onClick={() => handleTabChange('shifts')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold transition-all border-b-2 cursor-pointer ${
              activeTab === 'shifts'
                ? 'border-emerald-600 text-emerald-700 bg-emerald-50/50'
                : 'border-transparent text-slate-500 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Settings className="w-4 h-4" />
            <span>Shift Schedules &amp; Grace Policies</span>
            <span className="px-2 py-0.5 rounded-full text-[10px] bg-blue-100 text-blue-800 font-bold">
              {shifts.length} Configured
            </span>
          </button>

          <button
            onClick={() => handleTabChange('holidays')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold transition-all border-b-2 cursor-pointer ${
              activeTab === 'holidays'
                ? 'border-emerald-600 text-emerald-700 bg-emerald-50/50'
                : 'border-transparent text-slate-500 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Sparkles className="w-4 h-4 text-purple-600" />
            <span>Holiday Calendar</span>
          </button>
        </div>

        {/* ==================================================================== */}
        {/* TAB 1: DAILY ATTENDANCE & PUNCH ROSTER */}
        {/* ==================================================================== */}
        {activeTab === 'attendance' && (
          <div className="space-y-6">
            {/* Employee Self-Service Punch Card (Punched by Employee Only) */}
            {currentEmp ? (
              <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>My Real-Time Web Punch Terminal ({currentEmp.firstName} {currentEmp.lastName})</span>
                  </div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    {myTodayRecord?.clockInTime
                      ? `Clocked In today at ${myTodayRecord.clockInTime}${myTodayRecord.clockOutTime ? ` · Clocked Out at ${myTodayRecord.clockOutTime}` : ' (In Progress)'}`
                      : 'Not Clocked In Yet Today'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Shift: <strong>{currentEmp.shiftName || activeShift.name} ({activeShift.formattedStart} - {activeShift.formattedEnd})</strong>. {activeShift.graceMinutes}-minute grace period applies.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setPunchWorkMode('OFFICE')}
                      className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                        punchWorkMode === 'OFFICE'
                          ? 'bg-slate-900 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Office / Base
                    </button>
                    <button
                      type="button"
                      onClick={() => setPunchWorkMode('ON_FIELD')}
                      className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                        punchWorkMode === 'ON_FIELD'
                          ? 'bg-amber-600 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      On Field{isAsmEmployee(currentEmp.designationTitle) ? ' (Selfie Req.)' : ''}
                    </button>
                  </div>

                  <button
                    onClick={() => handlePunch('IN')}
                    disabled={punchLoading || isCycleLocked || Boolean(myTodayRecord?.clockInTime && !myTodayRecord?.clockOutTime)}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-700/20 transition-all hover:scale-102 disabled:opacity-40 disabled:hover:scale-100 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-white" />
                    <span>{punchLoading ? 'Verifying GPS...' : isCycleLocked ? 'Cycle Locked' : myTodayRecord?.clockInTime && !myTodayRecord?.clockOutTime ? 'Already Clocked In' : myTodayRecord?.clockOutTime ? 'Punch In Again' : 'Clock In Now'}</span>
                  </button>

                  <button
                    onClick={() => handlePunch('OUT')}
                    disabled={punchLoading || isCycleLocked || !myTodayRecord?.clockInTime || Boolean(myTodayRecord?.clockOutTime)}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md shadow-rose-700/20 transition-all hover:scale-102 disabled:opacity-40 disabled:hover:scale-100 cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5 fill-white" />
                    <span>{punchLoading ? 'Verifying GPS...' : isCycleLocked ? 'Cycle Locked' : myTodayRecord?.clockOutTime ? 'Shift Completed' : 'Clock Out'}</span>
                  </button>
                </div>
              </div>
            ) : (
              /* Non-Employee Session Info Banner */
              <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 text-amber-900 text-xs flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    <strong>Workforce Audit Compliance:</strong> Attendance punches are strictly registered by employees via their Self-Service portal. Automated simulation has been disabled.
                  </span>
                </div>
              </div>
            )}

            {/* Monthly Cumulative Summary Strip */}
            <div className="p-4 rounded-2xl bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-md">
              <div className="flex items-center gap-2">
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  {selectedDate.substring(0, 7)} Monthly Aggregate
                </span>
                <span className="text-slate-300 font-medium text-[11px]">
                  {isEmployeeOnly ? 'Personal Month-to-Date Summary' : 'Workforce Punch & Overtime Summary'}
                </span>
              </div>
              <div className="flex items-center gap-4 flex-wrap text-[11px] font-mono">
                <div>
                  <span className="text-slate-400">Punched Days: </span>
                  <strong className="text-white font-bold">{monthlyStats.daysPresent}</strong>
                </div>
                <div>
                  <span className="text-slate-400">Total Hours: </span>
                  <strong className="text-emerald-400 font-bold">{monthlyStats.totalHours}h</strong>
                </div>
                <div>
                  <span className="text-slate-400">Overtime: </span>
                  <strong className="text-amber-400 font-bold">{monthlyStats.overtimeHours}h</strong>
                </div>
                <div>
                  <span className="text-slate-400">Late Days: </span>
                  <strong className="text-rose-400 font-bold">{monthlyStats.lateDays}</strong>
                </div>
              </div>
            </div>

            {/* Highlighted Holiday Banner if selectedDate is a Public Holiday */}
            {(() => {
              const matchedHoliday = holidays.find((h) => h.date === selectedDate);
              if (!matchedHoliday) return null;
              return (
                <div className="p-4 rounded-2xl bg-gradient-to-r from-purple-600 via-fuchsia-600 to-indigo-600 text-white shadow-md flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center shrink-0">
                      <Sparkles className="w-5 h-5 text-yellow-200" />
                    </div>
                    <div>
                      <div className="text-xs font-extrabold uppercase tracking-wider text-purple-100">
                        Public Holiday Highlight
                      </div>
                      <div className="text-base font-black text-white">
                        {matchedHoliday.name} ({selectedDate})
                      </div>
                    </div>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-white/20 text-white text-xs font-bold border border-white/30">
                    {matchedHoliday.isOptional ? 'Optional Holiday' : 'Paid Public Holiday'}
                  </span>
                </div>
              );
            })()}

            {/* KPI Metric Cards - Distinct Metrics for Clarity */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
              <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total Workforce</div>
                <div className="text-2xl font-black text-slate-900 mt-1 font-mono">{stats.totalEmployees}</div>
                <p className="text-[10px] text-slate-500 font-medium mt-0.5">Active team members</p>
              </div>

              <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200/90 shadow-xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Present (On-Time)</div>
                <div className="text-2xl font-black text-emerald-800 mt-1 font-mono">{stats.onTimeCount}</div>
                <p className="text-[10px] text-emerald-600 font-medium mt-0.5">Within grace period</p>
              </div>

              <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200/90 shadow-xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700">Late Arrivals</div>
                <div className="text-2xl font-black text-amber-800 mt-1 font-mono">{stats.lateCount}</div>
                <p className="text-[10px] text-amber-600 font-medium mt-0.5">Past {activeShift.lateCutoff}</p>
              </div>

              <div className="p-4 rounded-2xl bg-purple-50/60 border border-purple-200/90 shadow-xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-purple-700">Half Day</div>
                <div className="text-2xl font-black text-purple-800 mt-1 font-mono">{stats.halfDayCount}</div>
                <p className="text-[10px] text-purple-600 font-medium mt-0.5">0.5 day attendance</p>
              </div>

              <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-200/90 shadow-xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-blue-700">On Leave</div>
                <div className="text-2xl font-black text-blue-800 mt-1 font-mono">{stats.onLeaveCount}</div>
                <p className="text-[10px] text-blue-600 font-medium mt-0.5">Approved time-off</p>
              </div>

              <div className="p-4 rounded-2xl bg-rose-50/60 border border-rose-200/90 shadow-xs">
                <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700">
                  {selectedDate === getLocalTodayDate() ? 'Not Punched In' : 'Absent (Unpunched)'}
                </div>
                <div className="text-2xl font-black text-rose-800 mt-1 font-mono">
                  {selectedDate === getLocalTodayDate()
                    ? (stats.notPunchedInCount ?? stats.absentCount)
                    : stats.absentCount}
                </div>
                <p className="text-[10px] text-rose-600 font-medium mt-0.5">
                  {selectedDate === getLocalTodayDate() ? "Today's pending punch" : 'Historical absence'}
                </p>
              </div>
            </div>

            {/* Attendance Roster Controls & Filters */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-bold text-slate-500 mr-1 flex items-center gap-1">
                  <Filter className="w-3.5 h-3.5" /> Status:
                </span>
                {(
                  [
                    { key: 'ALL', label: `Logged Records (${records.length})` },
                    { key: 'PRESENT', label: `Present (${stats.onTimeCount})` },
                    { key: 'LATE_ENTRY', label: `Late (${stats.lateCount})` },
                    { key: 'HALF_DAY', label: `Half Day (${stats.halfDayCount})` },
                    { key: 'ON_LEAVE', label: `On Leave (${stats.onLeaveCount})` },
                    { key: 'NOT_PUNCHED_IN', label: `Not Punched In (${stats.notPunchedInCount ?? (selectedDate === getLocalTodayDate() ? stats.absentCount : 0)})` },
                    { key: 'ABSENT', label: `Absent (${selectedDate === getLocalTodayDate() ? 0 : stats.absentCount})` },
                    { key: 'ROSTER', label: `Full Workforce (${stats.totalEmployees})` }
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    onClick={() => setStatusFilter(tab.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      statusFilter === tab.key
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Date Filter */}
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-600">Roster Date:</span>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-mono text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 cursor-pointer shadow-xs"
                />
                <button
                  type="button"
                  onClick={() => setSelectedDate(getLocalTodayDate())}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold border border-slate-200 transition-colors cursor-pointer"
                >
                  Today
                </button>
              </div>
            </div>

            {/* Bulk Action Sticky Bar when items are selected */}
            {canManageAttendance && selectedRecordIds.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-900 text-white shadow-xl border border-slate-800 animate-fade-in">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 font-black text-sm flex items-center justify-center">
                    {selectedRecordIds.length}
                  </div>
                  <div>
                    <span className="font-bold text-xs">
                      {selectedRecordIds.length} of {records.length} records selected
                    </span>
                    <span className="text-[10px] text-slate-400 block">
                      Bulk actions will apply to all selected employee attendance records for {selectedDate}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {selectedRecordIds.length < records.length && (
                    <button
                      type="button"
                      onClick={handleSelectAllWorkforce}
                      className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer transition-colors"
                    >
                      Select All ({records.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleClearSelection}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer transition-colors"
                  >
                    Clear Selection
                  </button>
                  <button
                    type="button"
                    onClick={handleBulkMarkHalfDay}
                    disabled={bulkMarkingHalfDay || isCycleLocked}
                    className="px-4 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold shadow-md cursor-pointer transition-colors flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>{bulkMarkingHalfDay ? 'Marking...' : `Mark Half Day (${selectedRecordIds.length})`}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsBulkDeleteModalOpen(true)}
                    className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-md cursor-pointer transition-colors flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Selected ({selectedRecordIds.length})</span>
                  </button>
                </div>
              </div>
            )}

            {/* Attendance Roster Table */}
            <div className="rounded-2xl bg-white border border-slate-200/90 overflow-hidden shadow-sm">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/50">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                    <Clock className="w-4 h-4 text-emerald-600" />
                    Daily Attendance Log & Shift Calculation
                  </h3>
                  <p className="text-xs text-slate-500 font-medium">
                    Calculated for date <strong>{selectedDate}</strong> based on {activeShift.name} ({activeShift.formattedStart} - {activeShift.formattedEnd}, {activeShift.graceMinutes}m grace).
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {!isEmployeeOnly && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const reportText = buildDailyTeamWhatsAppReport({
                            companyName: tenant?.name,
                            date: selectedDate,
                            records: roster.length > 0 ? roster : records,
                            stats
                          });
                          openWhatsAppShare(reportText);
                        }}
                        className="px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 shadow-2xs"
                        title="Share live daily attendance summary directly to WhatsApp Reporting Group"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>WhatsApp Report</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const reportText = buildDailyTeamWhatsAppReport({
                            companyName: tenant?.name,
                            date: selectedDate,
                            records: roster.length > 0 ? roster : records,
                            stats
                          });
                          try {
                            await navigator.clipboard.writeText(reportText);
                            setWaReportCopied(true);
                            setTimeout(() => setWaReportCopied(false), 2500);
                          } catch {
                            // ignore
                          }
                        }}
                        className="px-2.5 py-1 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold border border-emerald-200 transition-colors cursor-pointer flex items-center gap-1.5 shadow-2xs"
                        title="Copy formatted WhatsApp daily report text"
                      >
                        {waReportCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-emerald-600" />}
                        <span>{waReportCopied ? 'Copied!' : 'Copy WA Text'}</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={handleExportAttendanceCSV}
                    className="px-2.5 py-1 rounded-xl bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold border border-slate-200 transition-colors cursor-pointer flex items-center gap-1.5 shadow-2xs"
                    title="Export Attendance Log to CSV"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-500" />
                    <span>Export CSV</span>
                  </button>
                  {canManageAttendance && visibleRecords.length > 0 && (
                    <button
                      type="button"
                      onClick={toggleSelectAll}
                      className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold border border-slate-200 transition-colors cursor-pointer flex items-center gap-1.5"
                      title="Select or deselect all visible records"
                    >
                      <CheckSquare className="w-3.5 h-3.5 text-slate-500" />
                      <span>{isAllVisibleSelected ? 'Deselect All' : 'Select All at Once'}</span>
                    </button>
                  )}
                  <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                    {visibleRecords.length} Employees Listed
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[980px] text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 uppercase font-bold text-[10px] text-slate-500 tracking-wider border-b border-slate-200">
                    <tr>
                      {canManageAttendance && (
                        <th className="w-12 px-4 py-3.5 text-center">
                          <input
                            type="checkbox"
                            checked={isAllVisibleSelected}
                            ref={(el) => {
                              if (el) el.indeterminate = isSomeVisibleSelected;
                            }}
                            onChange={toggleSelectAll}
                            className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                            title={isAllVisibleSelected ? 'Deselect all' : 'Select all visible records'}
                          />
                        </th>
                      )}
                      <th className="px-5 py-3.5">Employee</th>
                      <th className="px-5 py-3.5">Assigned Shift</th>
                      <th className="px-5 py-3.5">Clock In</th>
                      <th className="px-5 py-3.5">Clock Out</th>
                      <th className="px-5 py-3.5">Effective Hours</th>
                      <th className="px-5 py-3.5">Calculated Status</th>
                      <th className="px-5 py-3.5">Audit Method / Note</th>
                      <th className="px-5 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {visibleRecords.length === 0 ? (
                      <tr>
                        <td colSpan={canManageAttendance ? 9 : 8} className="px-6 py-12 text-center text-slate-400 text-xs">
                          <div className="flex flex-col items-center justify-center gap-2 max-w-sm mx-auto">
                            <CheckCircle2 className="w-8 h-8 text-emerald-500/80" />
                            <span className="font-bold text-slate-700 text-sm">No Attendance Records for {selectedDate}</span>
                            <p className="text-slate-500 text-xs leading-relaxed">
                              All attendance records for this date have been deleted or no employees have clocked in yet.
                            </p>
                            {canManageAttendance && (
                              <button
                                type="button"
                                onClick={async () => {
                                  saveDeletedKeys([]);
                                  await fetch(`/api/tenants/${tenantSlug}/attendance?date=${selectedDate}&reset=true&t=${Date.now()}`);
                                  fetchAttendance(selectedDate);
                                }}
                                className="mt-2 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold border border-slate-300 transition-colors cursor-pointer"
                              >
                                Restore Workforce Roster
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : (
                      visibleRecords.map((r) => {
                        const isSelected = selectedRecordIds.includes(r.id);
                        const emp = employees.find((e) => e.id === r.employeeId);
                        const isRowRegularized =
                          Boolean(r.notes?.toLowerCase().includes('regulariz')) ||
                          regularizations.some(
                            (reg) =>
                              reg.employeeId === r.employeeId &&
                              reg.attendanceDate === r.date &&
                              reg.status === 'APPROVED'
                          );
                        const isUnpunched = r.status === 'ABSENT' || !r.clockInTime;
                        const isLate = r.status === 'LATE_ENTRY' && !isRowRegularized;
                        const isHalf = r.status === 'HALF_DAY';

                        return (
                          <tr
                            key={r.id}
                            className={`transition-colors ${
                              isSelected ? 'bg-emerald-50/70 hover:bg-emerald-50' : 'hover:bg-slate-50/80'
                            }`}
                          >
                            {canManageAttendance && (
                              <td className="w-12 px-4 py-4 text-center">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => toggleSelectRecord(r.id)}
                                  className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                                />
                              </td>
                            )}
                            <td className="px-5 py-4">
                              <div className="font-bold text-slate-900">{r.employeeName}</div>
                              <div className="text-[10px] font-mono text-slate-500">
                                {emp?.employeeCode || 'EMP'} · {emp?.departmentName || 'General'}
                              </div>
                            </td>

                            <td className="px-5 py-4">
                              {(() => {
                                const rowShift =
                                  shifts.find(
                                    (s) =>
                                      s.name?.toLowerCase().trim() === r.shiftName?.toLowerCase().trim() ||
                                      s.id === r.shiftName
                                  ) || activeShift;
                                return (
                                  <>
                                    <span className="font-semibold text-slate-800 text-[11px]">
                                      {rowShift?.name || r.shiftName || 'General Day Shift'}
                                    </span>
                                    <div className="text-[10px] text-slate-500 font-mono">
                                      {formatTimeTo12Hour(rowShift?.startTime || '09:00')} -{' '}
                                      {formatTimeTo12Hour(rowShift?.endTime || '18:00')} ({rowShift?.graceMinutes ?? 15}m grace)
                                    </div>
                                  </>
                                );
                              })()}
                            </td>

                            <td className="px-5 py-4 font-mono font-semibold">
                              {r.clockInTime ? (
                                <span className={isLate ? 'text-amber-700' : 'text-emerald-700'}>
                                  {r.clockInTime}
                                </span>
                              ) : (
                                <span className="text-slate-400 font-sans">—</span>
                              )}
                            </td>

                            <td className="px-5 py-4 font-mono font-semibold">
                              {r.clockOutTime ? (
                                <span className="text-slate-800">{r.clockOutTime}</span>
                              ) : r.clockInTime ? (
                                <span className="text-amber-600 text-[11px] font-sans font-medium">
                                  In Progress
                                </span>
                              ) : (
                                <span className="text-slate-400 font-sans">—</span>
                              )}
                            </td>

                            <td className="px-5 py-4 font-bold font-mono text-slate-900">
                              {r.workingHours > 0
                                ? `${r.workingHours.toFixed(1)} hrs`
                                : r.clockInTime && !r.clockOutTime
                                ? 'In Progress'
                                : '0.0 hrs'}
                            </td>

                            <td className="px-5 py-4">
                              {r.status === 'PRESENT' && (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600"></span>
                                  {isRowRegularized ? 'PRESENT · REGULARIZED' : 'PRESENT'}
                                </span>
                              )}
                              {r.status === 'LATE_ENTRY' && (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                  <Clock className="w-3 h-3 text-amber-600" />
                                  LATE ENTRY
                                </span>
                              )}
                              {r.status === 'HALF_DAY' && (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-600"></span>
                                  HALF DAY
                                </span>
                              )}
                              {r.status === 'ON_LEAVE' && (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-800 border border-blue-200">
                                  <Calendar className="w-3 h-3 text-blue-600" />
                                  ON LEAVE
                                </span>
                              )}
                              {r.status === 'ABSENT' && (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-800 border border-rose-200">
                                  <span className="w-1.5 h-1.5 rounded-full bg-rose-600"></span>
                                  ABSENT
                                </span>
                              )}
                              {r.status === 'HOLIDAY' && (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-800 border border-purple-200">
                                  <Sparkles className="w-3 h-3 text-purple-600" />
                                  {r.notes?.toLowerCase().includes('holiday') ? 'HOLIDAY' : 'WEEK OFF'}
                                </span>
                              )}
                            </td>

                            <td className="px-5 py-4 text-slate-600 text-[11px]">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <div className="flex items-center gap-1 min-w-0">
                                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  <span className="truncate max-w-[175px]" title={r.notes || ''}>
                                    {r.notes || (r.clockInTime ? 'Mobile Web Punch' : 'Unpunched')}
                                  </span>
                                </div>
                                {(() => {
                                  const empProof = punchProofs.find((p) => p.employeeId === r.employeeId);
                                  if (!empProof) return null;
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => setViewingProof(empProof)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold cursor-pointer shrink-0"
                                      title="View verified Selfie & GPS location proof"
                                    >
                                      {empProof.selfieDataUrl ? <Camera className="w-3 h-3" /> : <MapPin className="w-3 h-3" />}
                                      <span>{empProof.selfieDataUrl ? 'Selfie + GPS' : 'GPS Verified'}</span>
                                    </button>
                                  );
                                })()}
                              </div>
                            </td>

                            <td className="px-5 py-4 text-right">
                              <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                {(() => {
                                  const hasPendingReg = regularizations.some(
                                    (reg) =>
                                      reg.employeeId === r.employeeId &&
                                      reg.attendanceDate === r.date &&
                                      reg.status === 'PENDING'
                                  );

                                  if (hasPendingReg) {
                                    return (
                                      <span className="px-2 py-0.5 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 font-bold text-[10px]">
                                        Pending Reg.
                                      </span>
                                    );
                                  }

                                  if (isRowRegularized) {
                                    return (
                                      <span className="px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-[10px] flex items-center gap-1">
                                        <Check className="w-3 h-3 text-emerald-600" />
                                        Regularized
                                      </span>
                                    );
                                  }

                                  if (isUnpunched || isLate || isHalf) {
                                    return (
                                      <button
                                        onClick={() =>
                                          handleQuickRegularize(
                                            r.employeeId,
                                            r.date,
                                            isLate
                                              ? 'Late Entry / Grace Period Exemption'
                                              : isHalf
                                              ? 'Half Day / Time Adjustment'
                                              : 'Missed Punch / Forgot to Clock In or Out'
                                          )
                                        }
                                        disabled={isCycleLocked}
                                        className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 disabled:cursor-not-allowed text-emerald-800 border border-emerald-200 font-bold text-[11px] transition-colors cursor-pointer"
                                        title={
                                          isCycleLocked
                                            ? 'Attendance cycle is locked'
                                            : isLate
                                            ? 'Regularize and waive late entry penalty'
                                            : 'Submit regularization request for this date'
                                        }
                                      >
                                        {isLate ? 'Regularize Late' : 'Regularize'}
                                      </button>
                                    );
                                  }

                                  return null;
                                })()}

                                {canManageAttendance && (
                                  <>
                                    {r.status !== 'HALF_DAY' && (
                                      <button
                                        type="button"
                                        onClick={() => handleMarkHalfDay(r)}
                                        disabled={isCycleLocked || markingHalfDayId === r.id}
                                        className="px-2 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 disabled:opacity-40 disabled:cursor-not-allowed text-purple-800 border border-purple-200 font-bold text-[10px] transition-colors cursor-pointer"
                                        title={isCycleLocked ? 'Cycle locked' : 'Mark this employee as Half Day (0.5d)'}
                                      >
                                        {markingHalfDayId === r.id ? '...' : 'Half Day'}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditRecord(r)}
                                      disabled={isCycleLocked}
                                      className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 disabled:opacity-40 disabled:cursor-not-allowed text-slate-600 hover:text-blue-700 border border-slate-200 hover:border-blue-300 font-semibold text-[11px] transition-colors cursor-pointer"
                                      title={isCycleLocked ? 'Cycle locked - editing disabled' : 'Edit attendance record'}
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setDeletingRecord(r)}
                                      disabled={isCycleLocked}
                                      className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed text-slate-600 hover:text-rose-700 border border-slate-200 hover:border-rose-300 font-semibold text-[11px] transition-colors cursor-pointer"
                                      title={isCycleLocked ? 'Cycle locked - deletion disabled' : 'Delete attendance record'}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* TAB 1.5: MONTHLY ATTENDANCE CALENDAR */}
        {/* ==================================================================== */}
        {activeTab === 'calendar' && (
          <div className="space-y-6">
            <MonthlyAttendanceCalendar
              tenantSlug={tenantSlug}
              employeeId={isEmployeeOnly ? currentEmp?.id : undefined}
              isEmployeeOnly={isEmployeeOnly}
              onRequestRegularization={(d, r, empId) => {
                setRegDate(d);
                if (empId) setRegEmpId(empId);
                if (r) {
                  setRegReasonCategory(r);
                  setRegRemarks(r);
                }
                const effectiveId = empId || (isEmployeeOnly ? currentEmp?.id : regEmpId);
                const emp = employees.find((e) => e.id === effectiveId);
                const empShift = shifts.find((s) => s.name === emp?.shiftName) || shifts[0];
                if (empShift) {
                  setRegClockIn(empShift.startTime || '10:00');
                  setRegClockOut(empShift.endTime || '19:00');
                }
                setRegFeedback(null);
                setIsRegModalOpen(true);
              }}
            />
          </div>
        )}

        {/* ==================================================================== */}
        {/* TAB 2: REGULARIZATION REQUESTS & MANAGER APPROVAL FLOW */}
        {/* ==================================================================== */}
        {activeTab === 'regularizations' && (
          <div className="space-y-6">
            {/* Metrics Overview Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-1">
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  Total Requests
                </span>
                <div className="flex items-center justify-between">
                  <span className="text-2xl font-black text-slate-900">{regularizations.length}</span>
                  <History className="w-5 h-5 text-slate-400" />
                </div>
                <p className="text-[11px] text-slate-500">Across entire organization</p>
              </div>

              <div className="p-5 rounded-2xl bg-amber-50/70 border border-amber-200/90 shadow-xs space-y-1">
                <span className="text-[11px] font-semibold text-amber-700 uppercase tracking-wider">
                  Pending Approvals
                </span>
                <div className="flex items-center justify-between">
                  <span className="text-2xl font-black text-amber-700">{pendingRegsCount}</span>
                  <Clock className="w-5 h-5 text-amber-600" />
                </div>
                <p className="text-[11px] text-amber-600 font-medium">Awaiting manager action</p>
              </div>

              <div className="p-5 rounded-2xl bg-emerald-50/70 border border-emerald-200/90 shadow-xs space-y-1">
                <span className="text-[11px] font-semibold text-emerald-700 uppercase tracking-wider">
                  Approved Regularizations
                </span>
                <div className="flex items-center justify-between">
                  <span className="text-2xl font-black text-emerald-700">{approvedRegsCount}</span>
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                </div>
                <p className="text-[11px] text-emerald-600 font-medium">Updated to attendance</p>
              </div>

              <div className="p-5 rounded-2xl bg-rose-50/70 border border-rose-200/90 shadow-xs space-y-1">
                <span className="text-[11px] font-semibold text-rose-700 uppercase tracking-wider">
                  Rejected Requests
                </span>
                <div className="flex items-center justify-between">
                  <span className="text-2xl font-black text-rose-700">{rejectedRegsCount}</span>
                  <AlertCircle className="w-5 h-5 text-rose-600" />
                </div>
                <p className="text-[11px] text-rose-600 font-medium">Dismissed by managers</p>
              </div>
            </div>

            {/* Regularizations Controls & Filter Toolbar */}
            <div className="space-y-3">
              {/* Comprehensive Filters Bar */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
                <div className="flex flex-wrap items-center gap-2.5 flex-1">
                  {/* Search query input */}
                  <div className="relative min-w-[200px] flex-1 max-w-xs">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search employee, reason, date..."
                      value={regSearchQuery}
                      onChange={(e) => setRegSearchQuery(e.target.value)}
                      className="w-full pl-8 pr-7 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-900 text-xs focus:ring-2 focus:ring-emerald-500 focus:bg-white transition-all"
                    />
                    {regSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setRegSearchQuery('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  {/* Employee Filter Dropdown */}
                  <div className="min-w-[170px]">
                    <select
                      value={regEmployeeFilter}
                      onChange={(e) => setRegEmployeeFilter(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 text-xs font-semibold focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                    >
                      <option value="">All Workforce ({uniqueRegEmployees.length})</option>
                      {uniqueRegEmployees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.name} {emp.pendingCount > 0 ? `(${emp.pendingCount} pending)` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Month Filter */}
                  <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Month:</span>
                    <input
                      type="month"
                      value={regMonthFilter}
                      onChange={(e) => setRegMonthFilter(e.target.value)}
                      className="bg-transparent text-slate-800 text-xs font-semibold focus:outline-none cursor-pointer"
                    />
                    {regMonthFilter && (
                      <button
                        type="button"
                        onClick={() => setRegMonthFilter('')}
                        className="text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                        title="Clear Month Filter"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  {/* Reset Filters button if any filter active */}
                  {(regSearchQuery || regEmployeeFilter || regMonthFilter || regFilter !== 'ALL') && (
                    <button
                      type="button"
                      onClick={() => {
                        setRegSearchQuery('');
                        setRegEmployeeFilter('');
                        setRegMonthFilter('');
                        setRegFilter('ALL');
                        setSelectedRegIds([]);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 text-xs font-bold transition-all cursor-pointer"
                      title="Reset all filters"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset Filters</span>
                    </button>
                  )}
                </div>

                <button
                  onClick={() => {
                    setRegFeedback(null);
                    setIsRegModalOpen(true);
                  }}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer self-start lg:self-auto shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Submit New Regularization</span>
                </button>
              </div>

              {/* Status Chips + 1-Click Approve All Pending Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-2xl bg-white border border-slate-200 shadow-xs">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-bold text-slate-500 mr-2 flex items-center gap-1">
                    <Filter className="w-3.5 h-3.5" /> Status:
                  </span>
                  {(['ALL', 'PENDING', 'APPROVED', 'REJECTED'] as const).map((st) => (
                    <button
                      key={st}
                      onClick={() => setRegFilter(st)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                        regFilter === st
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      <span>
                        {st === 'ALL'
                          ? 'All Requests'
                          : st === 'PENDING'
                          ? 'Pending'
                          : st === 'APPROVED'
                          ? 'Approved'
                          : 'Rejected'}
                      </span>
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                          regFilter === st
                            ? 'bg-white/20 text-white'
                            : st === 'PENDING' && pendingRegsCount > 0
                            ? 'bg-amber-500 text-white'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {st === 'ALL'
                          ? regularizations.length
                          : st === 'PENDING'
                          ? pendingRegsCount
                          : st === 'APPROVED'
                          ? approvedRegsCount
                          : rejectedRegsCount}
                      </span>
                    </button>
                  ))}
                </div>

                {/* 1-Click Approve All Pending Button */}
                {isAdmin && pendingRegsCount > 0 && (
                  <button
                    type="button"
                    onClick={handleApproveAllPending}
                    disabled={bulkRegSubmitting}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-extrabold text-xs shadow-md transition-all disabled:opacity-50 cursor-pointer self-start sm:self-auto shrink-0"
                    title="Approve all pending regularization requests matching your current filter in one single click"
                  >
                    {bulkRegSubmitting ? (
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                    ) : (
                      <CheckCheck className="w-4 h-4 text-emerald-100" />
                    )}
                    <span>
                      Approve All {filteredPendingCount > 0 ? `(${filteredPendingCount} Pending)` : 'Pending'}
                    </span>
                  </button>
                )}
              </div>

              {/* Floating / Sticky Bulk Selection Bar */}
              {selectedRegIds.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 shadow-xl animate-fade-in border border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
                    <span className="font-bold text-xs text-slate-100">
                      {selectedRegIds.length} request{selectedRegIds.length > 1 ? 's' : ''} selected
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handleBulkReviewRegularizations('APPROVED')}
                      disabled={bulkRegSubmitting}
                      className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-xs flex items-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer"
                    >
                      {bulkRegSubmitting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5 text-emerald-100" />
                      )}
                      <span>Approve Selected ({selectedRegIds.length})</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleBulkReviewRegularizations('REJECTED')}
                      disabled={bulkRegSubmitting}
                      className="px-3.5 py-1.5 rounded-xl bg-rose-600/90 hover:bg-rose-600 text-white font-bold text-xs shadow-xs flex items-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Reject Selected</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedRegIds([])}
                      className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-all cursor-pointer"
                    >
                      Deselect All
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Regularizations Table */}
            <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-sm">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/60">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-emerald-600" />
                    {isEmployeeOnly
                      ? 'My Attendance Regularization Requests'
                      : 'All Regularization Requests & Approvals'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {isEmployeeOnly
                      ? 'Track review status and feedback from your reporting manager.'
                      : 'Review and approve time adjustment requests submitted by your team members.'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                    Showing {filteredRegularizations.length} of {regularizations.length} Requests
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 uppercase font-semibold text-[10px] text-slate-500 tracking-wider border-b border-slate-200">
                    <tr>
                      {isAdmin && (
                        <th className="w-10 px-4 py-3.5 text-center">
                          <input
                            type="checkbox"
                            checked={
                              selectedRegIds.length === filteredRegularizations.length &&
                              filteredRegularizations.length > 0
                            }
                            onChange={handleToggleSelectAllRegs}
                            className="w-3.5 h-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                            title="Select / Deselect all visible requests"
                          />
                        </th>
                      )}
                      <th className="px-6 py-3.5">Employee</th>
                      <th className="px-6 py-3.5">Attendance Date</th>
                      <th className="px-6 py-3.5">Requested Hours</th>
                      <th className="px-6 py-3.5">Reason & Remarks</th>
                      <th className="px-6 py-3.5">Reporting Manager</th>
                      <th className="px-6 py-3.5">Status</th>
                      <th className="px-6 py-3.5 text-right">Approval Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredRegularizations.length === 0 ? (
                      <tr>
                        <td colSpan={isAdmin ? 8 : 7} className="px-6 py-10 text-center text-slate-400">
                          <div className="flex flex-col items-center justify-center space-y-2">
                            <History className="w-8 h-8 text-slate-300" />
                            <span>
                              {regularizations.length === 0
                                ? 'No regularization requests submitted yet.'
                                : 'No regularization requests match your active filters.'}
                            </span>
                            {regularizations.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRegSearchQuery('');
                                  setRegEmployeeFilter('');
                                  setRegMonthFilter('');
                                  setRegFilter('ALL');
                                }}
                                className="text-xs text-emerald-600 font-bold hover:underline cursor-pointer"
                              >
                                Clear all filters
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : (
                      filteredRegularizations.map((reg) => (
                        <tr
                          key={reg.id}
                          className={`hover:bg-slate-50/80 transition-colors ${
                            reg.status === 'PENDING' ? 'bg-amber-50/30' : ''
                          }`}
                        >
                          {isAdmin && (
                            <td className="w-10 px-4 py-4 text-center">
                              <input
                                type="checkbox"
                                checked={selectedRegIds.includes(reg.id)}
                                onChange={() => handleToggleSelectRegRow(reg.id)}
                                className="w-3.5 h-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                              />
                            </td>
                          )}
                          <td className="px-6 py-4 font-bold text-slate-900">{reg.employeeName}</td>
                          <td className="px-6 py-4 font-mono font-semibold text-emerald-800">
                            {reg.attendanceDate}
                          </td>
                          <td className="px-6 py-4 font-mono">
                            {reg.requestedClockIn} - {reg.requestedClockOut} (
                            {getRequestedHours(reg.requestedClockIn, reg.requestedClockOut)})
                          </td>
                          <td className="px-6 py-4 text-slate-600 max-w-xs truncate" title={reg.reason}>
                            {reg.reason}
                          </td>
                          <td className="px-6 py-4 text-slate-500">
                            {reg.managerName || 'Reporting Lead'}
                          </td>
                          <td className="px-6 py-4">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                reg.status === 'APPROVED'
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : reg.status === 'REJECTED'
                                  ? 'bg-rose-50 text-rose-800 border border-rose-200'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {reg.status}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {isAdmin && reg.status === 'PENDING' && (
                                <>
                                  {/* 1-Click Direct Inline Approve */}
                                  <button
                                    onClick={() => handleQuickApproveInline(reg)}
                                    disabled={inlineApprovingId === reg.id}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] shadow-xs cursor-pointer flex items-center gap-1 transition-all disabled:opacity-50"
                                    title="Approve immediately in 1-click"
                                  >
                                    {inlineApprovingId === reg.id ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Check className="w-3 h-3" />
                                    )}
                                    <span>Approve</span>
                                  </button>

                                  {/* 1-Click Direct Inline Reject */}
                                  <button
                                    onClick={() => handleQuickRejectInline(reg)}
                                    disabled={inlineRejectingId === reg.id}
                                    className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[11px] cursor-pointer flex items-center gap-1 transition-all disabled:opacity-50"
                                    title="Reject request"
                                  >
                                    {inlineRejectingId === reg.id ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <X className="w-3 h-3" />
                                    )}
                                    <span>Reject</span>
                                  </button>

                                  {/* Review with custom comments modal */}
                                  <button
                                    onClick={() => {
                                      setReviewingReg(reg);
                                      setReviewAction('APPROVED');
                                    }}
                                    className="p-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200 transition-colors cursor-pointer"
                                    title="Add custom manager comments before approving/rejecting"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                              {reg.status === 'PENDING' && (isAdmin || (currentEmp && reg.employeeId === currentEmp.id)) && (
                                <button
                                  onClick={() => handleWithdrawRegularization(reg.id)}
                                  className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-100 text-slate-500 hover:text-rose-700 border border-slate-200 hover:border-rose-300 transition-colors cursor-pointer"
                                  title="Withdraw Regularization Request"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* TAB 3: SHIFT SCHEDULES & BIOMETRIC GRACE POLICIES */}
        {/* ==================================================================== */}
        {activeTab === 'shifts' && (
          <div className="space-y-6 animate-fade-in text-xs">
            {/* Banner */}
            <div className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Clock className="w-5 h-5 text-emerald-600" />
                  <span>Shift Schedules & Biometric Grace Minutes</span>
                </h2>
                <p className="text-slate-500 mt-1">
                  Configure factory shifts, standard working hours, and biometric grace periods for automatic late entry and half-day marking.
                </p>
              </div>

              <div className="px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 font-bold text-xs">
                {shifts.length} Active Shift Policies
              </div>
            </div>

            {shiftMsg && (
              <div
                className={`p-3.5 rounded-xl text-xs font-semibold flex items-center justify-between shadow-xs ${
                  shiftMsg.type === 'success'
                    ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border border-rose-200 text-rose-800'
                }`}
              >
                <span>{shiftMsg.message}</span>
                <button
                  onClick={() => setShiftMsg(null)}
                  className="font-bold hover:underline cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Configured Shifts Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {shifts.map((s) => {
                const edit = editingShiftMap[s.id] || {
                  startTime: s.startTime,
                  endTime: s.endTime,
                  graceMinutes: s.graceMinutes,
                  name: s.name
                };

                return (
                  <div
                    key={s.id}
                    className="p-5 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-4 transition-all hover:border-emerald-300"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-slate-900 text-sm">{s.name}</span>
                        {s.isDefault && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                            Default Shift
                          </span>
                        )}
                      </div>

                      {shifts.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteShift(s.id, s.name)}
                          className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                          title={`Delete shift ${s.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">
                          Start Time
                        </label>
                        <input
                          type="time"
                          value={edit.startTime}
                          onChange={(e) =>
                            setEditingShiftMap({
                              ...editingShiftMap,
                              [s.id]: { ...edit, startTime: e.target.value }
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-mono text-xs focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">
                          End Time
                        </label>
                        <input
                          type="time"
                          value={edit.endTime}
                          onChange={(e) =>
                            setEditingShiftMap({
                              ...editingShiftMap,
                              [s.id]: { ...edit, endTime: e.target.value }
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-mono text-xs focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1">
                          Grace (mins)
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="60"
                          value={edit.graceMinutes}
                          onChange={(e) =>
                            setEditingShiftMap({
                              ...editingShiftMap,
                              [s.id]: { ...edit, graceMinutes: Number(e.target.value) }
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-mono text-xs focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </div>

                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between text-[11px] text-slate-600">
                      <span>Cutoff for On-Time Punch:</span>
                      <strong className="text-emerald-700 font-mono">
                        {getLateCutoffDisplay(edit.startTime, edit.graceMinutes)}
                      </strong>
                    </div>

                    <button
                      type="button"
                      disabled={shiftSavingId === s.id}
                      onClick={() => handleSaveShiftTiming(s.id)}
                      className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{shiftSavingId === s.id ? 'Updating...' : 'Update Shift Timing'}</span>
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Configure Additional Shift Form */}
            <form
              onSubmit={handleAddShift}
              className="p-5 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-3"
            >
              <h3 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-emerald-600" />
                Configure Additional Shift
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-1">
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Shift Name</label>
                  <input
                    type="text"
                    required
                    value={newShiftName}
                    onChange={(e) => setNewShiftName(e.target.value)}
                    placeholder="e.g. Night Assembly C"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 text-xs focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Start Time</label>
                  <input
                    type="time"
                    required
                    value={newShiftStart}
                    onChange={(e) => setNewShiftStart(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-mono text-xs focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">End Time</label>
                  <input
                    type="time"
                    required
                    value={newShiftEnd}
                    onChange={(e) => setNewShiftEnd(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-mono text-xs focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1">Grace Period (Mins)</label>
                  <input
                    type="number"
                    min="0"
                    max="60"
                    value={newShiftGrace}
                    onChange={(e) => setNewShiftGrace(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-mono text-xs focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={shiftSavingId === 'new'}
                  className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-md transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{shiftSavingId === 'new' ? 'Adding...' : 'Add Shift Policy'}</span>
                </button>
              </div>
            </form>

            {/* Industrial Attendance Policy Reference */}
            <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                Industry Standard Attendance Policy Rules
              </h4>
              <ul className="list-disc list-inside space-y-1 text-slate-600 text-[11px] leading-relaxed">
                <li>
                  <strong>Grace Period:</strong> Clocking in within <strong>{activeShift.graceMinutes} minutes</strong> of shift start marks <strong>PRESENT</strong>.
                </li>
                <li>
                  <strong>Late Entry:</strong> Clocking in after <strong>{activeShift.lateCutoff}</strong> is automatically marked <strong>LATE ENTRY</strong>.
                </li>
                <li>
                  <strong>Half Day:</strong> Employees working between <strong>4.0 and 7.5 hours</strong> are calculated as <strong>HALF DAY</strong>.
                </li>
                <li>
                  <strong>Full Day Present:</strong> Completing <strong>7.5+ hours</strong> of active working hours qualifies as <strong>PRESENT</strong>.
                </li>
                <li>
                  <strong>Unpunched / Absent:</strong> Any employee without punch logs or approved leave on a working day is marked <strong>ABSENT</strong>.
                </li>
              </ul>
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* TAB 4: CALENDAR YEAR HOLIDAYS */}
        {/* ==================================================================== */}
        {activeTab === 'holidays' && (
          <HolidayCalendarManager
            tenantSlug={tenantSlug}
            canManage={canManageAttendance}
            onHolidayChange={() => fetchAttendance(selectedDate)}
          />
        )}

        {/* Super Admin Edit Attendance Record Modal */}
        {editingRecord && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
            <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
              <div className="bg-slate-900 px-6 py-4 text-white flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Edit2 className="w-4 h-4 text-emerald-400" />
                  <h3 className="text-base font-bold">Edit Attendance Record (Super Admin)</h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingRecord(null);
                    setEditFeedback(null);
                  }}
                  className="text-white/80 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveAttendanceRecord} className="p-6 space-y-4 text-xs">
                {editFeedback && (
                  <div
                    className={`p-3 rounded-xl flex items-center gap-2 ${
                      editFeedback.type === 'success'
                        ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border border-rose-200 text-rose-800'
                    }`}
                  >
                    {editFeedback.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{editFeedback.message}</span>
                  </div>
                )}

                {/* Employee & Date (Header) */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                  <div>
                    <div className="font-extrabold text-slate-900 text-sm">{editingRecord.employeeName}</div>
                    <div className="text-[10px] text-slate-500 font-mono">Date: {editingRecord.date}</div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-200 text-slate-800">
                    Current: {editingRecord.status}
                  </span>
                </div>

                {/* Clock In / Out Times */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Clock In Time</label>
                    <input
                      type="text"
                      value={editClockIn}
                      onChange={(e) => setEditClockIn(e.target.value)}
                      placeholder="e.g. 10:00 AM"
                      className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 font-mono text-xs focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Clock Out Time</label>
                    <input
                      type="text"
                      value={editClockOut}
                      onChange={(e) => setEditClockOut(e.target.value)}
                      placeholder="e.g. 07:00 PM"
                      className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 font-mono text-xs focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                {/* Status & Hours */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Attendance Status</label>
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as AttendanceStatus)}
                      className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 text-xs focus:ring-2 focus:ring-emerald-500 font-bold"
                    >
                      <option value="PRESENT">PRESENT</option>
                      <option value="LATE_ENTRY">LATE ENTRY</option>
                      <option value="HALF_DAY">HALF DAY</option>
                      <option value="ON_LEAVE">ON LEAVE</option>
                      <option value="ABSENT">ABSENT</option>
                      <option value="HOLIDAY">WEEK OFF / HOLIDAY</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Working Hours (hrs)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="24"
                      value={editHours}
                      onChange={(e) => setEditHours(Number(e.target.value))}
                      className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 font-mono text-xs focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                {/* Assigned Shift */}
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Assigned Shift Policy</label>
                  <select
                    value={editShiftName}
                    onChange={(e) => setEditShiftName(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 text-xs focus:ring-2 focus:ring-emerald-500"
                  >
                    {shifts.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name} ({s.startTime} - {s.endTime}, {s.graceMinutes}m grace)
                      </option>
                    ))}
                  </select>
                </div>

                {/* Audit Note */}
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Method / Audit Note</label>
                  <input
                    type="text"
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="e.g. Regularized by Super Admin"
                    className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 text-xs focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingRecord(null);
                      setEditFeedback(null);
                    }}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={editSubmitting}
                    className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-md transition-all disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{editSubmitting ? 'Saving...' : 'Save Changes'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Super Admin Delete Confirmation Modal */}
        {deletingRecord && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
            <div className="bg-white rounded-2xl max-w-sm w-full shadow-2xl border border-slate-200 overflow-hidden">
              <div className="bg-rose-700 px-6 py-4 text-white flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Trash2 className="w-5 h-5 text-rose-200" />
                  <h3 className="text-base font-bold">Delete Attendance Record</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDeletingRecord(null)}
                  className="text-white/80 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-4 text-xs">
                <p className="text-slate-700 leading-relaxed">
                  Are you sure you want to delete the attendance punch for <strong>{deletingRecord.employeeName}</strong> on <strong>{deletingRecord.date}</strong>?
                </p>
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium leading-relaxed">
                  ⚠️ Deleting will clear all punch hours and reset this employee to <strong>Unpunched (Absent)</strong> for this date.
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setDeletingRecord(null)}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={deleteSubmitting}
                    onClick={handleConfirmDeleteRecord}
                    className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md transition-all disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{deleteSubmitting ? 'Deleting...' : 'Delete Record'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Super Admin Bulk Delete Confirmation Modal */}
        {isBulkDeleteModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
            <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
              <div className="bg-rose-700 px-6 py-4 text-white flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Trash2 className="w-5 h-5 text-rose-200" />
                  <h3 className="text-base font-bold">Delete Selected Records ({selectedRecordIds.length})</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsBulkDeleteModalOpen(false)}
                  className="text-white/80 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-4 text-xs">
                <p className="text-slate-700 leading-relaxed font-medium">
                  Are you sure you want to delete and reset <strong>{selectedRecordIds.length}</strong> attendance record(s) on <strong>{selectedDate}</strong>?
                </p>

                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] leading-relaxed">
                  ⚠️ This action will delete any recorded punches or shift times for all selected employees, resetting them to <strong>Unpunched (Absent)</strong>.
                </div>

                <div className="max-h-40 overflow-y-auto p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 space-y-1 font-mono text-[11px]">
                  {records
                    .filter((r) => selectedRecordIds.includes(r.id))
                    .map((r) => (
                      <div
                        key={r.id}
                        className="flex justify-between items-center py-1 border-b border-slate-100 last:border-0"
                      >
                        <span className="font-semibold text-slate-900 font-sans">{r.employeeName}</span>
                        <span className="text-[10px] text-slate-500">
                          {r.clockInTime ? `${r.clockInTime} - ${r.clockOutTime || 'In Progress'}` : 'Unpunched'}
                        </span>
                      </div>
                    ))}
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setIsBulkDeleteModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={bulkDeleting}
                    onClick={handleConfirmBulkDelete}
                    className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md transition-all disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{bulkDeleting ? 'Deleting...' : `Delete All ${selectedRecordIds.length} Records`}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Regularization Modal */}
        {isRegModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
            <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
              <div className="bg-emerald-700 px-6 py-4 text-white flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Send className="w-4 h-4 text-emerald-200" />
                  <h3 className="text-base font-bold">Request Attendance Regularization</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsRegModalOpen(false)}
                  className="text-white/80 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSubmitRegularization} className="p-6 space-y-4 text-xs">
                {regFeedback && (
                  <div
                    className={`p-3 rounded-xl flex items-center gap-2 ${
                      regFeedback.type === 'success'
                        ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border border-rose-200 text-rose-800'
                    }`}
                  >
                    {regFeedback.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{regFeedback.message}</span>
                  </div>
                )}

                {/* Employee Selection */}
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Employee *</label>
                  {isEmployeeOnly ? (
                    <div className="p-2.5 rounded-xl bg-slate-100 border border-slate-200 font-bold text-slate-800">
                      {user?.name || 'Employee'}
                    </div>
                  ) : (
                    <select
                      value={regEmpId}
                      onChange={(e) => setRegEmpId(e.target.value)}
                      className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 text-xs focus:ring-2 focus:ring-emerald-500"
                    >
                      {employees
                        .filter((e) => e.status !== 'EXITED' && e.status !== 'ARCHIVED' && e.status !== 'TERMINATED')
                        .map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.firstName} {e.lastName} ({e.employeeCode})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Date */}
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Attendance Date *</label>
                  <input
                    type="date"
                    required
                    value={regDate}
                    onChange={(e) => setRegDate(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 font-mono text-xs focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {/* Quick Full Day / Half Day Time Presets */}
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">Duration Preset</label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRegClockIn('10:00');
                        setRegClockOut('19:00');
                      }}
                      className="px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 text-slate-700 hover:text-emerald-800 font-bold text-[11px] transition-colors cursor-pointer"
                    >
                      Full Day (9h)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRegClockIn('10:00');
                        setRegClockOut('14:30');
                        setRegReasonCategory('Half Day / Time Adjustment');
                      }}
                      className="px-2.5 py-2 rounded-xl border border-purple-200 bg-purple-50/70 hover:bg-purple-100 text-purple-800 font-bold text-[11px] transition-colors cursor-pointer"
                    >
                      1st Half (0.5d)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRegClockIn('14:30');
                        setRegClockOut('19:00');
                        setRegReasonCategory('Half Day / Time Adjustment');
                      }}
                      className="px-2.5 py-2 rounded-xl border border-purple-200 bg-purple-50/70 hover:bg-purple-100 text-purple-800 font-bold text-[11px] transition-colors cursor-pointer"
                    >
                      2nd Half (0.5d)
                    </button>
                  </div>
                </div>

                {/* Times */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Clock In *</label>
                    <input
                      type="time"
                      required
                      value={regClockIn}
                      onChange={(e) => setRegClockIn(e.target.value)}
                      className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 font-mono text-xs focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Clock Out *</label>
                    <input
                      type="time"
                      required
                      value={regClockOut}
                      onChange={(e) => setRegClockOut(e.target.value)}
                      className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 font-mono text-xs focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                {/* Reason Category */}
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Reason Category *</label>
                  <select
                    value={regReasonCategory}
                    onChange={(e) => setRegReasonCategory(e.target.value)}
                    className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 text-xs focus:ring-2 focus:ring-emerald-500 font-semibold"
                  >
                    <option value="Late Entry / Grace Period Exemption">Late Entry / Grace Period Exemption (Waiver)</option>
                    <option value="Missed Punch / Forgot to Clock In or Out">Missed Punch (Forgot to Clock In / Out)</option>
                    <option value="Biometric Machine / Device Sync Glitch">Biometric Machine / Device Sync Glitch</option>
                    <option value="Official Duty / Client Site Visit">Official Duty / Client Site Visit (On-Duty)</option>
                    <option value="Work From Home / Remote Approval">Work From Home / Approved Remote Duty</option>
                    <option value="Technical Glitch / Internet Outage">Technical Glitch / Network Disruption</option>
                    <option value="Other Official Reason">Other Official Reason</option>
                  </select>
                  {regReasonCategory.includes('Late Entry') && (
                    <div className="mt-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] flex items-center gap-2">
                      <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span>Regularizing a late entry will convert status to on-time PRESENT and waive late arrival penalties.</span>
                    </div>
                  )}
                </div>

                {/* Remarks */}
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Notes / Explanation (Optional)</label>
                  <textarea
                    rows={2}
                    value={regRemarks}
                    onChange={(e) => setRegRemarks(e.target.value)}
                    placeholder="Provide details for your manager..."
                    className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 text-xs focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setIsRegModalOpen(false)}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                  >
                    Cancel
                  </button>

                  {canManageAttendance && (
                    <button
                      type="button"
                      disabled={regSubmitting}
                      onClick={(e) => handleSubmitRegularization(e, true)}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md transition-all disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                      title="Directly approve and regularize this attendance record"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{regSubmitting ? 'Processing...' : 'Approve & Regularize Instantly'}</span>
                    </button>
                  )}

                  <button
                    type="submit"
                    disabled={regSubmitting}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-md transition-all disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{regSubmitting ? 'Submitting...' : 'Submit Request'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Manager Review Modal */}
        {reviewingReg && reviewAction && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
            <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
              <div
                className={`px-6 py-4 text-white flex items-center justify-between ${
                  reviewAction === 'APPROVED' ? 'bg-emerald-700' : 'bg-rose-700'
                }`}
              >
                <div className="flex items-center gap-2">
                  {reviewAction === 'APPROVED' ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-200" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-rose-200" />
                  )}
                  <h3 className="text-base font-bold">
                    {reviewAction === 'APPROVED' ? 'Approve Regularization' : 'Reject Regularization'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReviewingReg(null);
                    setReviewAction(null);
                  }}
                  className="text-white/80 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-4 text-xs">
                {reviewFeedback && (
                  <div
                    className={`p-3 rounded-xl flex items-center gap-2 ${
                      reviewFeedback.type === 'success'
                        ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border border-rose-200 text-rose-800'
                    }`}
                  >
                    {reviewFeedback.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{reviewFeedback.message}</span>
                  </div>
                )}

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900 text-sm">{reviewingReg.employeeName}</span>
                    <span className="font-mono text-emerald-700 font-bold">{reviewingReg.attendanceDate}</span>
                  </div>
                  <div className="text-slate-600">
                    Requested Shift: <strong>{reviewingReg.requestedClockIn}</strong> to{' '}
                    <strong>{reviewingReg.requestedClockOut}</strong> (
                    {getRequestedHours(reviewingReg.requestedClockIn, reviewingReg.requestedClockOut)})
                  </div>
                  <div className="text-slate-700 pt-1 border-t border-slate-200/80">
                    <span className="font-semibold text-slate-500">Employee Note: </span>
                    {reviewingReg.reason}
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Manager Review Comments
                  </label>
                  <textarea
                    rows={3}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder={
                      reviewAction === 'APPROVED'
                        ? 'e.g. Approved - client site visit verified'
                        : 'e.g. Inconsistent with badge entry records'
                    }
                    className="w-full p-2.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-900 text-xs focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setReviewingReg(null);
                      setReviewAction(null);
                    }}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleReviewRegularization}
                    disabled={reviewSubmitting}
                    className={`px-5 py-2 rounded-xl text-white font-bold text-xs shadow-md transition-all disabled:opacity-50 flex items-center gap-1.5 cursor-pointer ${
                      reviewAction === 'APPROVED'
                        ? 'bg-emerald-600 hover:bg-emerald-700'
                        : 'bg-rose-600 hover:bg-rose-700'
                    }`}
                  >
                    {reviewAction === 'APPROVED' ? <Check className="w-4 h-4" /> : <X className="w-4 h-4" />}
                    <span>
                      {reviewSubmitting
                        ? 'Processing...'
                        : reviewAction === 'APPROVED'
                        ? 'Confirm Approval'
                        : 'Confirm Rejection'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
        {/* Verified Selfie & GPS Punch Proof Viewer Modal */}
        {viewingProof && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs">
            <div className="bg-white rounded-2xl max-w-sm w-full shadow-2xl border border-slate-200 overflow-hidden text-xs">
              <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Camera className="w-4 h-4 text-emerald-400" />
                  <h3 className="text-sm font-bold">Verified Attendance Proof</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingProof(null)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-5 space-y-4">
                {viewingProof.selfieDataUrl && (
                  <img
                    src={viewingProof.selfieDataUrl}
                    alt={`${viewingProof.employeeName} punch selfie`}
                    className="w-48 h-48 mx-auto rounded-2xl object-cover border border-slate-200 shadow-sm"
                  />
                )}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Employee:</span>
                    <strong className="text-slate-900">{viewingProof.employeeName}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Date &amp; Action:</span>
                    <strong className="font-mono text-slate-900">
                      {viewingProof.date} · Clock {viewingProof.action}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Logged Time:</span>
                    <strong className="font-mono text-emerald-700">{viewingProof.time}</strong>
                  </div>
                  {viewingProof.gps && (
                    <div className="flex justify-between items-center pt-1 border-t border-slate-200">
                      <span className="text-slate-500">GPS Location:</span>
                      <a
                        href={viewingProof.gps.mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono font-bold text-emerald-700 hover:underline"
                      >
                        <span>{viewingProof.gps.label}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setViewingProof(null)}
                  className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Mandatory Selfie + GPS Modal for ASM On-Field punches */}
        {currentEmp && selfieModalAction && (
          <PunchSelfieModal
            open={Boolean(selfieModalAction)}
            onClose={() => setSelfieModalAction(null)}
            action={selfieModalAction}
            tenantSlug={tenantSlug}
            companyName={tenant?.name}
            employeeId={currentEmp.id}
            employeeName={`${currentEmp.firstName} ${currentEmp.lastName}`.trim()}
            employeeCode={currentEmp.employeeCode}
            employeeEmail={currentEmp.workEmail}
            designationTitle={currentEmp.designationTitle}
            initialWorkMode={punchWorkMode}
            onSuccess={async () => {
              await fetchAttendance(selectedDate);
              window.dispatchEvent(new Event('hrms-attendance-punch'));
            }}
          />
        )}
      </div>
    </RoleGuard>
  );
}

export default function TenantAttendancePage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-slate-500 font-mono">Loading Attendance Engine...</div>}>
      <AttendanceContent />
    </Suspense>
  );
}
