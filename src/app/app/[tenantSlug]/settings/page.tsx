'use client';

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  Settings,
  Building2,
  Palette,
  CreditCard,
  Key,
  Save,
  CheckCircle2,
  Globe,
  Mail,
  Phone,
  MapPin,
  Calendar,
  DollarSign,
  Copy,
  Check,
  RefreshCw,
  Upload,
  Trash2,
  Clock,
  ShieldCheck,
  Image as ImageIcon
} from 'lucide-react';
import { Tenant } from '@/lib/types';
import RoleGuard from '@/components/RoleGuard';

const BRAND_COLORS = [
  { name: 'Emerald Green', value: '#059669', bgClass: 'bg-emerald-600' },
  { name: 'Amber Gold', value: '#D97706', bgClass: 'bg-amber-600' },
  { name: 'Royal Indigo', value: '#4F46E5', bgClass: 'bg-indigo-600' },
  { name: 'Corporate Blue', value: '#2563EB', bgClass: 'bg-blue-600' },
  { name: 'Deep Violet', value: '#7C3AED', bgClass: 'bg-purple-600' },
  { name: 'Crimson Rose', value: '#E11D48', bgClass: 'bg-rose-600' },
  { name: 'Slate Executive', value: '#334155', bgClass: 'bg-slate-700' }
];

const CURRENCIES = [
  { code: 'INR', symbol: '₹', label: 'INR - Indian Rupee (₹)' },
  { code: 'USD', symbol: '$', label: 'USD - US Dollar ($)' },
  { code: 'EUR', symbol: '€', label: 'EUR - Euro (€)' },
  { code: 'GBP', symbol: '£', label: 'GBP - British Pound (£)' },
  { code: 'AED', symbol: 'د.إ', label: 'AED - UAE Dirham (د.إ)' },
  { code: 'SGD', symbol: 'S$', label: 'SGD - Singapore Dollar (S$)' },
  { code: 'CAD', symbol: '$', label: 'CAD - Canadian Dollar ($)' },
  { code: 'AUD', symbol: '$', label: 'AUD - Australian Dollar ($)' }
];

const TIMEZONES = [
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST +5:30) - New Delhi, Mumbai' },
  { value: 'America/New_York', label: 'America/New_York (EST -5:00) - Eastern Time' },
  { value: 'America/Los_Angeles', label: 'America/Los_Angeles (PST -8:00) - Pacific Time' },
  { value: 'Europe/London', label: 'Europe/London (GMT +0:00) - London' },
  { value: 'Europe/Paris', label: 'Europe/Paris (CET +1:00) - Paris, Berlin' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (GST +4:00) - Dubai, Abu Dhabi' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (SGT +8:00) - Singapore' },
  { value: 'Asia/Tokyo', label: 'Asia/Tokyo (JST +9:00) - Tokyo' }
];

const FISCAL_YEARS = [
  'April - March',
  'January - December',
  'July - June',
  'October - September'
];

