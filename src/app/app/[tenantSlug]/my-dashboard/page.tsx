'use client';

import React, { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Clock,
  Calendar,
  CreditCard,
  FileText,
  AlertCircle,
  CheckCircle2,
  Download,
  ShieldCheck,
  Send,
  Sparkles,
  Users,
  Camera,
  Share2,
  Copy,
  Check,
  X
} from 'lucide-react';
import { Employee, Shift, LeaveType, LeaveApplication, SalarySlip, Holiday, EmployeeDocument, Tenant } from '@/lib/types';
import { useCurrentUser } from '@/lib/auth/useCurrentUser';
import MonthlyAttendanceCalendar from '@/components/MonthlyAttendanceCalendar';
import HighlightedHolidaysCard from '@/components/HighlightedHolidaysCard';
import PunchSelfieModal from '@/components/PunchSelfieModal';
import {
  captureMandatoryGps,
  buildPunchWhatsAppText,
  openWhatsAppShare,
  GpsLocationProof,
  PunchWorkMode,
  isAsmEmployee,
  parseGpsFromNotes,
  parseWorkModeFromNotes,
  hasSelfieFromNotes
} from '@/lib/punchProof';
import { downloadPayslipPDF } from '@/lib/pdf/generatePayslipPDF';
import { downloadDocumentPDF } from '@/lib/pdf/generateDocumentPDF';

