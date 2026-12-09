'use client';

import React, { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import {
  UserCheck,
  UserMinus,
  CheckCircle2,
  Circle,
  Plus,
  Trash2,
  X,
  ClipboardCheck
} from 'lucide-react';
import { EmployeeLifecycleRecord, Employee } from '@/lib/types';
import { useCurrentUser } from '@/lib/auth/useCurrentUser';

export default function TenantLifecyclePage() {
  const params = useParams();
  const tenantSlug = params.tenantSlug as string;
  const { user } = useCurrentUser(tenantSlug);

  const [records, setRecords] = useState<EmployeeLifecycleRecord[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'ONBOARDING' | 'EXIT'>('ONBOARDING');

  // Create modal
  const [modalOpen, setModalOpen] = useState(false);
  const [type, setType] = useState<'ONBOARDING' | 'EXIT'>('ONBOARDING');
  const [employeeId, setEmployeeId] = useState('');
  const [targetDate, setTargetDate] = useState(new Date().toISOString().split('T')[0]);
  const [exitReason, setExitReason] = useState('');
  const [noticePeriodDays, setNoticePeriodDays] = useState(30);
  const [submitting, setSubmitting] = useState(false);

  const fetchData = async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/tenants/${tenantSlug}/lifecycle?t=${Date.now()}`, { cache: 'no-store' });
      const json = await res.json();
      if (json.success) {
        setRecords(json.data.records || []);
        const emps: Employee[] = json.data.employees || [];
        setEmployees(emps);
        if (emps.length > 0 && !employeeId) setEmployeeId(emps[0].id);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (tenantSlug) fetchData();
  }, [tenantSlug]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const emp = employees.find((x) => x.id === employeeId);
      const res = await fetch(`/api/tenants/${tenantSlug}/lifecycle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId,
          employeeName: emp ? `${emp.firstName} ${emp.lastName}` : 'Employee',
          employeeCode: emp?.employeeCode,
          departmentName: emp?.departmentName,
          type,
          targetDate,
          exitReason: type === 'EXIT' ? exitReason : undefined,
          noticePeriodDays: type === 'EXIT' ? noticePeriodDays : undefined
        })
      });
      const json = await res.json();
      if (json.success) {
        setModalOpen(false);
        setExitReason('');
        setActiveTab(type);
        fetchData();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleTask = async (recordId: string, taskId: string, currentCompleted: boolean) => {
    setRecords((prev) =>
      prev.map((rec) => {
        if (rec.id !== recordId) return rec;
        const tasks = rec.tasks.map((t) => (t.id === taskId ? { ...t, completed: !currentCompleted } : t));
        return { ...rec, tasks, status: tasks.every((t) => t.completed) ? 'COMPLETED' : 'IN_PROGRESS' };
      })
    );

    await fetch(`/api/tenants/${tenantSlug}/lifecycle`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recordId,
        taskId,
        completed: !currentCompleted,
        completedBy: user?.name || 'HR Admin'
      })
    });
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this checklist?')) return;
    await fetch(`/api/tenants/${tenantSlug}/lifecycle?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    fetchData();
  };

  const filtered = records.filter((r) => r.type === activeTab);

  return (
    <div className="space-y-6 max-w-6xl pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <ClipboardCheck className="w-6 h-6 text-emerald-600" />
            <span>Onboarding &amp; Exit / Offboarding</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Structured joining induction checklists and exit Full &amp; Final (F&amp;F) clearance workflows.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setType('ONBOARDING');
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Start Onboarding</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setType('EXIT');
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-xs cursor-pointer"
          >
            <UserMinus className="w-4 h-4" />
            <span>Initiate Exit / F&amp;F</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('ONBOARDING')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 cursor-pointer ${
            activeTab === 'ONBOARDING'
              ? 'border-emerald-600 text-emerald-700 bg-emerald-50/50 rounded-t-xl'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <UserCheck className="w-4 h-4" />
          <span>Onboarding ({records.filter((r) => r.type === 'ONBOARDING').length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('EXIT')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 cursor-pointer ${
            activeTab === 'EXIT'
              ? 'border-rose-600 text-rose-700 bg-rose-50/50 rounded-t-xl'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <UserMinus className="w-4 h-4" />
          <span>Exit &amp; F&amp;F Clearance ({records.filter((r) => r.type === 'EXIT').length})</span>
        </button>
      </div>

      {/* Checklists Grid */}
      {loading ? (
        <div className="p-10 text-center text-xs text-slate-400">Loading checklists...</div>
      ) : filtered.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white border border-dashed border-slate-300 text-center space-y-2">
          <ClipboardCheck className="w-8 h-8 text-slate-300 mx-auto" />
          <div className="text-sm font-bold text-slate-700">
            No active {activeTab === 'ONBOARDING' ? 'onboarding' : 'exit / F&F'} checklists yet
          </div>
          <p className="text-xs text-slate-500">
            Click the button above to start a step-by-step HR &amp; IT clearance workflow for any employee.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((rec) => {
            const doneCount = rec.tasks.filter((t) => t.completed).length;
            const pct = rec.tasks.length > 0 ? Math.round((doneCount / rec.tasks.length) * 100) : 0;

            return (
              <div key={rec.id} className="rounded-2xl bg-white border border-slate-200 shadow-xs overflow-hidden">
                <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-extrabold text-slate-900">{rec.employeeName}</span>
                      {rec.employeeCode && (
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600 font-bold">
                          {rec.employeeCode}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {rec.departmentName || 'Operations'} &bull;{' '}
                      {rec.type === 'ONBOARDING' ? `Joining: ${rec.targetDate}` : `Last Working Day: ${rec.targetDate}`}
                      {rec.noticePeriodDays ? ` (${rec.noticePeriodDays}d notice)` : ''}
                    </div>
                    {rec.exitReason && (
                      <div className="text-[11px] text-rose-700 italic mt-1">Reason: &ldquo;{rec.exitReason}&rdquo;</div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        rec.status === 'COMPLETED'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      {pct}% ({doneCount}/{rec.tasks.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDelete(rec.id)}
                      className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="h-1.5 w-full bg-slate-100">
                  <div
                    style={{ width: `${pct}%` }}
                    className={`h-full transition-all ${rec.type === 'EXIT' ? 'bg-rose-500' : 'bg-emerald-500'}`}
                  />
                </div>

                {/* Tasks */}
                <div className="p-4 space-y-2">
                  {rec.tasks.map((task) => (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => handleToggleTask(rec.id, task.id, task.completed)}
                      className={`w-full text-left p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs transition-all cursor-pointer ${
                        task.completed
                          ? 'bg-emerald-50/50 border-emerald-200 text-slate-500 line-through'
                          : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {task.completed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <Circle className="w-4 h-4 text-slate-300 shrink-0" />
                        )}
                        <span className="font-medium truncate">{task.label}</span>
                      </div>
                      <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 shrink-0 no-underline">
                        {task.category}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className={`px-6 py-4 text-white flex items-center justify-between ${type === 'EXIT' ? 'bg-rose-700' : 'bg-emerald-700'}`}>
              <h3 className="text-sm font-bold">
                {type === 'ONBOARDING' ? 'Start Employee Onboarding Checklist' : 'Initiate Exit & F&F Clearance'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-white/80 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Select Employee *</label>
                <select
                  required
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                >
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.firstName} {e.lastName} ({e.employeeCode})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {type === 'ONBOARDING' ? 'Joining Date *' : 'Last Working Day (LWD) *'}
                </label>
                <input
                  required
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              {type === 'EXIT' && (
                <>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Notice Period (Days)</label>
                    <input
                      type="number"
                      min="0"
                      value={noticePeriodDays}
                      onChange={(e) => setNoticePeriodDays(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Exit Reason</label>
                    <input
                      type="text"
                      placeholder="e.g. Better opportunity / Relocation"
                      value={exitReason}
                      onChange={(e) => setExitReason(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                </>
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-slate-600 font-semibold cursor-pointer">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className={`px-5 py-2 rounded-xl text-white font-bold cursor-pointer ${
                    type === 'EXIT' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {submitting ? 'Creating...' : 'Create Checklist'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
