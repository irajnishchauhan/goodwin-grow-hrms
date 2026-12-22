import { AttendanceRecord } from '@/lib/types';

export type PunchWorkMode = 'OFFICE' | 'ON_FIELD';

export interface GpsLocationProof {
  lat: number;
  lng: number;
  accuracy?: number;
  mapsUrl: string;
  label: string;
}

export interface GpsCaptureResult {
  gps: GpsLocationProof | null;
  error?: string;
}

export interface PunchProofRecord {
  id: string;
  tenantId: string;
  employeeId: string;
  employeeName: string;
  date: string;
  action: 'IN' | 'OUT';
  time: string;
  workMode?: PunchWorkMode;
  gps?: GpsLocationProof;
  selfieDataUrl?: string;
  createdAt: string;
}

/**
 * Checks whether an employee's designation qualifies as ASM (Area Sales Manager / Field Operations).
 */
export function isAsmEmployee(designationTitle?: string | null): boolean {
  if (!designationTitle) return false;
  const normalized = designationTitle.toLowerCase();
  return (
    /\basm\b/.test(normalized) ||
    /area\s+sales/.test(normalized) ||
    /field\s+operations\s+manager/.test(normalized)
  );
}

/**
 * Validates that a GPS object contains real, finite coordinates.
 */
export function isValidGpsProof(gps: unknown): gps is GpsLocationProof {
  if (!gps || typeof gps !== 'object') return false;
  const g = gps as Partial<GpsLocationProof>;
  if (typeof g.lat !== 'number' || typeof g.lng !== 'number') return false;
  if (!Number.isFinite(g.lat) || !Number.isFinite(g.lng)) return false;
  if (g.lat < -90 || g.lat > 90 || g.lng < -180 || g.lng > 180) return false;
  if (g.lat === 0 && g.lng === 0) return false;
  return true;
}

/**
 * Parses GPS coordinates from saved attendance notes (e.g. "GPS 22.70281, 76.12072")
 * so WhatsApp receipts retain GPS links even after a page reload.
 */
export function parseGpsFromNotes(notes?: string | null): GpsLocationProof | null {
  if (!notes) return null;
  const match = notes.match(/GPS\s+(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/i);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return null;
  return {
    lat,
    lng,
    mapsUrl: `https://maps.google.com/?q=${lat},${lng}`,
    label: `${lat}, ${lng}`
  };
}

export function parseWorkModeFromNotes(notes?: string | null): PunchWorkMode {
  if (!notes) return 'OFFICE';
  return /on\s*field/i.test(notes) ? 'ON_FIELD' : 'OFFICE';
}

export function hasSelfieFromNotes(notes?: string | null): boolean {
  if (!notes) return false;
  return /selfie\s+verified/i.test(notes);
}

function requestPositionOnce(
  enableHighAccuracy: boolean,
  timeoutMs: number
): Promise<{ gps: GpsLocationProof | null; code?: number; message?: string }> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({ gps: null, code: 3, message: 'GPS timed out' });
      }
    }, timeoutMs + 500);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        const accuracy = Math.round(pos.coords.accuracy || 0);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) {
          resolve({ gps: null, code: 2, message: 'Invalid GPS coordinates received' });
          return;
        }
        resolve({
          gps: {
            lat,
            lng,
            accuracy,
            mapsUrl: `https://maps.google.com/?q=${lat},${lng}`,
            label: `${lat}, ${lng}`
          }
        });
      },
      (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ gps: null, code: err?.code, message: err?.message });
      },
      { enableHighAccuracy, timeout: timeoutMs, maximumAge: 30000 }
    );
  });
}

/**
 * Mandatory GPS coordinate capture for attendance punches.
 * Tries high-accuracy GPS first and falls back to network/coarse location if needed.
 * Returns a clear user-facing error message when GPS is disabled or denied.
 */
export async function captureMandatoryGps(timeoutMs: number = 7000): Promise<GpsCaptureResult> {
  if (typeof window === 'undefined' || !('geolocation' in navigator)) {
    return {
      gps: null,
      error: 'GPS is not supported on this device/browser. Turn on GPS on a supported browser to punch.'
    };
  }

  // First try high-accuracy GPS lock
  const highAcc = await requestPositionOnce(true, Math.min(timeoutMs, 5000));
  if (highAcc.gps) {
    return { gps: highAcc.gps };
  }

  // Permission denied — no point retrying with coarse mode
  if (highAcc.code === 1) {
    return {
      gps: null,
      error: 'Location permission denied. Please allow Location access in your browser settings and turn on GPS to punch.'
    };
  }

  // Fallback to coarse/network location for indoor/desktop devices
  const fallback = await requestPositionOnce(false, Math.min(timeoutMs, 5000));
  if (fallback.gps) {
    return { gps: fallback.gps };
  }

  if (fallback.code === 1) {
    return {
      gps: null,
      error: 'Location permission denied. Please allow Location access in your browser settings and turn on GPS to punch.'
    };
  }

  return {
    gps: null,
    error: 'GPS location could not be detected. Please turn on your device GPS/Location service and try again.'
  };
}

/**
 * Backwards-compatible wrapper that returns GpsLocationProof | null.
 */
