'use client';

import React, { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import {
  Target,
  Plus,
  Star,
  Trash2,
  X,
  TrendingUp
} from 'lucide-react';
import { PerformanceGoal, Employee } from '@/lib/types';
import { useCurrentUser } from '@/lib/auth/useCurrentUser';

export default function TenantPerformancePage() {
  const params = useParams();
  const tenantSlug = params.tenantSlug as string;
  const { user, isEmployeeOnly } = useCurrentUser(tenantSlug);

  const [goals, setGoals] = useState<PerformanceGoal[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [employeeId, setEmployeeId] = useState('');
  const [cycle, setCycle] = useState(`FY ${new Date().getFullYear()}-${String(new Date().getFullYear() + 1).slice(-2)}`);
  const [title, setTitle] = useState('');
  const [kpiTarget, setKpiTarget] = useState('');
  const [weightage, setWeightage] = useState(25);
  const [submitting, setSubmitting] = useState(false);

  const fetchData = async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/tenants/${tenantSlug}/performance?t=${Date.now()}`, { cache: 'no-store' });
      const json = await res.json();
      if (json.success) {
        setGoals(json.data.goals || []);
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

  const currentEmp = employees.find(
    (e) =>
      user &&
      ((user.email && e.workEmail?.toLowerCase() === user.email.toLowerCase()) ||
        (user.name && `${e.firstName} ${e.lastName}`.toLowerCase() === user.name.toLowerCase()))
  );

  const visibleGoals = goals.filter((g) => (isEmployeeOnly && currentEmp ? g.employeeId === currentEmp.id : true));

  const avgProgress =
    visibleGoals.length > 0
      ? Math.round(visibleGoals.reduce((s, g) => s + g.progress, 0) / visibleGoals.length)
      : 0;

  const ratedGoals = visibleGoals.filter((g) => g.managerRating);
  const avgRating =
    ratedGoals.length > 0
      ? (ratedGoals.reduce((s, g) => s + (g.managerRating || 0), 0) / ratedGoals.length).toFixed(1)
      : '—';

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const targetEmpId = isEmployeeOnly ? currentEmp?.id || employeeId : employeeId;
      const emp = employees.find((x) => x.id === targetEmpId);
      const res = await fetch(`/api/tenants/${tenantSlug}/performance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId: targetEmpId,
          employeeName: emp ? `${emp.firstName} ${emp.lastName}` : user?.name || 'Employee',
          departmentName: emp?.departmentName,
          cycle,
          title,
          kpiTarget,
          weightage
        })
      });
      const json = await res.json();
      if (json.success) {
        setModalOpen(false);
        setTitle('');
        setKpiTarget('');
        fetchData();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdate = async (goalId: string, patch: Partial<PerformanceGoal>) => {
    setGoals((prev) => prev.map((g) => (g.id === goalId ? { ...g, ...patch } : g)));
    await fetch(`/api/tenants/${tenantSlug}/performance`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ goalId, ...patch })
    });
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this KRA goal?')) return;
    await fetch(`/api/tenants/${tenantSlug}/performance?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    fetchData();
  };

  return (
    <div className="space-y-6 max-w-6xl pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <Target className="w-6 h-6 text-emerald-600" />
            <span>{isEmployeeOnly ? 'My Goals & Performance (KRA)' : 'Performance Management & Appraisals'}</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Set quarterly/annual KRAs, track live completion progress, and record self &amp; manager appraisal ratings.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Assign KRA / Goal</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
          <div className="text-[10px] font-bold uppercase text-slate-500">Active KRA Goals</div>
          <div className="text-2xl font-black text-slate-900 mt-1 font-mono">{visibleGoals.length}</div>
        </div>
        <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 shadow-xs">
          <div className="text-[10px] font-bold uppercase text-emerald-700 flex items-center justify-between">
            <span>Average Goal Progress</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-emerald-800 mt-1 font-mono">{avgProgress}%</div>
        </div>
        <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200 shadow-xs">
          <div className="text-[10px] font-bold uppercase text-amber-700 flex items-center justify-between">
            <span>Average Appraisal Rating</span>
            <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
          </div>
          <div className="text-2xl font-black text-amber-800 mt-1 font-mono">{avgRating} / 5</div>
        </div>
      </div>

      {/* Goals List */}
      {loading ? (
        <div className="p-10 text-center text-xs text-slate-400">Loading performance goals...</div>
      ) : visibleGoals.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white border border-dashed border-slate-300 text-center space-y-2">
          <Target className="w-8 h-8 text-slate-300 mx-auto" />
          <div className="text-sm font-bold text-slate-700">No performance goals assigned yet</div>
          <p className="text-xs text-slate-500">Click &ldquo;Assign KRA / Goal&rdquo; to start tracking targets and appraisals.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleGoals.map((goal) => (
            <div key={goal.id} className="p-5 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-4 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-extrabold text-sm text-slate-900">{goal.title}</span>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                      {goal.cycle}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Weight: {goal.weightage}%
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    <strong>{goal.employeeName}</strong> &bull; Target: {goal.kpiTarget}
                  </div>
                </div>
                {!isEmployeeOnly && (
                  <button type="button" onClick={() => handleDelete(goal.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Progress Slider */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between font-bold text-[11px]">
                  <span className="text-slate-600">Achievement Progress</span>
                  <span className="font-mono text-emerald-700">{goal.progress}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={goal.progress}
                  onChange={(e) => handleUpdate(goal.id, { progress: Number(e.target.value) })}
                  className="w-full accent-emerald-600 cursor-pointer"
                />
              </div>

              {/* Ratings */}
              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Self Rating</span>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => handleUpdate(goal.id, { selfRating: star, status: 'SUBMITTED' })}
                        className="cursor-pointer"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            (goal.selfRating || 0) >= star ? 'text-blue-500 fill-blue-500' : 'text-slate-200'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Manager Appraisal</span>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        disabled={isEmployeeOnly}
                        onClick={() => handleUpdate(goal.id, { managerRating: star, status: 'REVIEWED' })}
                        className={isEmployeeOnly ? 'cursor-default' : 'cursor-pointer'}
                      >
                        <Star
                          className={`w-4 h-4 ${
                            (goal.managerRating || 0) >= star ? 'text-amber-500 fill-amber-400' : 'text-slate-200'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Goal Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">Assign Performance Goal (KRA)</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-6 space-y-4 text-xs">
              {!isEmployeeOnly && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Employee *</label>
                  <select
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
              )}
              <div>
                <label className="block font-bold text-slate-700 mb-1">Goal / KRA Title *</label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Achieve 98% on-time fleet battery dispatch SLA"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Measurable KPI Target *</label>
                <input
                  required
                  type="text"
                  placeholder="e.g. < 2% delayed deliveries per month"
                  value={kpiTarget}
                  onChange={(e) => setKpiTarget(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Review Cycle</label>
                  <input
                    type="text"
                    value={cycle}
                    onChange={(e) => setCycle(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Weightage (%)</label>
                  <input
                    type="number"
                    min={5}
                    max={100}
                    value={weightage}
                    onChange={(e) => setWeightage(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-slate-600 font-semibold cursor-pointer">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                >
                  {submitting ? 'Saving...' : 'Create Goal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
