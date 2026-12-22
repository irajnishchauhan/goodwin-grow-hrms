'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Clock,
  Play,
  Square,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Sparkles,
  Share2,
  Building2,
  Compass
} from 'lucide-react';
import { User, AttendanceRecord, Employee } from '@/lib/types';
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
import PunchSelfieModal from '@/components/PunchSelfieModal';

interface KekaTopClockWidgetProps {
  tenantSlug: string;
  user: User | null;
}

export const ATTENDANCE_PUNCH_EVENT = 'hrms-attendance-punch';

export default function KekaTopClockWidget({ tenantSlug, user }: KekaTopClockWidgetProps) {
  const [currentTime, setCurrentTime] = useState<Date | null>(null);
  const [todayRecord, setTodayRecord] = useState<AttendanceRecord | null>(null);
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [companyName, setCompanyName] = useState<string | undefined>(undefined);
  const [shift, setShift] = useState<{
    name: string;
    formattedStart: string;
    formattedEnd: string;
    graceMinutes: number;
  } | null>(null);
  const [punching, setPunching] = useState(false);
  const [workMode, setWorkMode] = useState<PunchWorkMode>('OFFICE');
  const [lastGps, setLastGps] = useState<GpsLocationProof | null>(null);
  const [selfieModalAction, setSelfieModalAction] = useState<'IN' | 'OUT' | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastIsError, setToastIsError] = useState(false);

  // Live timer tick
  useEffect(() => {
    setCurrentTime(new Date());
    const interval = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const getTodayDateStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const showToast = (msg: string, isError = false) => {
    setToastMessage(msg);
    setToastIsError(isError);
    setTimeout(() => setToastMessage(null), isError ? 7000 : 5000);
  };

  const fetchAttendanceStatus = useCallback(async () => {
    if (!user) return;
    try {
      const todayDate = getTodayDateStr();
      const [attRes, empRes] = await Promise.all([
        fetch(`/api/tenants/${tenantSlug}/attendance?date=${todayDate}&t=${Date.now()}`, {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache, no-store' }
        }),
        fetch(`/api/tenants/${tenantSlug}/employees?t=${Date.now()}`, {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache, no-store' }
        })
      ]);

      const [attJson, empJson] = await Promise.all([
        attRes.json().catch(() => ({})),
        empRes.json().catch(() => ({}))
      ]);

      if (empJson.success && empJson.data?.tenant?.name) {
        setCompanyName(empJson.data.tenant.name);
      } else if (attJson.success && attJson.data?.tenant?.name) {
        setCompanyName(attJson.data.tenant.name);
      }

      let matchedEmp: Employee | null = null;
      if (empJson.success && Array.isArray(empJson.data?.employees)) {
        const emps: Employee[] = empJson.data.employees;
        const userFirst = user.name?.toLowerCase().split(' ')[0] || '';
        const founderEmails = ['rajnish.chauhan@goodwinbatteries.com', 'rajnish.goodwinbatteries@gmail.com'];
        const isFounderUser = Boolean(user.email && founderEmails.includes(user.email.toLowerCase()));
        matchedEmp =
          emps.find(
            (e) =>
              (user.email && e.workEmail?.toLowerCase() === user.email.toLowerCase()) ||
              (user.id && (e.userId === user.id || e.id === user.id)) ||
              (user.name && `${e.firstName} ${e.lastName}`.toLowerCase() === user.name.toLowerCase()) ||
              (userFirst && e.firstName.toLowerCase() === userFirst) ||
              (isFounderUser && (founderEmails.includes(e.workEmail?.toLowerCase() || '') || ['director', 'founder', 'owner'].includes((e.designationTitle || '').toLowerCase())))
          ) || null;
        setEmployee(matchedEmp);
      }

      if (attJson.success) {
        if (attJson.data?.stats?.activeShift) {
          setShift(attJson.data.stats.activeShift);
        }
        const records: AttendanceRecord[] = attJson.data?.records || [];
        const roster: AttendanceRecord[] = attJson.data?.roster || [];
        const empId = matchedEmp?.id;

        const rec =
          records.find((r) => r.employeeId === empId && r.date === todayDate) ||
          roster.find((r) => r.employeeId === empId && r.date === todayDate && (r.clockInTime || r.clockOutTime)) ||
          null;
        setTodayRecord(rec);
        const parsedGps = parseGpsFromNotes(rec?.notes);
        if (parsedGps) {
          setLastGps(parsedGps);
        }
      }
    } catch (e) {
      console.warn('Failed to fetch clock status', e);
    }
  }, [tenantSlug, user]);

  useEffect(() => {
    fetchAttendanceStatus();

    const handlePunchEvent = () => {
      fetchAttendanceStatus();
    };

    window.addEventListener(ATTENDANCE_PUNCH_EVENT, handlePunchEvent);
    return () => {
      window.removeEventListener(ATTENDANCE_PUNCH_EVENT, handlePunchEvent);
    };
  }, [fetchAttendanceStatus]);

  const handlePunch = async (action: 'IN' | 'OUT') => {
    if (!employee && !user) return;

    // ASM On-Field punches require a live selfie + GPS via modal
    if (workMode === 'ON_FIELD' && isAsmEmployee(employee?.designationTitle)) {
      setSelfieModalAction(action);
      return;
    }

    setPunching(true);
    setToastMessage(null);

    const now = new Date();
    const timeNow = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const clientDate = getTodayDateStr();
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';

    const empId = employee?.id || `emp-${user?.id || 'owner'}`;
    const empEmail = employee?.workEmail || user?.email;

    try {
      const gpsResult = await captureMandatoryGps(7000);
      if (!gpsResult.gps) {
        showToast(
          gpsResult.error || 'GPS is mandatory to punch. Please turn on Location/GPS and try again.',
          true
        );
        return;
      }

      const res = await fetch(`/api/tenants/${tenantSlug}/attendance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId: empId,
          employeeEmail: empEmail,
          action,
          workMode,
          notes: `${action === 'IN' ? 'Keka Web Clock-In' : 'Keka Web Clock-Out'}${workMode === 'ON_FIELD' ? ' (On Field)' : ''}`,
          clientTime: timeNow,
          clientDate,
          timezone: tz,
          gps: gpsResult.gps
        })
      });

      const json = await res.json();
      if (json.success) {
        setLastGps(gpsResult.gps);
        showToast(json.message || `Web Clock ${action === 'IN' ? 'In' : 'Out'} Successful!`);
        await fetchAttendanceStatus();
        // Notify all other components on the page
        window.dispatchEvent(new Event(ATTENDANCE_PUNCH_EVENT));
      } else {
        showToast(json.error || 'Failed to record punch.', true);
      }
    } catch {
      showToast('Network error logging punch.', true);
    } finally {
      setPunching(false);
    }
  };

  const isClockedIn = Boolean(todayRecord?.clockInTime && !todayRecord?.clockOutTime);
  const isClockedOut = Boolean(todayRecord?.clockOutTime);
  const isAsm = isAsmEmployee(employee?.designationTitle);

  return (
    <div className="relative flex items-center gap-2 sm:gap-3">
      {/* Toast Feedback */}
      {toastMessage && (
        <div
          className={`absolute top-12 left-1/2 -translate-x-1/2 z-50 px-3.5 py-2 rounded-xl text-white text-[11px] font-semibold shadow-xl border flex items-center gap-1.5 animate-in fade-in slide-in-from-top-2 max-w-xs sm:max-w-md ${
            toastIsError
              ? 'bg-rose-700 border-rose-500'
              : 'bg-slate-900 border-slate-700'
          }`}
        >
          {toastIsError ? (
            <AlertCircle className="w-3.5 h-3.5 text-rose-200 shrink-0" />
          ) : (
            <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          )}
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Keka Live Digital Clock Display */}
      <div className="hidden lg:flex flex-col items-end pr-2 border-r border-slate-200">
        <div className="font-mono text-xs font-black text-slate-800 tracking-tight flex items-center gap-1">
          <Clock className="w-3 h-3 text-emerald-600" />
          <span>
            {currentTime
              ? currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
              : '--:--:--'}
          </span>
        </div>
        <div className="text-[10px] text-slate-400 font-medium">
          {shift ? `${shift.formattedStart} - ${shift.formattedEnd}` : '10:00 AM - 07:00 PM'}
        </div>
      </div>

      {/* Compact Office / On Field Selector */}
      <div
        className="hidden sm:flex items-center bg-slate-100 p-0.5 rounded-full border border-slate-200 text-[10px] font-bold"
        title={isAsm ? 'On Field requires live Selfie + GPS for ASM' : 'Select Work Mode (GPS mandatory)'}
      >
        <button
          type="button"
          onClick={() => setWorkMode('OFFICE')}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-full transition-all cursor-pointer ${
            workMode === 'OFFICE'
              ? 'bg-slate-900 text-white shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Building2 className="w-3 h-3" />
          <span>Office</span>
        </button>
        <button
          type="button"
          onClick={() => setWorkMode('ON_FIELD')}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-full transition-all cursor-pointer ${
            workMode === 'ON_FIELD'
              ? 'bg-amber-600 text-white shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Compass className="w-3 h-3" />
          <span>On Field</span>
        </button>
      </div>

      {/* Keka Web Clock-In / Clock-Out Widget Pill */}
      <div className="flex items-center gap-1.5 bg-slate-100/80 hover:bg-slate-100 p-1 rounded-full border border-slate-200 transition-all shadow-2xs">
        {isClockedIn ? (
          <>
            <div className="flex items-center gap-1.5 pl-2.5 pr-2 py-0.5 text-xs font-bold text-emerald-800">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <span className="hidden xl:inline text-[11px] font-mono">
                In: {todayRecord?.clockInTime}
              </span>
            </div>

            <button
              type="button"
              disabled={punching}
              onClick={() => handlePunch('OUT')}
              className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold shadow-xs hover:shadow transition-all cursor-pointer disabled:opacity-50"
              title="Click to Clock Out (GPS mandatory)"
            >
              <Square className="w-3 h-3 fill-white" />
              <span>{punching ? 'Verifying GPS...' : 'Web Clock-Out'}</span>
            </button>
          </>
        ) : isClockedOut ? (
          <>
            <div className="flex items-center gap-1 pl-2.5 pr-1.5 py-0.5 text-[11px] font-semibold text-blue-700">
              <CheckCircle2 className="w-3 h-3 text-blue-600" />
              <span className="hidden xl:inline font-mono">
                Out: {todayRecord?.clockOutTime} ({todayRecord?.workingHours}h)
              </span>
            </div>

            <button
              type="button"
              disabled={punching}
              onClick={() => handlePunch('IN')}
              className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-xs hover:shadow transition-all cursor-pointer disabled:opacity-50"
              title="Clock In again (GPS mandatory)"
            >
              <Play className="w-3 h-3 fill-white" />
              <span>{punching ? 'Verifying GPS...' : 'Clock In Again'}</span>
            </button>
          </>
        ) : (
          <>
            <div className="flex items-center gap-1.5 pl-2.5 pr-1.5 py-0.5 text-[11px] font-medium text-slate-500">
              <span className="w-2 h-2 rounded-full bg-slate-400"></span>
              <span className="hidden xl:inline">Not Clocked In</span>
            </div>

            <button
              type="button"
              disabled={punching}
              onClick={() => handlePunch('IN')}
              className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-xs hover:shadow transition-all cursor-pointer disabled:opacity-50"
              title="Click to Clock In (GPS mandatory)"
            >
              <Play className="w-3 h-3 fill-white" />
              <span>{punching ? 'Verifying GPS...' : 'Web Clock-In'}</span>
            </button>
          </>
        )}
      </div>

      {/* 1-Click Share Verified Punch Receipt to WhatsApp (No Screenshot Needed) */}
      {(isClockedIn || isClockedOut) && todayRecord && (
        <button
          type="button"
          onClick={() => {
            const effectiveGps = lastGps || parseGpsFromNotes(todayRecord.notes);
            const effectiveMode = parseWorkModeFromNotes(todayRecord.notes);
            const effectiveSelfie = hasSelfieFromNotes(todayRecord.notes);
            const text = buildPunchWhatsAppText({
              companyName,
              employeeName: employee ? `${employee.firstName} ${employee.lastName}`.trim() : user?.name || 'Employee',
              employeeCode: employee?.employeeCode,
              date: todayRecord.date || getTodayDateStr(),
              action: isClockedOut ? 'OUT' : 'IN',
              clockInTime: todayRecord.clockInTime,
              clockOutTime: todayRecord.clockOutTime,
              status: todayRecord.status,
              workMode: effectiveMode,
              gps: effectiveGps,
              hasSelfie: effectiveSelfie
            });
            openWhatsAppShare(text);
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold transition-all cursor-pointer"
          title="Share verified text punch receipt to WhatsApp Reporting Group (no screenshot needed)"
        >
          <Share2 className="w-3 h-3 text-emerald-600" />
          <span className="hidden md:inline">Share WA</span>
        </button>
      )}

      {/* Quick Attendance Regularization Shortcut */}
      <Link
        href={`/app/${tenantSlug}/attendance?tab=regularizations&action=request`}
        className="hidden md:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold text-slate-600 hover:text-emerald-700 hover:bg-slate-100 border border-transparent hover:border-slate-200 transition-all"
        title="Request Attendance Regularization / Missed Punch Correction"
      >
        <RefreshCw className="w-3 h-3 text-amber-600" />
        <span className="hidden xl:inline">Regularize</span>
      </Link>

      {/* Mandatory Selfie + GPS Modal for ASM On-Field punches */}
      {employee && selfieModalAction && (
        <PunchSelfieModal
          open={Boolean(selfieModalAction)}
          onClose={() => setSelfieModalAction(null)}
          action={selfieModalAction}
          tenantSlug={tenantSlug}
          companyName={companyName}
          employeeId={employee.id}
          employeeName={`${employee.firstName} ${employee.lastName}`.trim()}
          employeeCode={employee.employeeCode}
          employeeEmail={employee.workEmail}
          designationTitle={employee.designationTitle}
          initialWorkMode={workMode}
          onSuccess={(_rec, meta) => {
            if (meta?.gps) setLastGps(meta.gps);
            fetchAttendanceStatus();
            window.dispatchEvent(new Event(ATTENDANCE_PUNCH_EVENT));
          }}
        />
      )}
    </div>
  );
}