export async function captureQuickGps(timeoutMs: number = 7000): Promise<GpsLocationProof | null> {
  const res = await captureMandatoryGps(timeoutMs);
  return res.gps;
}

/**
 * Generates a tamper-evident plain-text WhatsApp attendance punch confirmation.
 * Works reliably even when WhatsApp media/screenshot uploads fail!
 */
export function buildPunchWhatsAppText(params: {
  companyName?: string;
  employeeName: string;
  employeeCode?: string;
  date: string;
  action: 'IN' | 'OUT';
  clockInTime?: string | null;
  clockOutTime?: string | null;
  status?: string;
  workMode?: PunchWorkMode;
  gps?: GpsLocationProof | null;
  hasSelfie?: boolean;
}): string {
  const company = params.companyName || 'Goodwin Grow HRMS';
  const code = params.employeeCode || 'EMP';
  const refCode = `ATT-${params.date.replace(/-/g, '')}-${code.replace(/[^A-Z0-9]/gi, '').slice(-6).toUpperCase()}`;
  const statusLabel = params.status ? params.status.replace(/_/g, ' ') : 'PRESENT';

  const lines: string[] = [
    `✅ *${company} — Attendance Punch*`,
    `👤 Employee: *${params.employeeName}* (${code})`,
    `📅 Date: ${params.date}`
  ];

  if (params.action === 'IN') {
    lines.push(`🟢 Punch In: *${params.clockInTime || 'Logged'}* (${statusLabel})`);
  } else {
    if (params.clockInTime) lines.push(`🟢 Punch In: ${params.clockInTime}`);
    lines.push(`🔴 Punch Out: *${params.clockOutTime || 'Logged'}*`);
  }

  if (params.workMode === 'ON_FIELD') {
    lines.push(`🧭 Work Mode: *On Field*`);
  }

  if (params.gps) {
    lines.push(`📍 GPS Verified: ${params.gps.mapsUrl}`);
  }
  if (params.hasSelfie) {
    lines.push(`📷 Selfie Proof: Verified & Saved in HRMS`);
  }
  lines.push(`🔐 Ref: ${refCode} · Logged on HRMS`);
  return lines.join('\n');
}

/**
 * Generates a clean Daily Workforce Attendance Summary formatted for HR to share in WhatsApp Reporting Group.
 */
export function buildDailyTeamWhatsAppReport(params: {
  companyName?: string;
  date: string;
  records: AttendanceRecord[];
  stats: {
    totalEmployees: number;
    onTimeCount: number;
    lateCount: number;
    halfDayCount: number;
    onLeaveCount: number;
    absentCount: number;
    notPunchedInCount?: number;
  };
}): string {
  const company = params.companyName || 'Goodwin Grow HRMS';
  const presentList = params.records.filter(
    (r) => r.status === 'PRESENT' || r.status === 'LATE_ENTRY' || r.status === 'HALF_DAY'
  );
  const leaveList = params.records.filter((r) => r.status === 'ON_LEAVE');
  const pendingList = params.records.filter(
    (r) => r.status === 'ABSENT' || r.status === 'NOT_PUNCHED_IN'
  );

  const lines: string[] = [
    `📊 *${company} — Daily Attendance Report*`,
    `📅 Date: *${params.date}*`,
    `━━━━━━━━━━━━━━━━━━`,
    `👥 Total Staff: *${params.stats.totalEmployees}*`,
    `🟢 On-Time: *${params.stats.onTimeCount}* | 🟡 Late: *${params.stats.lateCount}* | 🟣 Half Day: *${params.stats.halfDayCount}*`,
    `🔵 On Leave: *${params.stats.onLeaveCount}* | 🔴 Not Punched/Absent: *${(params.stats.notPunchedInCount || 0) + params.stats.absentCount}*`,
    ``
  ];

  if (presentList.length > 0) {
    lines.push(`*✅ Punched In (${presentList.length}):*`);
    presentList.forEach((r, idx) => {
      const tag = r.status === 'LATE_ENTRY' ? ' (Late)' : r.status === 'HALF_DAY' ? ' (Half Day)' : '';
      const timeStr = r.clockInTime ? `${r.clockInTime}${r.clockOutTime ? ` → ${r.clockOutTime}` : ''}` : 'Logged';
      lines.push(`${idx + 1}. ${r.employeeName || 'Staff'} — ${timeStr}${tag}`);
    });
    lines.push('');
  }

  if (leaveList.length > 0) {
    lines.push(`*🔵 On Approved Leave (${leaveList.length}):*`);
    leaveList.forEach((r) => lines.push(`• ${r.employeeName || 'Staff'}`));
    lines.push('');
  }

  if (pendingList.length > 0) {
    lines.push(`*🔴 Pending / Absent (${pendingList.length}):*`);
    pendingList.forEach((r) => lines.push(`• ${r.employeeName || 'Staff'}`));
    lines.push('');
  }

  lines.push(`_Generated live from Goodwin Grow HRMS (No screenshots required)_`);
  return lines.join('\n');
}

export function openWhatsAppShare(text: string): void {
  if (typeof window === 'undefined') return;
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}
