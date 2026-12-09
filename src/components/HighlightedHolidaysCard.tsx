'use client';

import React from 'react';
import Link from 'next/link';
import { Sparkles, Calendar, ArrowRight } from 'lucide-react';
import { Holiday } from '@/lib/types';

interface HighlightedHolidaysCardProps {
  holidays: Holiday[];
  tenantSlug: string;
  compact?: boolean;
}

const MONTH_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function getDaysUntil(dateStr: string, todayStr: string): number {
  const [y1, m1, d1] = todayStr.split('-').map(Number);
  const [y2, m2, d2] = dateStr.split('-').map(Number);
  if (!y1 || !y2) return 0;
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86400000);
}

export default function HighlightedHolidaysCard({
  holidays,
  tenantSlug,
  compact = false
}: HighlightedHolidaysCardProps) {
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const currentMonthKey = todayStr.slice(0, 7);

  const sorted = [...holidays].sort((a, b) => a.date.localeCompare(b.date));
  const upcoming = sorted.filter((h) => h.date >= todayStr);
  const displayList = (upcoming.length > 0 ? upcoming : sorted.slice(-5)).slice(0, compact ? 4 : 6);

  return (
    <div className="rounded-2xl bg-gradient-to-br from-purple-50/90 via-white to-fuchsia-50/60 border border-purple-200/90 shadow-xs overflow-hidden">
      {/* Header */}
      <div className="px-5 py-3.5 bg-gradient-to-r from-purple-600 via-fuchsia-600 to-indigo-600 text-white flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-white/20 border border-white/25">
            <Sparkles className="w-4 h-4 text-yellow-200" />
          </div>
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">
              Highlighted Holidays
            </h3>
            <p className="text-[10px] text-purple-100 font-medium">
              {upcoming.length > 0
                ? `${upcoming.length} upcoming paid holiday${upcoming.length > 1 ? 's' : ''}`
                : `${holidays.length} declared holiday${holidays.length === 1 ? '' : 's'}`}
            </p>
          </div>
        </div>

        <Link
          href={`/app/${tenantSlug}/leaves?tab=holidays`}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-white text-[10px] font-bold transition-colors"
        >
          <span>Full List</span>
          <ArrowRight className="w-3 h-3" />
        </Link>
      </div>

      {/* Holiday Items */}
      <div className="p-4 space-y-2.5">
        {displayList.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">
            <Calendar className="w-6 h-6 text-purple-300 mx-auto mb-1.5" />
            <span>No holidays declared yet.</span>
          </div>
        ) : (
          displayList.map((h, idx) => {
            const [, mStr, dStr] = (h.date || '').split('-');
            const mIdx = Math.max(0, (Number(mStr) || 1) - 1);
            const daysDiff = getDaysUntil(h.date, todayStr);
            const isThisMonth = h.date?.startsWith(currentMonthKey);
            const isNextUp = idx === 0 && daysDiff >= 0;

            return (
              <div
                key={h.id}
                className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition-all ${
                  isNextUp
                    ? 'bg-gradient-to-r from-purple-100/90 via-fuchsia-50 to-white border-purple-300 shadow-2xs ring-1 ring-purple-200'
                    : isThisMonth
                    ? 'bg-purple-50/70 border-purple-200/80'
                    : 'bg-white border-slate-200/80 hover:border-purple-200'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-xl flex flex-col items-center justify-center shrink-0 font-mono shadow-2xs ${
                      isNextUp
                        ? 'bg-purple-600 text-white'
                        : 'bg-purple-100 text-purple-800 border border-purple-200'
                    }`}
                  >
                    <span className="text-[9px] font-bold leading-none opacity-85">
                      {MONTH_SHORT[mIdx] || 'MON'}
                    </span>
                    <span className="text-sm font-black leading-tight">{dStr || '--'}</span>
                  </div>

                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-slate-900 truncate flex items-center gap-1.5">
                      <span className="truncate">{h.name}</span>
                      {isNextUp && (
                        <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-full bg-purple-600 text-white shrink-0">
                          Next
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 font-medium mt-0.5">
                      {h.dayOfWeek || h.date} &bull;{' '}
                      <span className={h.isOptional ? 'text-amber-700 font-semibold' : 'text-purple-700 font-semibold'}>
                        {h.isOptional ? 'Optional Holiday' : 'Paid Public Holiday'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  {daysDiff === 0 ? (
                    <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold">
                      Today!
                    </span>
                  ) : daysDiff === 1 ? (
                    <span className="inline-block px-2 py-0.5 rounded-full bg-fuchsia-600 text-white text-[10px] font-extrabold">
                      Tomorrow
                    </span>
                  ) : daysDiff > 1 ? (
                    <span className="inline-block px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200 text-[10px] font-bold font-mono">
                      In {daysDiff}d
                    </span>
                  ) : (
                    <span className="inline-block px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[10px] font-semibold">
                      Passed
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
