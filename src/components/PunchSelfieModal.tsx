'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  MapPin,
  CheckCircle2,
  X,
  Share2,
  Copy,
  Check,
  RefreshCw,
  Building2,
  Compass,
  ShieldAlert
} from 'lucide-react';
import {
  captureMandatoryGps,
  GpsLocationProof,
  PunchWorkMode,
  isAsmEmployee,
  buildPunchWhatsAppText,
  openWhatsAppShare
} from '@/lib/punchProof';

interface PunchSelfieModalProps {
  open: boolean;
  onClose: () => void;
  action: 'IN' | 'OUT';
  tenantSlug: string;
  companyName?: string;
  employeeId: string;
  employeeName: string;
  employeeCode?: string;
  employeeEmail?: string;
  designationTitle?: string;
  initialWorkMode?: PunchWorkMode;
  onSuccess: (
    record: any,
    meta?: { gps: GpsLocationProof; workMode: PunchWorkMode; hasSelfie: boolean }
  ) => void;
}

export default function PunchSelfieModal({
  open,
  onClose,
  action,
  tenantSlug,
  companyName,
  employeeId,
  employeeName,
  employeeCode,
  employeeEmail,
  designationTitle,
  initialWorkMode = 'OFFICE',
  onSuccess
}: PunchSelfieModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [workMode, setWorkMode] = useState<PunchWorkMode>(initialWorkMode);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedPhoto, setCapturedPhoto] = useState<string | null>(null);
  const [gps, setGps] = useState<GpsLocationProof | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completedReceipt, setCompletedReceipt] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const isAsm = isAsmEmployee(designationTitle);
  const isSelfieMandatory = workMode === 'ON_FIELD' && isAsm;

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const startCamera = async () => {
    setCameraError(null);
    setCapturedPhoto(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera not available on this device.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 } },
        audio: false
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setCameraError('Camera permission denied. Allow camera access in browser settings.');
    }
  };

  const detectGps = async () => {
    setGpsStatus('loading');
    setGpsError(null);
    const result = await captureMandatoryGps(7000);
    if (result.gps) {
      setGps(result.gps);
      setGpsStatus('ready');
      setGpsError(null);
    } else {
      setGps(null);
      setGpsStatus('unavailable');
      setGpsError(result.error || 'GPS location is mandatory to punch. Please turn on GPS.');
    }
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      setCapturedPhoto(null);
      setCompletedReceipt(null);
      setError(null);
      setCopied(false);
      return;
    }

    setWorkMode(initialWorkMode);
    startCamera();
    detectGps();

    return () => {
      stopCamera();
    };
  }, [open, initialWorkMode]);

  if (!open) return null;

  const handleCaptureSelfie = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    const size = 240;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const vw = video.videoWidth || 240;
    const vh = video.videoHeight || 240;
    const minSide = Math.min(vw, vh);
    const sx = (vw - minSide) / 2;
    const sy = (vh - minSide) / 2;
    ctx.drawImage(video, sx, sy, minSide, minSide, 0, 0, size, size);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    setCapturedPhoto(dataUrl);
    setError(null);
    stopCamera();
  };

  const handleConfirmPunch = async () => {
    if (!gps) {
      setError('GPS location is mandatory. Please turn on GPS/Location and click Retry GPS.');
      return;
    }

    if (isSelfieMandatory && !capturedPhoto) {
      setError('Live selfie is mandatory for ASM when punching On Field. Please capture your selfie first.');
      return;
    }

    setSubmitting(true);
    setError(null);

    const now = new Date();
    const timeNow = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const clientDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const userTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';

    const proofTags = [
      workMode === 'ON_FIELD' ? 'On Field' : null,
      capturedPhoto ? 'Selfie Verified' : null,
      `GPS ${gps.label}`
    ].filter(Boolean);

    try {
      const res = await fetch(`/api/tenants/${tenantSlug}/attendance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId,
          employeeEmail,
          action,
          workMode,
          notes: `Verified ${action === 'IN' ? 'Clock-In' : 'Clock-Out'} (${proofTags.join(' · ')})`,
          clientTime: timeNow,
          clientDate,
          timezone: userTz,
          gps,
          selfieDataUrl: capturedPhoto || undefined
        })
      });

      const json = await res.json();
      if (!json.success) {
        setError(json.error || 'Failed to record verified punch');
        return;
      }

      const rec = json.data;
      const receipt = buildPunchWhatsAppText({
        companyName,
        employeeName,
        employeeCode,
        date: clientDate,
        action,
        clockInTime: rec?.clockInTime || (action === 'IN' ? timeNow : undefined),
        clockOutTime: rec?.clockOutTime || (action === 'OUT' ? timeNow : undefined),
        status: rec?.status,
        workMode,
        gps,
        hasSelfie: Boolean(capturedPhoto)
      });

      setCompletedReceipt(receipt);
      onSuccess(rec, { gps, workMode, hasSelfie: Boolean(capturedPhoto) });
    } catch {
      setError('Network error recording punch. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyReceipt = async () => {
    if (!completedReceipt) return;
    try {
      await navigator.clipboard.writeText(completedReceipt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const canSubmit = !submitting && gpsStatus === 'ready' && Boolean(gps) && (!isSelfieMandatory || Boolean(capturedPhoto));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden text-slate-900">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-bold">
              {completedReceipt
                ? 'Punch Verified & Logged!'
                : `Selfie & GPS ${action === 'IN' ? 'Clock-In' : 'Clock-Out'}`}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {completedReceipt ? (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-center gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                <div>
                  <div className="font-bold">Attendance logged in HRMS!</div>
                  <div className="text-[11px] opacity-90">
                    Share this verified text receipt in your WhatsApp Reporting Group — no screenshot upload needed.
                  </div>
                </div>
              </div>

              <pre className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-800 whitespace-pre-wrap leading-relaxed">
                {completedReceipt}
              </pre>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => openWhatsAppShare(completedReceipt)}
                  className="py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Share on WhatsApp</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyReceipt}
                  className="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  <span>{copied ? 'Copied!' : 'Copy Text'}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full py-2 text-slate-500 hover:text-slate-800 font-semibold text-xs cursor-pointer"
              >
                Done
              </button>
            </div>
          ) : (
            <>
              {/* Work Mode Selector */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-slate-600 uppercase tracking-wide">Work Mode</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setWorkMode('OFFICE');
                      setError(null);
                    }}
                    className={`py-2 px-3 rounded-xl border font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      workMode === 'OFFICE'
                        ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    <span>Office / Base</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setWorkMode('ON_FIELD');
                      setError(null);
                    }}
                    className={`py-2 px-3 rounded-xl border font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      workMode === 'ON_FIELD'
                        ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>On Field</span>
                  </button>
                </div>
              </div>

              {isSelfieMandatory && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-center gap-2 text-[11px] font-semibold">
                  <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>ASM On-Field Policy: Live Selfie &amp; GPS are both mandatory to punch.</span>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">
                  {error}
                </div>
              )}

              {/* Camera Preview / Captured Selfie */}
              <div className="relative rounded-2xl bg-slate-950 overflow-hidden aspect-square max-h-56 mx-auto w-full flex items-center justify-center border border-slate-200">
                {capturedPhoto ? (
                  <img src={capturedPhoto} alt="Captured selfie" className="w-full h-full object-cover" />
                ) : cameraError ? (
                  <div className="p-6 text-center text-slate-300 text-xs space-y-2.5">
                    <Camera className="w-8 h-8 text-slate-500 mx-auto" />
                    <p>{cameraError}</p>
                    <button
                      type="button"
                      onClick={startCamera}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold text-[11px] cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" /> Retry Camera
                    </button>
                  </div>
                ) : (
                  <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
                )}
                <canvas ref={canvasRef} className="hidden" />
              </div>

              {!cameraError && (
                <div className="flex justify-center">
                  {capturedPhoto ? (
                    <button
                      type="button"
                      onClick={startCamera}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Retake Selfie
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleCaptureSelfie}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{isSelfieMandatory ? 'Capture Mandatory Selfie' : 'Capture Selfie'}</span>
                    </button>
                  )}
                </div>
              )}

              {/* Mandatory GPS Verification Status */}
              <div
                className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-[11px] ${
                  gpsStatus === 'ready'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : gpsStatus === 'loading'
                    ? 'bg-blue-50 border-blue-200 text-blue-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 shrink-0" />
                  <span className="font-semibold">
                    {gpsStatus === 'ready' && gps
                      ? `GPS Locked: ${gps.label}${gps.accuracy ? ` (±${gps.accuracy}m)` : ''}`
                      : gpsStatus === 'loading'
                      ? 'Detecting mandatory GPS location...'
                      : gpsError || 'GPS is OFF or blocked — turn on GPS to punch.'}
                  </span>
                </div>
                {gpsStatus === 'unavailable' && (
                  <button
                    type="button"
                    onClick={detectGps}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[10px] cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" /> Retry GPS
                  </button>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-slate-600 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!canSubmit}
                  onClick={handleConfirmPunch}
                  className={`px-5 py-2.5 rounded-xl text-white font-bold text-xs shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    action === 'IN' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {submitting
                    ? 'Logging Punch...'
                    : !gps
                    ? 'Turn On GPS to Punch'
                    : isSelfieMandatory && !capturedPhoto
                    ? 'Capture Selfie to Punch'
                    : `Confirm Verified ${action === 'IN' ? 'Clock-In' : 'Clock-Out'}`}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