export default function EmployeeSelfServiceDashboard() {
  const params = useParams();
  const tenantSlug = params.tenantSlug as string;
  const { user, isEmployeeOnly, loading: authLoading } = useCurrentUser(tenantSlug);

  const [loading, setLoading] = useState(true);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [selectedEmpId, setSelectedEmpId] = useState<string>('');
  
  // Data for active employee
  const [currentEmp, setCurrentEmp] = useState<Employee | null>(null);
  const [shift, setShift] = useState<Shift | null>(null);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<LeaveType[]>([]);
  const [leaveApps, setLeaveApps] = useState<LeaveApplication[]>([]);
  const [payslips, setPayslips] = useState<SalarySlip[]>([]);
  const [documents, setDocuments] = useState<EmployeeDocument[]>([]);
  const [teamStats, setTeamStats] = useState({
    presentToday: 0,
    pendingLeaves: 0,
    pendingRegs: 0
  });
  
  // Live ticking clock
  const [currentTime, setCurrentTime] = useState<Date | null>(null);

  // Punch Clock State
  const [isClockedIn, setIsClockedIn] = useState(false);
  const [clockInTime, setClockInTime] = useState<string | null>(null);
  const [clockOutTime, setClockOutTime] = useState<string | null>(null);
  const [punchLoading, setPunchLoading] = useState(false);
  const [punchMessage, setPunchMessage] = useState<string | null>(null);
  const [punchWorkMode, setPunchWorkMode] = useState<PunchWorkMode>('OFFICE');
  const [lastPunchGps, setLastPunchGps] = useState<GpsLocationProof | null>(null);
  const [lastPunchWorkMode, setLastPunchWorkMode] = useState<PunchWorkMode>('OFFICE');
  const [lastPunchHasSelfie, setLastPunchHasSelfie] = useState(false);
  const [todayStatus, setTodayStatus] = useState<string | undefined>(undefined);
  const [selfieModalOpen, setSelfieModalOpen] = useState(false);
  const [receiptCopied, setReceiptCopied] = useState(false);
  const [calendarKey, setCalendarKey] = useState(0);
  const [activeShift, setActiveShift] = useState<{
    id: string;
    name: string;
    startTime: string;
    endTime: string;
    graceMinutes: number;
    formattedStart: string;
    formattedEnd: string;
    lateCutoff: string;
  } | null>(null);

  // Apply Leave Modal State
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [selectedLeaveTypeId, setSelectedLeaveTypeId] = useState('');
  const [leaveStartDate, setLeaveStartDate] = useState('');
  const [leaveEndDate, setLeaveEndDate] = useState('');
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [halfDayPeriod, setHalfDayPeriod] = useState<'FIRST_HALF' | 'SECOND_HALF'>('FIRST_HALF');
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveSubmitting, setLeaveSubmitting] = useState(false);
  const [leaveFeedback, setLeaveFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Payslip Modal State
  const [viewingSlip, setViewingSlip] = useState<SalarySlip | null>(null);

  // Live timer tick
  useEffect(() => {
    setCurrentTime(new Date());
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Standard statutory fallback leave types
  const fallbackLeaveTypes: LeaveType[] = [
    {
      id: `lt-${tenantSlug}-cl`,
      tenantId: tenant?.id || '',
      name: 'Casual Leave (CL)',
      code: 'CL',
      daysPerYear: 12,
      color: '#3B82F6',
      isPaid: true
    },
    {
      id: `lt-${tenantSlug}-sl`,
      tenantId: tenant?.id || '',
      name: 'Sick / Medical Leave (SL)',
      code: 'SL',
      daysPerYear: 10,
      color: '#EF4444',
      isPaid: true
    },
    {
      id: `lt-${tenantSlug}-pl`,
      tenantId: tenant?.id || '',
      name: 'Privilege Leave (PL)',
      code: 'PL',
      daysPerYear: 18,
      color: '#10B981',
      isPaid: true
    }
  ];

  const activeLeaveTypes = leaveTypes.length > 0 ? leaveTypes : fallbackLeaveTypes;

  // Fetch all initial data
  const loadDashboardData = async () => {
    try {
      setLoading(true);
      const empRes = await fetch(`/api/tenants/${tenantSlug}/employees?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache, no-store' }
      });
      const empJson = await empRes.json();
      
      if (empJson.success) {
        setTenant(empJson.data.tenant);
        const emps: Employee[] = empJson.data.employees || [];
        setEmployees(emps);
        
        // Find matching employee for current user
        let matchedEmp: Employee | undefined;
        if (user) {
          const userFirst = user.name?.toLowerCase().split(' ')[0] || '';
          const founderEmails = ['rajnish.chauhan@goodwinbatteries.com', 'rajnish.goodwinbatteries@gmail.com'];
          const isFounderUser = Boolean(user.email && founderEmails.includes(user.email.toLowerCase()));
          matchedEmp = emps.find(
            (e) =>
              (user.email && e.workEmail?.toLowerCase() === user.email.toLowerCase()) ||
              (user.id && (e.userId === user.id || e.id === user.id)) ||
              (user.name && `${e.firstName} ${e.lastName}`.toLowerCase() === user.name.toLowerCase()) ||
              (userFirst && e.firstName.toLowerCase() === userFirst) ||
              (isFounderUser && (founderEmails.includes(e.workEmail?.toLowerCase() || '') || ['director', 'founder', 'owner'].includes((e.designationTitle || '').toLowerCase())))
          );
        }

        if (!matchedEmp && user) {
          // Synthesize profile from authenticated user so no wrong name is ever displayed
          const nameTokens = (user.name || 'Owner').trim().split(' ');
          const fName = nameTokens[0];
          const lName = nameTokens.slice(1).join(' ') || '';
          const founderEmails = ['rajnish.chauhan@goodwinbatteries.com', 'rajnish.goodwinbatteries@gmail.com'];
          const isOwnerUser = Boolean(
            user.isSuperAdmin ||
            !isEmployeeOnly ||
            (user.email && founderEmails.includes(user.email.toLowerCase())) ||
            user.email?.toLowerCase().includes('admin')
          );

          matchedEmp = {
            id: `emp-user-${user.id || 'current'}`,
            tenantId: empJson.data.tenant?.id || 'tenant-goodwin-batteries-fleet',
            userId: user.id,
            employeeCode: isOwnerUser ? 'GB-OWNER' : 'GB-1001',
            firstName: fName,
            lastName: lName,
            workEmail: user.email || 'rajnish.chauhan@goodwinbatteries.com',
            personalEmail: user.email,
            phone: '+91 98450 00100',
            gender: 'MALE',
            joiningDate: '2024-01-01',
            departmentId: 'dept-exec',
            departmentName: isOwnerUser ? 'Executive & Operations' : 'General Operations',
            designationId: 'desig-exec',
            designationTitle: isOwnerUser ? 'Company Owner & Managing Director' : 'Team Member',
            reportingManagerName: isOwnerUser ? 'Board of Directors' : 'Executive Lead',
            employmentType: 'FULL_TIME',
            status: 'ACTIVE',
            monthlySalary: isOwnerUser ? 350000 : 50000,
            workLocation: 'Indore Facility',
            shiftName: 'General Day Shift',
            loginStatus: 'ACCEPTED',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          };
        } else if (!matchedEmp && emps.length > 0) {
          matchedEmp = emps[0];
        }

        if (matchedEmp) {
          setSelectedEmpId(matchedEmp.id);
          setCurrentEmp(matchedEmp);
          await loadEmployeeDetails(matchedEmp.id);
        }
      }
    } catch (err) {
      console.error('Failed to load ESS data', err);
    } finally {
      setLoading(false);
    }
  };

  const loadEmployeeDetails = async (empId: string) => {
    try {
      const now = new Date();
      const localToday = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

      const [attRes, leavesRes, payRes, docRes] = await Promise.all([
        fetch(`/api/tenants/${tenantSlug}/attendance?date=${localToday}&t=${Date.now()}`, {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache, no-store' }
        }),
        fetch(`/api/tenants/${tenantSlug}/leaves?t=${Date.now()}`, {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache, no-store' }
        }),
        fetch(`/api/tenants/${tenantSlug}/payroll?t=${Date.now()}`, {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache, no-store' }
        }),
        fetch(`/api/tenants/${tenantSlug}/documents?employeeId=${empId}&t=${Date.now()}`, {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache, no-store' }
        })
      ]);

      const [attJson, leavesJson, payJson, docJson] = await Promise.all([
        attRes.json().catch(() => ({})),
        leavesRes.json().catch(() => ({})),
        payRes.json().catch(() => ({})),
        docRes.json().catch(() => ({}))
      ]);

      // 1. Process attendance, holidays & team stats
      if (attJson.success) {
        if (attJson.data?.stats?.activeShift) {
          setActiveShift(attJson.data.stats.activeShift);
        }
        if (Array.isArray(attJson.data?.holidays)) {
          setHolidays(attJson.data.holidays);
        }
        const records = attJson.data?.records || [];
        const roster = attJson.data?.roster || [];
        const monthRecs = attJson.data?.monthRecords || [];
        const allRegs = attJson.data?.regularizations || [];
        const presentCount = records.filter(
          (r: any) => r.status === 'PRESENT' || r.status === 'LATE_ENTRY' || r.status === 'HALF_DAY'
        ).length;
        const pendingRegsCount = allRegs.filter((r: any) => r.status === 'PENDING').length;
        setTeamStats((prev) => ({
          ...prev,
          presentToday: presentCount,
          pendingRegs: pendingRegsCount
        }));

        const todayRec =
          records.find((r: any) => r.employeeId === empId && r.date === localToday) ||
          roster.find((r: any) => r.employeeId === empId && r.date === localToday && (r.clockInTime || r.clockOutTime)) ||
          monthRecs.find((r: any) => r.employeeId === empId && r.date === localToday);

        if (todayRec && todayRec.clockInTime) {
          setIsClockedIn(!todayRec.clockOutTime);
          setClockInTime(todayRec.clockInTime || null);
          setClockOutTime(todayRec.clockOutTime || null);
          setTodayStatus(todayRec.status);
          const parsedGps = parseGpsFromNotes(todayRec.notes);
          if (parsedGps) setLastPunchGps(parsedGps);
          setLastPunchWorkMode(parseWorkModeFromNotes(todayRec.notes));
          setLastPunchHasSelfie(hasSelfieFromNotes(todayRec.notes));
        } else {
          setIsClockedIn(false);
          setClockInTime(null);
          setClockOutTime(null);
          setTodayStatus(undefined);
        }
      }

      // 2. Process leaves
      if (leavesJson.success) {
        const fetchedTypes = leavesJson.data?.leaveTypes || [];
        setLeaveTypes(fetchedTypes);

        const effectiveTypes = fetchedTypes.length > 0 ? fetchedTypes : fallbackLeaveTypes;
        if (effectiveTypes.length > 0) {
          setSelectedLeaveTypeId((prev) => prev || effectiveTypes[0].id);
        }

        const allApps: LeaveApplication[] = leavesJson.data?.applications || [];
        setTeamStats((prev) => ({
          ...prev,
          pendingLeaves: allApps.filter((a) => a.status === 'PENDING').length
        }));
        setLeaveApps(allApps.filter((a: LeaveApplication) => a.employeeId === empId));
      }

      // 3. Process payslips
      if (payJson.success) {
        const empSlips = (payJson.data?.slips || []).filter((s: SalarySlip) => s.employeeId === empId);
        setPayslips(empSlips);
      }

      // 4. Process documents
      if (docJson.success) {
        setDocuments(docJson.data?.documents || []);
      }
    } catch (err) {
      console.error('Error fetching employee sub-resources', err);
    }
  };

  useEffect(() => {
    if (tenantSlug && !authLoading) {
      loadDashboardData();
    }
  }, [tenantSlug, authLoading, user?.email, user?.id]);

  // Synchronize dashboard whenever a punch is recorded from top navbar or attendance page
  useEffect(() => {
    const handlePunchEvent = () => {
      if (selectedEmpId) {
        loadEmployeeDetails(selectedEmpId);
      }
    };
    window.addEventListener('hrms-attendance-punch', handlePunchEvent);
    return () => {
      window.removeEventListener('hrms-attendance-punch', handlePunchEvent);
    };
  }, [selectedEmpId, tenantSlug]);

  const handleSwitchEmployee = (empId: string) => {
    setSelectedEmpId(empId);
    setPunchMessage(null);
    setIsClockedIn(false);
    setClockInTime(null);
    setClockOutTime(null);
    
    const emp = employees.find((e) => e.id === empId);
    if (emp) {
      setCurrentEmp(emp);
      loadEmployeeDetails(empId);
    }
  };

  const handlePunch = async (action: 'IN' | 'OUT') => {
    if (!currentEmp) return;

    // ASM On-Field punches require live Selfie + GPS via modal
    if (punchWorkMode === 'ON_FIELD' && isAsmEmployee(currentEmp.designationTitle)) {
      setPunchMessage('ASM On-Field policy requires a live Selfie + GPS. Opening verification camera...');
      setSelfieModalOpen(true);
      return;
    }

    setPunchLoading(true);
    setPunchMessage('Detecting mandatory GPS location...');

    const now = new Date();
    const timeNow = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const clientDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const userTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';

    try {
      const gpsResult = await captureMandatoryGps(7000);
      if (!gpsResult.gps) {
        setPunchMessage(
          gpsResult.error || 'GPS is mandatory to punch. Please turn on Location/GPS and allow browser access.'
        );
        return;
      }

      const res = await fetch(`/api/tenants/${tenantSlug}/attendance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId: currentEmp.id,
          employeeEmail: currentEmp.workEmail,
          action,
          workMode: punchWorkMode,
          notes: `${action === 'IN' ? 'Keka Web Punch-In' : 'Keka Web Punch-Out'}${punchWorkMode === 'ON_FIELD' ? ' (On Field)' : ''}`,
          clientTime: timeNow,
          clientDate,
          timezone: userTz,
          gps: gpsResult.gps
        })
      });

      const json = await res.json();
      if (json.success) {
        const returnedRec = json.data;
        setLastPunchGps(gpsResult.gps);
        setLastPunchWorkMode(punchWorkMode);
        setLastPunchHasSelfie(false);
        setTodayStatus(returnedRec?.status);
        if (action === 'IN') {
          setIsClockedIn(true);
          setClockInTime(returnedRec?.clockInTime || timeNow);
          setClockOutTime(null);
          setPunchMessage(`Successfully clocked IN at ${returnedRec?.clockInTime || timeNow}. Have a productive day!`);
        } else {
          setIsClockedIn(false);
          setClockOutTime(returnedRec?.clockOutTime || timeNow);
          setPunchMessage(`Successfully clocked OUT at ${returnedRec?.clockOutTime || timeNow}. Have a great evening!`);
        }

        // Seamlessly update monthRecords & attendance history
        setCalendarKey((k) => k + 1);
        window.dispatchEvent(new Event('hrms-attendance-punch'));
      } else {
        setPunchMessage(json.error || 'Failed to record punch.');
      }
    } catch (err) {
      setPunchMessage('Failed to record punch. Please check your network connection.');
    } finally {
      setPunchLoading(false);
      setTimeout(() => setPunchMessage(null), 7000);
    }
  };

  const handleApplyLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentEmp) return;
    setLeaveSubmitting(true);
    setLeaveFeedback(null);

    try {
      const finalEndDate = isHalfDay ? leaveStartDate : leaveEndDate;
      if (!isHalfDay) {
        const start = new Date(leaveStartDate);
        const end = new Date(leaveEndDate);
        if (end < start) {
          setLeaveFeedback({ type: 'error', message: 'End date cannot be earlier than start date.' });
          setLeaveSubmitting(false);
          return;
        }
      }

      const diffDays = isHalfDay
        ? 0.5
        : Math.max(
            1,
            Math.ceil(
              (new Date(leaveEndDate).getTime() - new Date(leaveStartDate).getTime()) /
                (1000 * 3600 * 24)
            ) + 1
          );

      const targetLeaveTypeId = selectedLeaveTypeId || activeLeaveTypes[0]?.id;

      const res = await fetch(`/api/tenants/${tenantSlug}/leaves`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId: currentEmp.id,
          leaveTypeId: targetLeaveTypeId,
          startDate: leaveStartDate,
          endDate: finalEndDate,
          totalDays: diffDays,
          isHalfDay,
          halfDayPeriod: isHalfDay ? halfDayPeriod : undefined,
          reason: leaveReason
        })
      });

      const json = await res.json();
      if (json.success) {
        setLeaveReason('');
        setLeaveStartDate('');
        setLeaveEndDate('');
        setIsHalfDay(false);
        setLeaveModalOpen(false);
        await loadEmployeeDetails(currentEmp.id);
      } else {
        setLeaveFeedback({ type: 'error', message: json.error || 'Failed to submit leave request.' });
      }
    } catch (err) {
      setLeaveFeedback({ type: 'error', message: 'Network error submitting leave request.' });
    } finally {
      setLeaveSubmitting(false);
    }
  };

  const openLeaveModal = (halfDayMode: boolean) => {
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    setLeaveFeedback(null);
    setIsHalfDay(halfDayMode);
    setHalfDayPeriod('FIRST_HALF');
    setLeaveStartDate(todayIso);
    setLeaveEndDate(todayIso);
    setLeaveReason('');
    setLeaveModalOpen(true);
  };

  if (loading || !currentEmp) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] text-slate-500">
        <div className="flex items-center gap-3 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <div className="w-5 h-5 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin"></div>
          <span className="text-sm font-semibold text-slate-700">Loading Dashboard...</span>
        </div>
      </div>
    );
  }

  // Monthly paid leave summary (1.5 days/month default, rest unpaid)
  const nowDate = currentTime || new Date();
  const todayIsoStr = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`;
  const currentMonthKey = todayIsoStr.slice(0, 7);
  const monthlyPaidLimit = tenant?.monthlyPaidLeaveLimit ?? 1.5;
  const approvedMonthLeaveDays = Number(
    leaveApps
      .filter(
        (a) =>
          a.status === 'APPROVED' &&
          (a.startDate?.startsWith(currentMonthKey) || a.endDate?.startsWith(currentMonthKey))
      )
      .reduce((sum, a) => sum + (Number(a.totalDays) || 0), 0)
      .toFixed(1)
  );
  const paidLeaveUsedMonth = Number(Math.min(approvedMonthLeaveDays, monthlyPaidLimit).toFixed(1));
  const paidLeaveLeftMonth = Number(Math.max(0, monthlyPaidLimit - paidLeaveUsedMonth).toFixed(1));
  const unpaidLeaveMonth = Number(Math.max(0, approvedMonthLeaveDays - monthlyPaidLimit).toFixed(1));

  // Next highlighted upcoming holiday
  const sortedHolidays = [...holidays].sort((a, b) => a.date.localeCompare(b.date));
  const nextHoliday = sortedHolidays.find((h) => h.date >= todayIsoStr) || sortedHolidays[sortedHolidays.length - 1] || null;
  const daysToNextHoliday = (() => {
    if (!nextHoliday) return null;
    const [y1, m1, d1] = todayIsoStr.split('-').map(Number);
    const [y2, m2, d2] = nextHoliday.date.split('-').map(Number);
    if (!y1 || !y2) return null;
    return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
  })();

  const greetingText =
    nowDate.getHours() < 12 ? 'Good Morning' : nowDate.getHours() < 17 ? 'Good Afternoon' : 'Good Evening';

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12 font-sans">
      {/* Simple Unified Header + Quick Actions */}
      <div className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 font-extrabold text-lg shadow-2xs">
              {(user?.name || currentEmp.firstName).split(' ').map((n) => n[0]).slice(0, 2).join('')}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">
                  {greetingText}, {currentEmp.firstName}
                </h1>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                  {currentEmp.employeeCode}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                <span className="font-semibold text-slate-700">{currentEmp.designationTitle}</span> &bull; {currentEmp.departmentName} &bull;{' '}
                {nowDate.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}
              </p>
            </div>
          </div>

          {!isEmployeeOnly && employees.length > 1 && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-500 font-semibold">View as:</span>
              <select
                value={selectedEmpId}
                onChange={(e) => handleSwitchEmployee(e.target.value)}
                className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 cursor-pointer"
              >
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.firstName} {emp.lastName} ({emp.employeeCode})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Instant 1-Click Action Buttons for Everyone */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2.5">
          {/* Work Mode Toggle (Office vs On Field) */}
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

          {!isClockedIn ? (
            <button
              type="button"
              disabled={punchLoading}
              onClick={() => handlePunch('IN')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition-all cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{punchLoading ? 'Verifying GPS...' : clockOutTime ? 'Clock In Again' : 'Clock In Now'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={punchLoading}
              onClick={() => handlePunch('OUT')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-xs transition-all cursor-pointer disabled:opacity-50"
            >
              <Clock className="w-4 h-4" />
              <span>{punchLoading ? 'Verifying GPS...' : 'Clock Out Now'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSelfieModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
            title="Clock In/Out with live Selfie + GPS location proof"
          >
            <Camera className="w-4 h-4 text-emerald-400" />
            <span>Selfie + GPS Punch</span>
          </button>

          {(isClockedIn || clockOutTime) && (
            <>
              <button
                type="button"
                onClick={() => {
                  const text = buildPunchWhatsAppText({
                    companyName: tenant?.name,
                    employeeName: `${currentEmp.firstName} ${currentEmp.lastName}`.trim(),
                    employeeCode: currentEmp.employeeCode,
                    date: todayIsoStr,
                    action: isClockedIn ? 'IN' : 'OUT',
                    clockInTime,
                    clockOutTime,
                    status: todayStatus,
                    workMode: lastPunchWorkMode,
                    gps: lastPunchGps,
                    hasSelfie: lastPunchHasSelfie
                  });
                  openWhatsAppShare(text);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold text-xs transition-all cursor-pointer"
                title="Share verified text punch receipt on WhatsApp (no screenshot upload needed!)"
              >
                <Share2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Share Punch to WhatsApp</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const text = buildPunchWhatsAppText({
                    companyName: tenant?.name,
                    employeeName: `${currentEmp.firstName} ${currentEmp.lastName}`.trim(),
                    employeeCode: currentEmp.employeeCode,
                    date: todayIsoStr,
                    action: isClockedIn ? 'IN' : 'OUT',
                    clockInTime,
                    clockOutTime,
                    status: todayStatus,
                    workMode: lastPunchWorkMode,
                    gps: lastPunchGps,
                    hasSelfie: lastPunchHasSelfie
                  });
                  try {
                    await navigator.clipboard.writeText(text);
                    setReceiptCopied(true);
                    setTimeout(() => setReceiptCopied(false), 2500);
                  } catch {
                    // ignore
                  }
                }}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-bold text-xs transition-all cursor-pointer"
                title="Copy verified punch receipt text"
              >
                {receiptCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-slate-500" />}
                <span>{receiptCopied ? 'Copied!' : 'Copy Receipt'}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => openLeaveModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
          >
            <Clock className="w-4 h-4" />
            <span>Apply Half Day (0.5d)</span>
          </button>

          <button
            type="button"
            onClick={() => openLeaveModal(false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-bold text-xs transition-all cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Apply Leave</span>
          </button>

          <Link
            href={`/app/${tenantSlug}/attendance?tab=regularizations&action=request`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 font-bold text-xs transition-all"
          >
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <span>Regularize Punch</span>
          </Link>

          <Link
            href={`/app/${tenantSlug}/leaves?tab=holidays`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 font-bold text-xs transition-all ml-auto"
          >
            <Sparkles className="w-3.5 h-3.5 text-purple-600" />
            <span>Holiday List ({holidays.length})</span>
          </Link>
        </div>

        {punchMessage && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold text-center animate-fade-in">
            {punchMessage}
          </div>
        )}
      </div>

      {/* 4 Simple At-a-Glance Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Today's Status */}
        <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-xs space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <span>Today&apos;s Status</span>
            <Clock className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-lg font-extrabold text-slate-900">
            {isClockedIn ? (
              <span className="text-emerald-700">Clocked In</span>
            ) : clockOutTime ? (
              <span className="text-blue-700">Shift Done</span>
            ) : (
              <span className="text-slate-600">Not Punched In</span>
            )}
          </div>
          <div className="text-[11px] text-slate-500 font-medium font-mono">
            {clockInTime ? `In: ${clockInTime}${clockOutTime ? ` · Out: ${clockOutTime}` : ''}` : activeShift ? `${activeShift.formattedStart} – ${activeShift.formattedEnd}` : '10:00 AM – 07:00 PM'}
          </div>
        </div>

        {/* Card 2: Monthly Paid Leave Cap */}
        <Link
          href={`/app/${tenantSlug}/leaves`}
          className="p-4 rounded-2xl bg-white border border-slate-200/90 hover:border-emerald-300 shadow-xs space-y-1.5 transition-all"
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <span>Paid Leave ({currentMonthKey})</span>
            <Calendar className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-lg font-extrabold text-slate-900 font-mono">
            {paidLeaveLeftMonth}d <span className="text-xs font-semibold text-slate-500">left of {monthlyPaidLimit}d</span>
          </div>
          <div className="text-[11px] font-medium flex items-center gap-2">
            <span className="text-emerald-700">Used: {paidLeaveUsedMonth}d</span>
            {unpaidLeaveMonth > 0 ? (
              <span className="text-rose-600 font-bold">· Unpaid: {unpaidLeaveMonth}d</span>
            ) : (
              <span className="text-slate-400">· Excess = Unpaid</span>
            )}
          </div>
        </Link>

        {/* Card 3: Highlighted Next Holiday */}
        <Link
          href={`/app/${tenantSlug}/leaves?tab=holidays`}
          className="p-4 rounded-2xl bg-gradient-to-br from-purple-600 via-fuchsia-600 to-indigo-600 text-white shadow-sm hover:shadow-md space-y-1.5 transition-all"
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-purple-100">
            <span>Next Holiday</span>
            <Sparkles className="w-4 h-4 text-yellow-200" />
          </div>
          <div className="text-base font-extrabold truncate" title={nextHoliday?.name || 'No upcoming holiday'}>
            {nextHoliday ? nextHoliday.name : 'No Upcoming Holiday'}
          </div>
          <div className="text-[11px] text-purple-100 font-semibold flex items-center justify-between">
            <span className="font-mono">{nextHoliday?.date || '—'}</span>
            {daysToNextHoliday !== null && daysToNextHoliday >= 0 && (
              <span className="px-2 py-0.5 rounded-full bg-white/20 text-white text-[10px] font-extrabold">
                {daysToNextHoliday === 0 ? 'Today!' : daysToNextHoliday === 1 ? 'Tomorrow' : `In ${daysToNextHoliday}d`}
              </span>
            )}
          </div>
        </Link>

        {/* Card 4: Latest Salary Slip */}
        <div className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-xs space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <span>Latest Salary</span>
            <CreditCard className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-lg font-extrabold text-emerald-700 font-mono">
            {payslips.length > 0 ? `₹${payslips[0].netPay.toLocaleString()}` : '—'}
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 font-medium">
            <span>{payslips.length > 0 ? `${payslips[0].month} · ${payslips[0].paymentStatus}` : 'No slip yet'}</span>
            {payslips.length > 0 && (
              <button
                type="button"
                onClick={() => downloadPayslipPDF(payslips[0], tenant, currentEmp)}
                className="text-emerald-700 hover:underline font-bold cursor-pointer"
              >
                PDF &darr;
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Team Quick Summary Strip (Visible to Admin / HR / Manager only) */}
      {!isEmployeeOnly && (
        <div className="p-3.5 rounded-2xl bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 font-bold">
            <Users className="w-4 h-4 text-emerald-400" />
            <span>Team Today:</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 sm:gap-5">
            <Link href={`/app/${tenantSlug}/employees`} className="hover:text-emerald-300 transition-colors">
              Staff: <strong className="font-mono text-white">{employees.length}</strong>
            </Link>
            <Link href={`/app/${tenantSlug}/attendance`} className="hover:text-emerald-300 transition-colors">
              Present: <strong className="font-mono text-emerald-400">{teamStats.presentToday}</strong>
            </Link>
            <Link href={`/app/${tenantSlug}/leaves`} className="hover:text-amber-300 transition-colors">
              Pending Leaves: <strong className="font-mono text-amber-400">{teamStats.pendingLeaves}</strong>
            </Link>
            <Link href={`/app/${tenantSlug}/attendance?tab=regularizations`} className="hover:text-purple-300 transition-colors">
              Pending Regularizations: <strong className="font-mono text-purple-300">{teamStats.pendingRegs}</strong>
            </Link>
          </div>
        </div>
      )}

      {/* Main Grid: Highlighted Holidays + Leave Balances & Requests */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Highlighted Holidays + Live Clock */}
        <div className="lg:col-span-1 space-y-6">
          <HighlightedHolidaysCard holidays={holidays} tenantSlug={tenantSlug} compact={false} />

          {/* Compact Payslip & Documents Card */}
          <div className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <CreditCard className="w-4 h-4 text-emerald-600" />
                <span>Salary &amp; Documents</span>
              </h3>
              {payslips.length > 0 && (
                <button
                  type="button"
                  onClick={() => setViewingSlip(payslips[0])}
                  className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                >
                  View Slip
                </button>
              )}
            </div>

            {payslips.length > 0 ? (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-slate-900">{payslips[0].month} Payslip</div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    Payable: {payslips[0].payableDays ?? payslips[0].totalCalendarDays ?? 30}d · LOP: {payslips[0].lopDays ?? 0}d
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => downloadPayslipPDF(payslips[0], tenant, currentEmp)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3 h-3" /> PDF
                </button>
              </div>
            ) : (
              <div className="text-xs text-slate-500 py-2">No salary slip generated yet.</div>
            )}

            {documents.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-100">
                {documents.slice(0, 3).map((doc) => (
                  <div key={doc.id} className="flex items-center justify-between text-xs py-1">
                    <span className="font-medium text-slate-700 truncate pr-2">{doc.title}</span>
                    <button
                      type="button"
                      onClick={() => downloadDocumentPDF(doc, tenant)}
                      className="text-slate-500 hover:text-emerald-700 cursor-pointer"
                      title="Download document"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Leave Balances & Recent Requests */}
        <div className="lg:col-span-2 p-6 rounded-2xl bg-white border border-slate-200/90 shadow-xs flex flex-col justify-between space-y-6">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-emerald-600" />
                  Leave Balances &amp; Half-Day Requests
                </h2>
                <p className="text-xs text-slate-500 font-medium">
                  Available annual leaves for {tenant?.financialYear || 'January - December'} ·{' '}
                  <span className="text-rose-600 font-semibold">
                    Max {monthlyPaidLimit}d/mo Paid (Rest Unpaid)
                  </span>
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openLeaveModal(true)}
                  className="px-3 py-2 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Half Day (0.5d)</span>
                </button>
                <button
                  type="button"
                  onClick={() => openLeaveModal(false)}
                  className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Apply Leave</span>
                </button>
              </div>
            </div>

            {/* Dynamic Leave Types Balances (Available, Used, Pending) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {activeLeaveTypes.map((lt) => {
                const empApps = leaveApps.filter(
                  (app) =>
                    app.leaveTypeId === lt.id ||
                    app.leaveTypeName?.toLowerCase().includes(lt.code.toLowerCase())
                );
                const usedDays = empApps
                  .filter((app) => app.status === 'APPROVED')
                  .reduce((sum, app) => sum + (Number(app.totalDays) || 0), 0);
                const pendingDays = empApps
                  .filter((app) => app.status === 'PENDING')
                  .reduce((sum, app) => sum + (Number(app.totalDays) || 0), 0);
                const availableDays = Math.max(0, lt.daysPerYear - usedDays - pendingDays);

                const usedPct = lt.daysPerYear > 0 ? Math.min(100, Math.round((usedDays / lt.daysPerYear) * 100)) : 0;
                const pendingPct = lt.daysPerYear > 0 ? Math.min(100, Math.round((pendingDays / lt.daysPerYear) * 100)) : 0;

                return (
                  <div key={lt.id} className="p-4 rounded-xl bg-slate-50/90 border border-slate-200/90 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-slate-800 font-bold">{lt.name}</span>
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                        {lt.code}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between">
                      <div>
                        <span className="text-2xl font-black text-emerald-700 font-mono">{availableDays}</span>
                        <span className="text-xs text-slate-500 font-medium ml-1">Days Left</span>
                      </div>
                      <span className="text-[11px] text-slate-500 font-medium">Quota: {lt.daysPerYear}d</span>
                    </div>

                    {/* Multi-segmented Progress Bar */}
                    <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden flex">
                      <div
                        style={{ width: `${usedPct}%` }}
                        className="bg-emerald-500 h-full transition-all"
                        title={`Used: ${usedDays}d`}
                      />
                      <div
                        style={{ width: `${pendingPct}%` }}
                        className="bg-amber-400 h-full transition-all"
                        title={`Pending: ${pendingDays}d`}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-slate-500 pt-0.5 font-medium">
                      <span>Used: <strong className="text-slate-700">{usedDays}d</strong></span>
                      <span>Pending: <strong className="text-amber-700">{pendingDays}d</strong></span>
                      <span>Avail: <strong className="text-emerald-700">{availableDays}d</strong></span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Pending or recent requests */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
              My Recent Leave Requests
            </h3>
            {leaveApps.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500 font-medium">
                No leave requests filed yet this financial year.
              </div>
            ) : (
              <div className="space-y-2">
                {leaveApps.slice(0, 3).map((app) => (
                  <div
                    key={app.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200/90 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900 flex items-center gap-2">
                        <span>{app.leaveTypeName}</span>
                        {app.isHalfDay && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
                            {app.halfDayPeriod === 'FIRST_HALF' ? '0.5d (1st Half)' : '0.5d (2nd Half)'}
                          </span>
                        )}
                      </div>
                      <div className="text-slate-500 text-[11px] mt-0.5">
                        {app.startDate} {app.startDate !== app.endDate ? `to ${app.endDate}` : ''} &bull;{' '}
                        {app.totalDays === 0.5 ? 'Half Day (0.5d)' : `${app.totalDays} day(s)`} &bull;{' '}
                        <span className="text-slate-600 italic">&ldquo;{app.reason}&rdquo;</span>
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-bold border ${
                        app.status === 'APPROVED'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : app.status === 'PENDING'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      {app.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Row 3: Monthly Attendance Calendar & Working Hours */}
      <div className="space-y-4 pt-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Clock className="w-5 h-5 text-emerald-600" />
              <span>My Monthly Attendance &amp; Working Hours</span>
            </h2>
            <p className="text-xs text-slate-500 font-medium">
              Daily punch records, total working hours, public holidays, and 1-click missed punch regularization.
            </p>
          </div>
        </div>

        <MonthlyAttendanceCalendar
          key={calendarKey}
          tenantSlug={tenantSlug}
          employeeId={currentEmp.id}
          isEmployeeOnly={true}
          onRequestRegularization={(d, r) => {
            window.location.href = `/app/${tenantSlug}/attendance?tab=regularizations&action=request&date=${d}`;
          }}
        />
      </div>

      {/* Apply Leave Modal (Light Theme) */}
      {leaveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 text-slate-900 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-emerald-600" />
                Apply for Time-Off
              </h3>
              <button
                type="button"
                onClick={() => setLeaveModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {leaveFeedback && (
              <div
                className={`p-3 rounded-xl text-xs font-semibold ${
                  leaveFeedback.type === 'error'
                    ? 'bg-rose-50 border border-rose-200 text-rose-700'
                    : 'bg-emerald-50 border border-emerald-200 text-emerald-700'
                }`}
              >
                {leaveFeedback.message}
              </div>
            )}

            <form onSubmit={handleApplyLeave} className="space-y-4 text-xs">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Leave Category *</label>
                <select
                  required
                  value={selectedLeaveTypeId}
                  onChange={(e) => setSelectedLeaveTypeId(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium rounded-xl bg-slate-50 border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 cursor-pointer shadow-sm"
                >
                  {activeLeaveTypes.map((lt) => (
                    <option key={lt.id} value={lt.id}>
                      {lt.name} ({lt.daysPerYear} days/yr quota)
                    </option>
                  ))}
                </select>
              </div>

              {/* Day Option: Full Day vs Half Day */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Leave Duration Type *</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsHalfDay(false);
                    }}
                    className={`p-2.5 rounded-xl border text-center font-bold transition-all cursor-pointer ${
                      !isHalfDay
                        ? 'border-emerald-600 bg-emerald-50/70 text-emerald-800 shadow-xs'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Full Day(s)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsHalfDay(true);
                      if (leaveStartDate) setLeaveEndDate(leaveStartDate);
                    }}
                    className={`p-2.5 rounded-xl border text-center font-bold transition-all cursor-pointer ${
                      isHalfDay
                        ? 'border-purple-600 bg-purple-50/70 text-purple-800 shadow-xs'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Half Day (0.5 Day)
                  </button>
                </div>
              </div>

              {/* If Half Day: Show Session Selector */}
              {isHalfDay && (
                <div className="p-3 rounded-xl bg-purple-50/70 border border-purple-200 space-y-2">
                  <label className="block font-bold text-purple-900">Select Half-Day Session *</label>
                  <div className="grid grid-cols-2 gap-2">
                    <label
                      className={`flex flex-col p-2.5 rounded-xl border cursor-pointer text-left transition-all ${
                        halfDayPeriod === 'FIRST_HALF'
                          ? 'border-purple-600 bg-white text-purple-900 shadow-xs ring-1 ring-purple-500'
                          : 'border-purple-200 bg-white/60 text-slate-700 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold">
                        <input
                          type="radio"
                          name="halfDayPeriod"
                          value="FIRST_HALF"
                          checked={halfDayPeriod === 'FIRST_HALF'}
                          onChange={() => setHalfDayPeriod('FIRST_HALF')}
                          className="text-purple-600"
                        />
                        <span>First Half (Morning)</span>
                      </div>
                      <span className="text-[10px] text-slate-500 mt-1 pl-4">
                        09:30 AM &ndash; 02:00 PM
                      </span>
                    </label>

                    <label
                      className={`flex flex-col p-2.5 rounded-xl border cursor-pointer text-left transition-all ${
                        halfDayPeriod === 'SECOND_HALF'
                          ? 'border-purple-600 bg-white text-purple-900 shadow-xs ring-1 ring-purple-500'
                          : 'border-purple-200 bg-white/60 text-slate-700 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold">
                        <input
                          type="radio"
                          name="halfDayPeriod"
                          value="SECOND_HALF"
                          checked={halfDayPeriod === 'SECOND_HALF'}
                          onChange={() => setHalfDayPeriod('SECOND_HALF')}
                          className="text-purple-600"
                        />
                        <span>Second Half (Afternoon)</span>
                      </div>
                      <span className="text-[10px] text-slate-500 mt-1 pl-4">
                        02:00 PM &ndash; 06:30 PM
                      </span>
                    </label>
                  </div>
                  <p className="text-[10px] text-purple-700 font-medium">
                    Links to your attendance roster with a <strong>0.5 day</strong> quota deduction.
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {isHalfDay ? 'Leave Date *' : 'Start Date *'}
                  </label>
                  <input
                    type="date"
                    required
                    value={leaveStartDate}
                    onChange={(e) => {
                      setLeaveStartDate(e.target.value);
                      if (isHalfDay) setLeaveEndDate(e.target.value);
                    }}
                    className="w-full px-3 py-2 text-xs font-medium rounded-xl bg-slate-50 border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 shadow-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {isHalfDay ? 'End Date (Locked) *' : 'End Date *'}
                  </label>
                  <input
                    type="date"
                    required
                    disabled={isHalfDay}
                    value={isHalfDay ? leaveStartDate : leaveEndDate}
                    onChange={(e) => setLeaveEndDate(e.target.value)}
                    className={`w-full px-3 py-2 text-xs font-medium rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 shadow-sm ${
                      isHalfDay ? 'bg-slate-100 text-slate-500 cursor-not-allowed' : 'bg-slate-50 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Reason for Leave *</label>
                <textarea
                  required
                  rows={3}
                  placeholder="e.g. Personal work / Medical appointment"
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium rounded-xl bg-slate-50 border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 shadow-sm"
                ></textarea>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setLeaveModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={leaveSubmitting}
                  className="px-5 py-2 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white transition-all shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  {leaveSubmitting ? 'Submitting...' : isHalfDay ? 'Apply for Half-Day (0.5)' : 'Submit Leave Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Payslip View Modal (Light Theme) */}
      {viewingSlip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 text-slate-900 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-emerald-600" />
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">{tenant?.name || 'Goodwin Batteries Pvt Ltd'}</h3>
                  <p className="text-xs text-slate-500 font-medium">Salary Slip for {viewingSlip.month}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingSlip(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs grid grid-cols-2 gap-2 text-slate-700 font-medium">
              <div><span className="text-slate-500">Employee:</span> <span className="font-bold text-slate-900">{viewingSlip.employeeName}</span></div>
              <div><span className="text-slate-500">Code:</span> <span className="font-mono font-semibold">{viewingSlip.employeeCode}</span></div>
              <div><span className="text-slate-500">Department:</span> {viewingSlip.departmentName}</div>
              <div>
                <span className="text-slate-500">Payment Status:</span>{' '}
                {viewingSlip.paymentStatus === 'PAID' ? (
                  <span className="text-emerald-700 font-bold">PAID &amp; CREDITED</span>
                ) : (
                  <span className="text-amber-700 font-bold">PENDING CONFIRMATION</span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div className="space-y-2">
                <div className="font-bold text-slate-600 uppercase tracking-wider pb-1 border-b border-slate-200">
                  Earnings
                </div>
                <div className="flex justify-between text-slate-700"><span>Basic Pay</span> <span className="font-mono font-semibold">₹{viewingSlip.basicPay.toLocaleString()}</span></div>
                <div className="flex justify-between text-slate-700"><span>HRA</span> <span className="font-mono font-semibold">₹{viewingSlip.hra.toLocaleString()}</span></div>
                <div className="flex justify-between text-slate-700"><span>Special Allowance</span> <span className="font-mono font-semibold">₹{viewingSlip.specialAllowance.toLocaleString()}</span></div>
                <div className="flex justify-between pt-1 border-t border-slate-200 font-extrabold text-slate-900">
                  <span>Gross Earnings</span> <span className="font-mono">₹{viewingSlip.grossSalary.toLocaleString()}</span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-bold text-slate-600 uppercase tracking-wider pb-1 border-b border-slate-200">
                  Deductions
                </div>
                <div className="flex justify-between text-slate-700"><span>PF</span> <span className="font-mono font-semibold">₹{viewingSlip.providentFund.toLocaleString()}</span></div>
                <div className="flex justify-between text-slate-700"><span>PT</span> <span className="font-mono font-semibold">₹{viewingSlip.professionalTax.toLocaleString()}</span></div>
                <div className="flex justify-between text-slate-700"><span>TDS / Tax</span> <span className="font-mono font-semibold">₹{viewingSlip.taxDeduction.toLocaleString()}</span></div>
                <div className="flex justify-between pt-1 border-t border-slate-200 font-extrabold text-rose-600">
                  <span>Total Deductions</span> <span className="font-mono">₹{viewingSlip.totalDeductions.toLocaleString()}</span>
                </div>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
              <div>
                <span className="text-xs text-emerald-800 font-bold">Net Take-Home Disbursed</span>
                <p className="text-[10px] text-slate-500 font-medium">Bank transfer processed</p>
              </div>
              <div className="text-xl font-black text-emerald-700 font-mono">
                ₹{viewingSlip.netPay.toLocaleString()}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setViewingSlip(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => downloadPayslipPDF(viewingSlip, tenant, currentEmp)}
                className="px-5 py-2 text-xs font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 cursor-pointer shadow-sm transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Keka PDF Slip</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Live Selfie + GPS Verified Punch Modal */}
      <PunchSelfieModal
        open={selfieModalOpen}
        onClose={() => setSelfieModalOpen(false)}
        action={isClockedIn ? 'OUT' : 'IN'}
        tenantSlug={tenantSlug}
        companyName={tenant?.name}
        employeeId={currentEmp.id}
        employeeName={`${currentEmp.firstName} ${currentEmp.lastName}`.trim()}
        employeeCode={currentEmp.employeeCode}
        employeeEmail={currentEmp.workEmail}
        designationTitle={currentEmp.designationTitle}
        initialWorkMode={punchWorkMode}
        onSuccess={(rec, meta) => {
          if (meta?.gps) setLastPunchGps(meta.gps);
          if (meta?.workMode) setLastPunchWorkMode(meta.workMode);
          setLastPunchHasSelfie(Boolean(meta?.hasSelfie));
          if (rec?.status) setTodayStatus(rec.status);
          if (isClockedIn) {
            setIsClockedIn(false);
            setClockOutTime(rec?.clockOutTime || null);
          } else {
            setIsClockedIn(true);
            setClockInTime(rec?.clockInTime || null);
            setClockOutTime(null);
          }
          setCalendarKey((k) => k + 1);
          window.dispatchEvent(new Event('hrms-attendance-punch'));
        }}
      />
    </div>
  );
}
