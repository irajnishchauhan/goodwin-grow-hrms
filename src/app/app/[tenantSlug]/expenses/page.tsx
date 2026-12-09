'use client';

import React, { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import {
  Receipt,
  Plus,
  CheckCircle2,
  XCircle,
  Clock,
  Wallet,
  X,
  Trash2,
  CheckCheck
} from 'lucide-react';
import { ExpenseClaim, ExpenseCategory, Employee } from '@/lib/types';
import { useCurrentUser } from '@/lib/auth/useCurrentUser';

const CATEGORIES: { value: ExpenseCategory; label: string }[] = [
  { value: 'TRAVEL', label: 'Travel & Conveyance' },
  { value: 'FUEL_FLEET', label: 'Fuel / Fleet Expense' },
  { value: 'MEALS', label: 'Client / Team Meals' },
  { value: 'LODGING', label: 'Hotel & Lodging' },
  { value: 'SUPPLIES', label: 'Office / Field Supplies' },
  { value: 'MEDICAL', label: 'Medical Reimbursement' },
  { value: 'OTHER', label: 'Other Official Expense' }
];

export default function TenantExpensesPage() {
  const params = useParams();
  const tenantSlug = params.tenantSlug as string;
  const { user, isEmployeeOnly } = useCurrentUser(tenantSlug);

  const [claims, setClaims] = useState<ExpenseClaim[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [currency, setCurrency] = useState('INR');
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REIMBURSED' | 'REJECTED'>('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [employeeId, setEmployeeId] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('TRAVEL');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().split('T')[0]);
  const [receiptRef, setReceiptRef] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchData = async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/tenants/${tenantSlug}/expenses?t=${Date.now()}`, { cache: 'no-store' });
      const json = await res.json();
      if (json.success) {
        setClaims(json.data.claims || []);
        const emps: Employee[] = json.data.employees || [];
        setEmployees(emps);
        setCurrency(json.data.currency || 'INR');
        if (emps.length > 0 && !employeeId) {
          const matched = emps.find(
            (e) =>
              user &&
              ((user.email && e.workEmail?.toLowerCase() === user.email.toLowerCase()) ||
                (user.name && `${e.firstName} ${e.lastName}`.toLowerCase() === user.name.toLowerCase()))
          );
          setEmployeeId(matched?.id || emps[0].id);
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (tenantSlug) fetchData();
  }, [tenantSlug, user?.email]);

  const currentEmp = employees.find(
    (e) =>
      user &&
      ((user.email && e.workEmail?.toLowerCase() === user.email.toLowerCase()) ||
        (user.name && `${e.firstName} ${e.lastName}`.toLowerCase() === user.name.toLowerCase()))
  );

  const visibleClaims = claims
    .filter((c) => {
      if (isEmployeeOnly && currentEmp) return c.employeeId === currentEmp.id;
      return true;
    })
    .filter((c) => (statusFilter === 'ALL' ? true : c.status === statusFilter));

  const pendingTotal = visibleClaims.filter((c) => c.status === 'PENDING').reduce((s, c) => s + c.amount, 0);
  const approvedTotal = visibleClaims.filter((c) => c.status === 'APPROVED').reduce((s, c) => s + c.amount, 0);
  const reimbursedTotal = visibleClaims.filter((c) => c.status === 'REIMBURSED').reduce((s, c) => s + c.amount, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const targetEmpId = isEmployeeOnly ? currentEmp?.id || employeeId : employeeId;
      const emp = employees.find((x) => x.id === targetEmpId);
      const res = await fetch(`/api/tenants/${tenantSlug}/expenses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId: targetEmpId,
          employeeName: emp ? `${emp.firstName} ${emp.lastName}` : user?.name || 'Employee',
          employeeCode: emp?.employeeCode,
          title,
          category,
          amount: Number(amount),
          expenseDate,
          receiptRef,
          description
        })
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Failed to submit claim');
      setModalOpen(false);
      setTitle('');
      setAmount('');
      setReceiptRef('');
      setDescription('');
      fetchData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error submitting claim');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateStatus = async (ids: string[], status: 'APPROVED' | 'REJECTED' | 'REIMBURSED') => {
    try {
      const res = await fetch(`/api/tenants/${tenantSlug}/expenses`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          claimIds: ids,
          status,
          reviewedBy: user?.name || 'Finance Admin'
        })
      });
      const json = await res.json();
      if (json.success) {
        setSelectedIds([]);
        fetchData();
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this expense claim?')) return;
    await fetch(`/api/tenants/${tenantSlug}/expenses?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    fetchData();
  };

  return (
    <div className="space-y-6 max-w-6xl pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <Receipt className="w-6 h-6 text-emerald-600" />
            <span>{isEmployeeOnly ? 'My Expense Claims' : 'Expense Claims & Reimbursements'}</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Submit travel, fuel, meal, and official reimbursements with manager sign-off and payout tracking.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New Expense Claim</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700 flex items-center justify-between">
            <span>Pending Approval</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1 font-mono">
            {currency} {pendingTotal.toLocaleString()}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700 flex items-center justify-between">
            <span>Approved (Ready to Pay)</span>
            <CheckCircle2 className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1 font-mono">
            {currency} {approvedTotal.toLocaleString()}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 flex items-center justify-between">
            <span>Total Reimbursed</span>
            <Wallet className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-black text-emerald-700 mt-1 font-mono">
            {currency} {reimbursedTotal.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Filters & Bulk Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(['ALL', 'PENDING', 'APPROVED', 'REIMBURSED', 'REJECTED'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                statusFilter === st
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        {!isEmployeeOnly && selectedIds.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleUpdateStatus(selectedIds, 'APPROVED')}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" /> Approve ({selectedIds.length})
            </button>
            <button
              type="button"
              onClick={() => handleUpdateStatus(selectedIds, 'REIMBURSED')}
              className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Wallet className="w-3.5 h-3.5" /> Mark Paid
            </button>
          </div>
        )}
      </div>

      {/* Claims Table */}
      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 uppercase font-semibold text-[10px] text-slate-500 tracking-wider border-b border-slate-200">
              <tr>
                {!isEmployeeOnly && <th className="w-10 px-4 py-3.5 text-center">#</th>}
                <th className="px-5 py-3.5">Employee</th>
                <th className="px-5 py-3.5">Expense &amp; Category</th>
                <th className="px-5 py-3.5">Date</th>
                <th className="px-5 py-3.5">Amount</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center text-slate-400">
                    Loading expense claims...
                  </td>
                </tr>
              ) : visibleClaims.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center text-slate-500">
                    No expense claims found. Click &ldquo;New Expense Claim&rdquo; to submit one.
                  </td>
                </tr>
              ) : (
                visibleClaims.map((claim) => (
                  <tr key={claim.id} className="hover:bg-slate-50/70">
                    {!isEmployeeOnly && (
                      <td className="px-4 py-4 text-center">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(claim.id)}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked ? [...prev, claim.id] : prev.filter((id) => id !== claim.id)
                            )
                          }
                          className="w-3.5 h-3.5 rounded border-slate-300 text-emerald-600 cursor-pointer"
                        />
                      </td>
                    )}
                    <td className="px-5 py-4">
                      <div className="font-bold text-slate-900">{claim.employeeName}</div>
                      {claim.employeeCode && <div className="text-[10px] font-mono text-slate-500">{claim.employeeCode}</div>}
                    </td>
                    <td className="px-5 py-4">
                      <div className="font-bold text-slate-900">{claim.title}</div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[10px]">
                          {claim.category.replace('_', ' ')}
                        </span>
                        {claim.receiptRef && <span className="font-mono text-[10px]">Bill: {claim.receiptRef}</span>}
                      </div>
                      {claim.description && <div className="text-[11px] text-slate-500 italic mt-0.5">{claim.description}</div>}
                    </td>
                    <td className="px-5 py-4 font-mono text-slate-600">{claim.expenseDate}</td>
                    <td className="px-5 py-4 font-mono font-extrabold text-slate-900">
                      {currency} {claim.amount.toLocaleString()}
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                          claim.status === 'REIMBURSED'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : claim.status === 'APPROVED'
                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                            : claim.status === 'PENDING'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {claim.status}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {!isEmployeeOnly && claim.status === 'PENDING' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleUpdateStatus([claim.id], 'APPROVED')}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateStatus([claim.id], 'REJECTED')}
                              className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[11px] cursor-pointer"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {!isEmployeeOnly && claim.status === 'APPROVED' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus([claim.id], 'REIMBURSED')}
                            className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] cursor-pointer"
                          >
                            Mark Reimbursed
                          </button>
                        )}
                        {(claim.status === 'PENDING' || !isEmployeeOnly) && (
                          <button
                            type="button"
                            onClick={() => handleDelete(claim.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Delete"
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

      {/* Submit Claim Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Receipt className="w-4 h-4 text-emerald-400" />
                Submit Expense Claim
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
              {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700">{error}</div>}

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
                <label className="block font-bold text-slate-700 mb-1">Expense Title *</label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Client site visit petrol reimbursement"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Category *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Amount ({currency}) *</label>
                  <input
                    required
                    type="number"
                    min="1"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Expense Date *</label>
                  <input
                    required
                    type="date"
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Bill / Receipt No.</label>
                  <input
                    type="text"
                    placeholder="INV-2026-01"
                    value={receiptRef}
                    onChange={(e) => setReceiptRef(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional details for finance verification..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-slate-600 font-semibold cursor-pointer">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Submitting...' : 'Submit Claim'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
