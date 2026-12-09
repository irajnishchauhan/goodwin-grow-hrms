'use client';

import React, { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import {
  Laptop,
  Plus,
  UserCheck,
  RotateCcw,
  Wrench,
  Trash2,
  X,
  Package
} from 'lucide-react';
import { CompanyAsset, AssetCategory, Employee } from '@/lib/types';
import { useCurrentUser } from '@/lib/auth/useCurrentUser';

const ASSET_CATEGORIES: { value: AssetCategory; label: string }[] = [
  { value: 'LAPTOP', label: 'Laptop / Computer' },
  { value: 'MOBILE', label: 'Mobile Phone / Tablet' },
  { value: 'VEHICLE', label: 'Fleet Vehicle / EV' },
  { value: 'SIM_CARD', label: 'Corporate SIM Card' },
  { value: 'ID_BADGE', label: 'ID Card / Access Badge' },
  { value: 'TOOLS', label: 'Tools & Equipment' },
  { value: 'OTHER', label: 'Other Asset' }
];

export default function TenantAssetsPage() {
  const params = useParams();
  const tenantSlug = params.tenantSlug as string;
  const { user, isEmployeeOnly } = useCurrentUser(tenantSlug);

  const [assets, setAssets] = useState<CompanyAsset[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [currency, setCurrency] = useState('INR');
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'AVAILABLE' | 'ASSIGNED' | 'MAINTENANCE'>('ALL');

  // Add modal
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [assetCode, setAssetCode] = useState('');
  const [category, setCategory] = useState<AssetCategory>('LAPTOP');
  const [serialNumber, setSerialNumber] = useState('');
  const [purchaseCost, setPurchaseCost] = useState('');
  const [assignedEmployeeId, setAssignedEmployeeId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Quick assign modal
  const [assigningAsset, setAssigningAsset] = useState<CompanyAsset | null>(null);
  const [assignTargetEmpId, setAssignTargetEmpId] = useState('');

  const fetchData = async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/tenants/${tenantSlug}/assets?t=${Date.now()}`, { cache: 'no-store' });
      const json = await res.json();
      if (json.success) {
        setAssets(json.data.assets || []);
        setEmployees(json.data.employees || []);
        setCurrency(json.data.currency || 'INR');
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

  const visibleAssets = assets
    .filter((a) => (isEmployeeOnly && currentEmp ? a.assignedEmployeeId === currentEmp.id : true))
    .filter((a) => (statusFilter === 'ALL' ? true : a.status === statusFilter));

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const emp = employees.find((x) => x.id === assignedEmployeeId);
      const res = await fetch(`/api/tenants/${tenantSlug}/assets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          assetCode,
          category,
          serialNumber,
          purchaseCost: purchaseCost ? Number(purchaseCost) : undefined,
          assignedEmployeeId: assignedEmployeeId || undefined,
          assignedEmployeeName: emp ? `${emp.firstName} ${emp.lastName}` : undefined
        })
      });
      const json = await res.json();
      if (json.success) {
        setModalOpen(false);
        setName('');
        setAssetCode('');
        setSerialNumber('');
        setPurchaseCost('');
        setAssignedEmployeeId('');
        fetchData();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assigningAsset || !assignTargetEmpId) return;
    const emp = employees.find((x) => x.id === assignTargetEmpId);
    await fetch(`/api/tenants/${tenantSlug}/assets`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        assetId: assigningAsset.id,
        status: 'ASSIGNED',
        assignedEmployeeId: assignTargetEmpId,
        assignedEmployeeName: emp ? `${emp.firstName} ${emp.lastName}` : 'Employee'
      })
    });
    setAssigningAsset(null);
    setAssignTargetEmpId('');
    fetchData();
  };

  const handleStatusChange = async (assetId: string, status: 'AVAILABLE' | 'MAINTENANCE') => {
    await fetch(`/api/tenants/${tenantSlug}/assets`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ assetId, status })
    });
    fetchData();
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Remove this asset from inventory?')) return;
    await fetch(`/api/tenants/${tenantSlug}/assets?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    fetchData();
  };

  return (
    <div className="space-y-6 max-w-6xl pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <Laptop className="w-6 h-6 text-emerald-600" />
            <span>{isEmployeeOnly ? 'My Assigned Assets' : 'Company Asset & Equipment Register'}</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Track laptops, phones, vehicles, SIM cards, and badges assigned to employees with return tracking.
          </p>
        </div>

        {!isEmployeeOnly && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Company Asset</span>
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs">
          <div className="text-[10px] font-bold uppercase text-slate-500">Total Assets</div>
          <div className="text-2xl font-black text-slate-900 mt-1 font-mono">{visibleAssets.length}</div>
        </div>
        <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 shadow-xs">
          <div className="text-[10px] font-bold uppercase text-emerald-700">Assigned</div>
          <div className="text-2xl font-black text-emerald-800 mt-1 font-mono">
            {visibleAssets.filter((a) => a.status === 'ASSIGNED').length}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-200 shadow-xs">
          <div className="text-[10px] font-bold uppercase text-blue-700">Available in Stock</div>
          <div className="text-2xl font-black text-blue-800 mt-1 font-mono">
            {visibleAssets.filter((a) => a.status === 'AVAILABLE').length}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200 shadow-xs">
          <div className="text-[10px] font-bold uppercase text-amber-700">Maintenance</div>
          <div className="text-2xl font-black text-amber-800 mt-1 font-mono">
            {visibleAssets.filter((a) => a.status === 'MAINTENANCE').length}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex items-center gap-1.5 flex-wrap">
        {(['ALL', 'ASSIGNED', 'AVAILABLE', 'MAINTENANCE'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
              statusFilter === st ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {/* Asset Table */}
      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 uppercase font-semibold text-[10px] text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3.5">Asset Code</th>
                <th className="px-5 py-3.5">Item &amp; Serial</th>
                <th className="px-5 py-3.5">Category</th>
                <th className="px-5 py-3.5">Assigned To</th>
                <th className="px-5 py-3.5">Status</th>
                {!isEmployeeOnly && <th className="px-5 py-3.5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-slate-400">Loading assets...</td>
                </tr>
              ) : visibleAssets.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-slate-500">
                    <Package className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                    No assets recorded yet.
                  </td>
                </tr>
              ) : (
                visibleAssets.map((asset) => (
                  <tr key={asset.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-4 font-mono font-bold text-emerald-700">{asset.assetCode}</td>
                    <td className="px-5 py-4">
                      <div className="font-bold text-slate-900">{asset.name}</div>
                      <div className="text-[10px] font-mono text-slate-500">
                        {asset.serialNumber ? `SN: ${asset.serialNumber}` : 'No serial'}
                        {asset.purchaseCost ? ` · ${currency} ${asset.purchaseCost.toLocaleString()}` : ''}
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-[10px]">
                        {asset.category.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      {asset.assignedEmployeeName ? (
                        <div>
                          <div className="font-bold text-slate-900">{asset.assignedEmployeeName}</div>
                          {asset.assignedDate && <div className="text-[10px] text-slate-500">Since {asset.assignedDate}</div>}
                        </div>
                      ) : (
                        <span className="text-slate-400 italic">In Inventory</span>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                          asset.status === 'ASSIGNED'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : asset.status === 'AVAILABLE'
                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {asset.status}
                      </span>
                    </td>
                    {!isEmployeeOnly && (
                      <td className="px-5 py-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {asset.status !== 'ASSIGNED' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setAssigningAsset(asset);
                                setAssignTargetEmpId(employees[0]?.id || '');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                            >
                              <UserCheck className="w-3 h-3" /> Assign
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(asset.id, 'AVAILABLE')}
                              className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" /> Return
                            </button>
                          )}
                          {asset.status !== 'MAINTENANCE' && (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(asset.id, 'MAINTENANCE')}
                              className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 cursor-pointer"
                              title="Mark Under Maintenance"
                            >
                              <Wrench className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDelete(asset.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Delete asset"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Asset Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">Register Company Asset</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Asset Name *</label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Dell Latitude 5430 Laptop"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Category *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as AssetCategory)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                  >
                    {ASSET_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>{c.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Asset Code</label>
                  <input
                    type="text"
                    placeholder="AST-001"
                    value={assetCode}
                    onChange={(e) => setAssetCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Serial / IMEI / Reg No.</label>
                  <input
                    type="text"
                    value={serialNumber}
                    onChange={(e) => setSerialNumber(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Value ({currency})</label>
                  <input
                    type="number"
                    value={purchaseCost}
                    onChange={(e) => setPurchaseCost(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Assign Immediately (Optional)</label>
                <select
                  value={assignedEmployeeId}
                  onChange={(e) => setAssignedEmployeeId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                >
                  <option value="">-- Keep Available in Stock --</option>
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.firstName} {e.lastName} ({e.employeeCode})
                    </option>
                  ))}
                </select>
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
                  {submitting ? 'Saving...' : 'Save Asset'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assign Asset Modal */}
      {assigningAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 space-y-4 text-xs">
            <h3 className="text-sm font-bold text-slate-900">Assign {assigningAsset.name}</h3>
            <form onSubmit={handleAssign} className="space-y-4">
              <select
                required
                value={assignTargetEmpId}
                onChange={(e) => setAssignTargetEmpId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
              >
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.firstName} {e.lastName} ({e.employeeCode})
                  </option>
                ))}
              </select>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAssigningAsset(null)} className="px-3 py-1.5 text-slate-600 font-semibold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-1.5 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer">
                  Confirm Assignment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