export default function TenantSettingsPage() {
  const params = useParams();
  const tenantSlug = params.tenantSlug as string;

  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [tenant, setTenant] = useState<Tenant | null>(null);

  // Form Fields
  const [name, setName] = useState('');
  const [companyCode, setCompanyCode] = useState('');
  const [industry, setIndustry] = useState('');
  const [website, setWebsite] = useState('');
  const [businessEmail, setBusinessEmail] = useState('');
  const [businessPhone, setBusinessPhone] = useState('');
  const [registeredAddress, setRegisteredAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateVal, setStateVal] = useState('');
  const [country, setCountry] = useState('India');
  const [postalCode, setPostalCode] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [financialYear, setFinancialYear] = useState('April - March');
  const [primaryColor, setPrimaryColor] = useState('#059669');
  const [logoUrl, setLogoUrl] = useState('');
  const [weeklyOffDays, setWeeklyOffDays] = useState<string[]>([]);
  const [sandwichLeavePolicy, setSandwichLeavePolicy] = useState(true);

  // Keka Statutory & Comp-Off Policies
  const [pfEnabled, setPfEnabled] = useState(false);
  const [esiEnabled, setEsiEnabled] = useState(false);
  const [ptEnabled, setPtEnabled] = useState(false);
  const [tdsEnabled, setTdsEnabled] = useState(false);
  const [ptState, setPtState] = useState('Madhya Pradesh');
  const [compOffEnabled, setCompOffEnabled] = useState(true);
  const [monthlyPaidLeaveLimit, setMonthlyPaidLeaveLimit] = useState<number>(1.5);

  const [savedMsg, setSavedMsg] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    const fetchTenant = async () => {
      try {
        setLoading(true);
        const res = await fetch(`/api/tenants/${tenantSlug}`);
        const json = await res.json();
        if (json.success && json.data?.tenant) {
          const t: Tenant = json.data.tenant;
          setTenant(t);
          setName(t.name || '');
          setCompanyCode(t.companyCode || '');
          setIndustry(t.industry || '');
          setWebsite(t.website || '');
          setBusinessEmail(t.businessEmail || '');
          setBusinessPhone(t.businessPhone || '');
          setRegisteredAddress(t.registeredAddress || '');
          setCity(t.city || '');
          setStateVal(t.state || '');
          setCountry(t.country || 'India');
          setPostalCode(t.postalCode || '');
          setCurrency(t.currency || 'INR');
          setTimezone(t.timezone || 'Asia/Kolkata');
          setFinancialYear(t.financialYear || 'April - March');
          setPrimaryColor(t.primaryColor || '#059669');
          setLogoUrl(t.logoUrl || '');
          setWeeklyOffDays(t.weeklyOffDays || []);
          setSandwichLeavePolicy(t.sandwichLeavePolicy !== undefined ? t.sandwichLeavePolicy : true);
          if (t.statutoryConfig) {
            setPfEnabled(Boolean(t.statutoryConfig.pfEnabled));
            setEsiEnabled(Boolean(t.statutoryConfig.esiEnabled));
            setPtEnabled(Boolean(t.statutoryConfig.ptEnabled));
            setTdsEnabled(Boolean(t.statutoryConfig.tdsEnabled));
            if (t.statutoryConfig.ptState) setPtState(t.statutoryConfig.ptState);
          }
          if (t.compOffPolicy) {
            setCompOffEnabled(t.compOffPolicy.enabled !== undefined ? Boolean(t.compOffPolicy.enabled) : true);
          }
          setMonthlyPaidLeaveLimit(
            t.monthlyPaidLeaveLimit !== undefined && Number.isFinite(Number(t.monthlyPaidLeaveLimit))
              ? Number(t.monthlyPaidLeaveLimit)
              : 1.5
          );
        }
      } catch (e) {
        console.error('Failed to load tenant settings:', e);
      } finally {
        setLoading(false);
      }
    };
    if (tenantSlug) fetchTenant();
  }, [tenantSlug]);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setErrorMsg('Logo image must be smaller than 2MB');
      return;
    }
    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      setErrorMsg(null);
      const payload = {
        name,
        companyCode,
        industry,
        website,
        businessEmail,
        businessPhone,
        registeredAddress,
        city,
        state: stateVal,
        country,
        postalCode,
        currency,
        timezone,
        financialYear,
        primaryColor,
        logoUrl,
        weeklyOffDays,
        sandwichLeavePolicy,
        statutoryConfig: {
          pfEnabled,
          esiEnabled,
          ptEnabled,
          tdsEnabled,
          ptState
        },
        compOffPolicy: {
          enabled: compOffEnabled,
          minHoursForFullDay: 7.0,
          minHoursForHalfDay: 4.0
        },
        monthlyPaidLeaveLimit: Math.max(0, Number(monthlyPaidLeaveLimit) || 0)
      };

      const res = await fetch(`/api/tenants/${tenantSlug}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json = await res.json();
      if (json.success && json.data?.tenant) {
        setTenant(json.data.tenant);
        setSavedMsg(true);
        router.refresh();
        setTimeout(() => setSavedMsg(false), 4000);
      } else {
        setErrorMsg(json.error || 'Failed to save settings');
      }
    } catch (err) {
      console.error('Failed to save workspace settings:', err);
      setErrorMsg('Error updating workspace settings');
    } finally {
      setSaving(false);
    }
  };

  const copyTenantId = () => {
    if (tenant?.id) {
      navigator.clipboard.writeText(tenant.id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    }
  };

  return (
    <RoleGuard
      tenantSlug={tenantSlug}
      requiredRoles={['COMPANY_ADMIN', 'SUPER_ADMIN']}
      moduleName="Company Settings & Branding"
    >
      <div className="space-y-6 max-w-5xl pb-16">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-2 bg-emerald-50 text-emerald-600 rounded-xl border border-emerald-100">
                <Settings className="w-5 h-5" />
              </span>
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                Enterprise Workspace & Branding Settings
              </h1>
            </div>
            <p className="text-xs text-slate-500 mt-1 pl-10">
              Manage company profile, white-label visual identity, regional currency defaults, and security keys.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={handleSave}
              disabled={saving || loading}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs shadow-sm shadow-emerald-700/20 transition-all disabled:opacity-50"
            >
              {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{saving ? 'Saving...' : 'Save Settings'}</span>
            </button>
          </div>
        </div>

        {/* Success Alert */}
        {savedMsg && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2.5 shadow-sm animate-fade-in">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <span className="font-semibold">Settings Successfully Persisted!</span> Workspace settings, regional preferences, and brand themes have been saved and synced with cloud database.
            </div>
          </div>
        )}

        {/* Error Alert */}
        {errorMsg && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-2.5 shadow-sm animate-fade-in">
            <span className="font-semibold">⚠️ {errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-rose-700 hover:text-rose-900 font-bold text-xs"
            >
              Dismiss
            </button>
          </div>
        )}

        {loading ? (
          <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 shadow-sm">
            <RefreshCw className="w-6 h-6 animate-spin text-emerald-600 mx-auto mb-2" />
            <p className="text-xs text-slate-500 font-medium">Loading workspace settings...</p>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-6">
            {/* 1. Company Profile & Legal Identity */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
              <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                <Building2 className="w-4 h-4 text-emerald-600" />
                <h2 className="text-sm font-bold text-slate-900">Company Identity & Registration</h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">
                    Company Registered Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 font-medium"
                    placeholder="e.g. Goodwin Batteries Pvt Ltd"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">
                    Company Code / Acronym <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={companyCode}
                    onChange={(e) => setCompanyCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 uppercase font-mono"
                    placeholder="e.g. GOODWIN-BAT-FLT"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">Industry Sector</label>
                  <input
                    type="text"
                    value={industry}
                    onChange={(e) => setIndustry(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    placeholder="e.g. Electrical Equipment & Electronics Manufacturing"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">Corporate Website</label>
                  <div className="relative">
                    <Globe className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
                    <input
                      type="url"
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                      placeholder="https://goodwinbatteries.com"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Regional & Financial Preferences */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
              <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                <DollarSign className="w-4 h-4 text-emerald-600" />
                <h2 className="text-sm font-bold text-slate-900">Regional, Currency & Fiscal Settings</h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">
                    Operating Currency <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 font-medium"
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-400 mt-1">Used for all payroll, salary slips and financial computations.</p>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">
                    Workspace Timezone <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 font-medium"
                  >
                    {TIMEZONES.map((tz) => (
                      <option key={tz.value} value={tz.value}>
                        {tz.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-400 mt-1">Controls attendance punch clocks and shift cutoff schedules.</p>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">
                    Financial Year Cycle <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={financialYear}
                    onChange={(e) => setFinancialYear(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 font-medium"
                  >
                    {FISCAL_YEARS.map((fy) => (
                      <option key={fy} value={fy}>
                        {fy}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-400 mt-1">Defines annual leave reset and tax assessment period.</p>
                </div>
              </div>
            </div>

            {/* Work-Week Schedule & Weekly Off Days */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-emerald-600" />
                  <h2 className="text-sm font-bold text-slate-900">Work-Week Policy &amp; Weekly Off Days</h2>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold">
                  {weeklyOffDays.length === 0 ? '7 Days / Continuous' : `${7 - weeklyOffDays.length} Work Days / ${weeklyOffDays.length} Off`}
                </span>
              </div>

              <div className="space-y-3 text-xs">
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setWeeklyOffDays(['SUNDAY'])}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                      weeklyOffDays.length === 1 && weeklyOffDays[0] === 'SUNDAY'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Preset: Standard 6-Day Week (Sunday Off)
                  </button>
                  <button
                    type="button"
                    onClick={() => setWeeklyOffDays(['SATURDAY', 'SUNDAY'])}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                      weeklyOffDays.length === 2 && weeklyOffDays.includes('SATURDAY') && weeklyOffDays.includes('SUNDAY')
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Preset: Corporate 5-Day Week (Sat &amp; Sun Off)
                  </button>
                  <button
                    type="button"
                    onClick={() => setWeeklyOffDays([])}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                      weeklyOffDays.length === 0
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Preset: 7-Day Continuous Production
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2 pt-2">
                  {['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'].map((day) => {
                    const isOff = weeklyOffDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => {
                          if (isOff) {
                            setWeeklyOffDays(weeklyOffDays.filter((d) => d !== day));
                          } else {
                            setWeeklyOffDays([...weeklyOffDays, day]);
                          }
                        }}
                        className={`p-3 rounded-xl border text-center transition-all cursor-pointer ${
                          isOff
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-bold shadow-2xs'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 font-medium'
                        }`}
                      >
                        <div className="text-[10px] text-slate-400">{day.slice(0, 3)}</div>
                        <div className="text-xs font-bold mt-0.5">{isOff ? 'OFF' : 'WORK'}</div>
                      </button>
                    );
                  })}
                </div>

                <p className="text-[11px] text-slate-500 pt-1">
                  Prorated attendance and payroll calculations automatically count weekly off days as paid rest days for all workforce members.
                </p>

                {/* Keka-Grade Sandwich Leave Policy Toggle */}
                <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <span className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                      Sandwich Leave Policy (Standard Keka / Enterprise Rule)
                    </span>
                    <p className="text-[11px] text-slate-500 max-w-xl">
                      When enabled, if an employee takes leaves on both the day immediately before and after a weekly off or public holiday, the intervening off day is treated and deducted as leave.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSandwichLeavePolicy(!sandwichLeavePolicy)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      sandwichLeavePolicy ? 'bg-emerald-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                        sandwichLeavePolicy ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Keka-Grade Comp-Off & Holiday Work Policy Toggle */}
                <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <span className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                      Compensatory Off (Comp-Off) on Holiday/Weekly-Off Work
                    </span>
                    <p className="text-[11px] text-slate-500 max-w-xl">
                      When enabled, punches recorded on declared public holidays or scheduled weekly offs automatically credit an approved day toward payable attendance.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCompOffEnabled(!compOffEnabled)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      compOffEnabled ? 'bg-emerald-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                        compOffEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Monthly Paid Leave Cap (1.5 Days / Month Paid, Rest Unpaid) */}
                <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <span className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                      Monthly Paid Leave Limit (Days / Month)
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Rest Unpaid (LOP)
                      </span>
                    </span>
                    <p className="text-[11px] text-slate-500 max-w-xl">
                      Maximum paid leave days allowed per employee per calendar month (default: <strong>1.5 days</strong>). Any leave beyond this monthly limit is automatically deducted as Unpaid Leave (LOP) during payroll calculation.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="31"
                      value={monthlyPaidLeaveLimit}
                      onChange={(e) => setMonthlyPaidLeaveLimit(Math.max(0, parseFloat(e.target.value) || 0))}
                      className="w-24 px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono font-bold text-xs text-slate-900 text-center focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                    />
                    <span className="text-xs font-semibold text-slate-500">days / mo</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Keka Statutory Compliance Configuration Card */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <h2 className="text-sm font-bold text-slate-900">Statutory Deductions &amp; Tax Compliance (Keka Engine)</h2>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-mono">
                  Indian Payroll Compliance
                </span>
              </div>

              <p className="text-xs text-slate-500">
                Configure which statutory deductions are active for this company. Disabled components are automatically zeroed out on all payslips.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                {/* PF Toggle */}
                <div className="p-4 rounded-xl border border-slate-200 flex items-center justify-between gap-3 bg-slate-50/50">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-slate-800 block">Provident Fund (EPF)</span>
                    <span className="text-[11px] text-slate-500 block">12% on Basic Pay (Max ₹1,800/mo)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPfEnabled(!pfEnabled)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      pfEnabled ? 'bg-emerald-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                        pfEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* ESI Toggle */}
                <div className="p-4 rounded-xl border border-slate-200 flex items-center justify-between gap-3 bg-slate-50/50">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-slate-800 block">Employee State Insurance (ESI)</span>
                    <span className="text-[11px] text-slate-500 block">0.75% for Gross &le; ₹21,000/mo</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEsiEnabled(!esiEnabled)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      esiEnabled ? 'bg-emerald-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                        esiEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* PT Toggle */}
                <div className="p-4 rounded-xl border border-slate-200 flex items-center justify-between gap-3 bg-slate-50/50">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-slate-800 block">Professional Tax (PT)</span>
                    <span className="text-[11px] text-slate-500 block">State statutory slab (₹150 - ₹208/mo)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPtEnabled(!ptEnabled)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      ptEnabled ? 'bg-emerald-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                        ptEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* TDS Toggle */}
                <div className="p-4 rounded-xl border border-slate-200 flex items-center justify-between gap-3 bg-slate-50/50">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-slate-800 block">Income Tax TDS (115BAC / Old)</span>
                    <span className="text-[11px] text-slate-500 block">Auto-deducted for annual salary &gt; ₹7 LPA</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTdsEnabled(!tdsEnabled)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      tdsEnabled ? 'bg-emerald-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                        tdsEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>

            {/* 3. Registered Office & Contact Details */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
              <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                <MapPin className="w-4 h-4 text-emerald-600" />
                <h2 className="text-sm font-bold text-slate-900">Corporate Office & Communications</h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">Official Business Email</label>
                  <div className="relative">
                    <Mail className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
                    <input
                      type="email"
                      value={businessEmail}
                      onChange={(e) => setBusinessEmail(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                      placeholder="info@goodwinbatteries.com"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">Helpline / Support Phone</label>
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
                    <input
                      type="tel"
                      value={businessPhone}
                      onChange={(e) => setBusinessPhone(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                      placeholder="+91 9667724411"
                    />
                  </div>
                </div>

                <div className="md:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1.5">Registered Office Address</label>
                  <input
                    type="text"
                    value={registeredAddress}
                    onChange={(e) => setRegisteredAddress(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    placeholder="e.g. Second Floor, Shop No. 202, Samiksh Landmark, Tejpur Gadbadi, AB Road"
                  />
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:col-span-2">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">City</label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                      placeholder="Indore"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">State / Province</label>
                    <input
                      type="text"
                      value={stateVal}
                      onChange={(e) => setStateVal(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                      placeholder="Madhya Pradesh"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Postal Code</label>
                    <input
                      type="text"
                      value={postalCode}
                      onChange={(e) => setPostalCode(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 font-mono"
                      placeholder="452012"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Country</label>
                    <input
                      type="text"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                      placeholder="India"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 4. White-Label Branding & Primary Accent */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
              <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                <Palette className="w-4 h-4 text-emerald-600" />
                <h2 className="text-sm font-bold text-slate-900">White-Label Brand Identity & Theme</h2>
              </div>

              <div className="space-y-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-2">Primary Accent Color Theme</label>
                  <div className="flex flex-wrap items-center gap-3">
                    {BRAND_COLORS.map((col) => (
                      <button
                        type="button"
                        key={col.value}
                        onClick={() => setPrimaryColor(col.value)}
                        className={`group relative flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-medium transition-all ${
                          primaryColor.toLowerCase() === col.value.toLowerCase()
                            ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                            : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full shadow-inner border border-black/10 shrink-0"
                          style={{ backgroundColor: col.value }}
                        />
                        <span>{col.name}</span>
                        {primaryColor.toLowerCase() === col.value.toLowerCase() && (
                          <Check className="w-3 h-3 text-emerald-400" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Company Logo Configuration */}
                <div className="pt-3 border-t border-slate-100 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <label className="block font-semibold text-slate-700">Company Logo (ERP & Payslips)</label>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Attached to employee salary slips, platform gateway, and navigation bar.
                      </p>
                    </div>
                    {logoUrl && (
                      <button
                        type="button"
                        onClick={() => setLogoUrl('')}
                        className="text-rose-600 hover:text-rose-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Remove Logo</span>
                      </button>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-4 rounded-xl border border-slate-200 bg-slate-50">
                    <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 shadow-sm flex items-center justify-center p-2 shrink-0">
                      {logoUrl ? (
                        <img src={logoUrl} alt="Company Logo" className="w-full h-full object-contain" />
                      ) : (
                        <ImageIcon className="w-6 h-6 text-slate-300" />
                      )}
                    </div>

                    <div className="flex-1 space-y-2 w-full">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer shadow-sm flex items-center gap-1.5 transition-colors">
                          <Upload className="w-3.5 h-3.5" />
                          <span>Upload Logo File</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleLogoUpload}
                            className="hidden"
                          />
                        </label>

                        <button
                          type="button"
                          onClick={() => setLogoUrl('/goodwin-logo.png')}
                          className="px-3 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                        >
                          Use Official Goodwin Logo
                        </button>
                      </div>

                      <div className="relative">
                        <input
                          type="text"
                          value={logoUrl}
                          onChange={(e) => setLogoUrl(e.target.value)}
                          placeholder="Or paste direct image URL (https://... or /goodwin-logo.png)"
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 text-[11px] font-mono focus:outline-none focus:ring-1 focus:ring-emerald-500"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Live Preview Card */}
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    {logoUrl ? (
                      <img
                        src={logoUrl}
                        alt="Logo Preview"
                        className="w-10 h-10 rounded-xl object-contain bg-white p-1 border border-slate-200 shadow-sm"
                      />
                    ) : (
                      <div
                        className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-white shadow-sm text-sm"
                        style={{ backgroundColor: primaryColor }}
                      >
                        {name ? name.substring(0, 2).toUpperCase() : 'GW'}
                      </div>
                    )}
                    <div>
                      <div className="font-bold text-slate-900 text-xs">{name || 'Your Company'}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        Brand Accent: {primaryColor} &bull; Logo: {logoUrl ? 'Active' : 'Fallback Letter'}
                      </div>
                    </div>
                  </div>
                  <div
                    className="px-3 py-1.5 rounded-lg text-[11px] font-bold text-white shadow-sm"
                    style={{ backgroundColor: primaryColor }}
                  >
                    Active Accent
                  </div>
                </div>
              </div>
            </div>

            {/* 5. Subscription & Capacity */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
              <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                <CreditCard className="w-4 h-4 text-emerald-600" />
                <h2 className="text-sm font-bold text-slate-900">Subscription & Enterprise Capacity</h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">Plan Tier</span>
                  <div className="text-base font-extrabold text-slate-900 mt-1 capitalize">
                    {tenant?.planId || 'Enterprise'} Edition
                  </div>
                  <span className="inline-block mt-2 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                    Active Multi-Tenant License
                  </span>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">Seats Capacity</span>
                  <div className="text-base font-extrabold text-slate-900 mt-1">
                    {tenant?.maxEmployees || 500} Total Seats
                  </div>
                  <p className="text-[11px] text-slate-500 mt-2">Unlimited department trees & employee directories</p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">Portal Domain</span>
                  <div className="text-xs font-mono font-semibold text-slate-800 mt-1.5 truncate">
                    {tenant?.domain || `${tenantSlug}.goodwingrow.ai`}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-2">SSL encrypted custom tenant subdomain</p>
                </div>
              </div>
            </div>

            {/* 6. Tenant Security & API Integration */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
              <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                <Key className="w-4 h-4 text-emerald-600" />
                <h2 className="text-sm font-bold text-slate-900">Tenant Security & API Headers</h2>
              </div>

              <div className="space-y-2 text-xs">
                <label className="block text-slate-600 font-medium">Tenant Workspace Identifier (X-TENANT-ID)</label>
                <div className="flex items-center gap-2">
                  <div className="flex-1 p-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-slate-800 text-xs font-semibold select-all">
                    {tenant?.id || 'tenant-id'}
                  </div>
                  <button
                    type="button"
                    onClick={copyTenantId}
                    className="flex items-center gap-1.5 px-3.5 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-xs transition-colors"
                  >
                    {copiedId ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedId ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-400">
                  Required in all external API webhooks and automated biometric machine sync headers.
                </p>
              </div>
            </div>

            {/* Bottom Save Action */}
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
              <button
                type="submit"
                disabled={saving || loading}
                className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-700/20 transition-all hover:scale-[1.02] active:scale-100 disabled:opacity-50"
              >
                {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>{saving ? 'Persisting to Cloud Database...' : 'Save Workspace Settings'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </RoleGuard>
  );
}
