import { useState, useEffect } from 'react';
import {
  AlertCircle,
  Video,
  Clock,
  ClipboardCheck,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  Search,
  Calendar as CalendarIcon,
  MessageSquare,
  Plus
} from 'lucide-react';
import type { Appointment, FollowupAlert, Patient, QueueToken } from '../types';
import { PatientAvatar } from './PatientAvatar';

interface Props {
  patients: Patient[];
  tokens: QueueToken[];
  appointments: Appointment[];
  followups: FollowupAlert[];
  searchQuery: string;
  onOpenConsult: (patientId: number) => void;
  onOpenAppointments: () => void;
  onOpenAddPatient: () => void;
  onStartVideoCall: (patient: Patient) => void;
}

type StatFilter = 'priority' | 'appointments' | 'awaiting' | 'in_progress' | 'completed';

export function DoctorDashboard({
  patients,
  tokens,
  appointments,
  followups,
  searchQuery,
  onOpenConsult,
  onOpenAppointments,
  onOpenAddPatient,
  onStartVideoCall
}: Props) {
  const [activeStat, setActiveStat] = useState<StatFilter>('in_progress');
  const [tableSearch, setTableSearch] = useState('');
  const [page, setPage] = useState(1);
  const [animProgress, setAnimProgress] = useState(0);
  const pageSize = 6;

  // Light JS animation for KPI numbers & donut ring on mount
  useEffect(() => {
    let rafId = 0;
    const start = performance.now();
    const duration = 550;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setAnimProgress(eased);
      if (t < 1) rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const today = new Date().toISOString().slice(0, 10);

  // Compute live KPI counts from SQLite data
  const priorityPatients = patients.filter(
    (p) => p.is_emergency_online || p.active_token_status === 'waiting' || p.active_token_status === 'in_consultation'
  );
  const awaitingTokens = tokens.filter((t) => t.status === 'waiting');
  const inProgressTokens = tokens.filter((t) => t.status === 'in_consultation');
  const completedTokens = tokens.filter((t) => t.status === 'completed');

  const emergencyTokenPatientIds = new Set(
    tokens
      .filter((t) => t.priority === 'emergency' && (t.status === 'waiting' || t.status === 'in_consultation'))
      .map((t) => t.patient_id)
  );
  const inProgressIds = new Set(inProgressTokens.map((t) => t.patient_id));
  const completedIds = new Set(completedTokens.map((t) => t.patient_id));
  const waitingIds = new Set(awaitingTokens.map((t) => t.patient_id));
  const currentPatients = patients.filter((p) => {
    const isCompletedWithoutNewVisit = completedIds.has(p.id) && !inProgressIds.has(p.id) && !waitingIds.has(p.id);
    if (isCompletedWithoutNewVisit) return false;
    return inProgressIds.has(p.id) || p.is_emergency_online || emergencyTokenPatientIds.has(p.id);
  });

  // Filter table rows based on selected KPI card + search
  const combinedQuery = (tableSearch || searchQuery).trim().toLowerCase();

  let displayPatients: Patient[] = patients;
  if (activeStat === 'priority') {
    displayPatients = priorityPatients.length > 0 ? priorityPatients : patients;
  } else if (activeStat === 'awaiting') {
    const ids = new Set(awaitingTokens.map((t) => t.patient_id));
    displayPatients = patients.filter((p) => ids.has(p.id));
  } else if (activeStat === 'in_progress') {
    displayPatients = currentPatients;
  } else if (activeStat === 'completed') {
    const ids = new Set(completedTokens.map((t) => t.patient_id));
    displayPatients = patients.filter((p) => ids.has(p.id));
  } else if (activeStat === 'appointments') {
    const ids = new Set(
      appointments
        .filter((a) => a.consultation_type === 'online_emergency' && a.status !== 'cancelled')
        .map((a) => a.patient_id)
    );
    displayPatients = patients.filter((p) => ids.has(p.id));
  }

  // Always sort Online Emergency and In-Clinic Emergency patients to the top
  displayPatients = [...displayPatients].sort((a, b) => {
    const aEmg = a.is_emergency_online || emergencyTokenPatientIds.has(a.id) ? 1 : 0;
    const bEmg = b.is_emergency_online || emergencyTokenPatientIds.has(b.id) ? 1 : 0;
    if (aEmg !== bEmg) return bEmg - aEmg;
    return 0;
  });

  if (combinedQuery) {
    displayPatients = displayPatients.filter(
      (p) =>
        p.full_name.toLowerCase().includes(combinedQuery) ||
        p.patient_code.toLowerCase().includes(combinedQuery) ||
        (p.chief_complaint || '').toLowerCase().includes(combinedQuery)
    );
  }

  const totalPages = Math.max(1, Math.ceil(displayPatients.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedPatients = displayPatients.slice((safePage - 1) * pageSize, safePage * pageSize);

  // Donut chart percentages
  const totalActivity = Math.max(1, completedTokens.length + awaitingTokens.length + appointments.length);
  const completedPct = Math.round((completedTokens.length / totalActivity) * 100);
  const awaitingPct = Math.round((awaitingTokens.length / totalActivity) * 100);
  const apptPct = Math.max(0, 100 - completedPct - awaitingPct);
  const centerPct = totalActivity > 0 ? Math.max(completedPct, Math.round(((completedTokens.length + inProgressTokens.length) / Math.max(1, tokens.length + appointments.length)) * 100)) : 0;

  // Follow-ups
  const dueFollowups = followups.filter((f) => !f.followup_dismissed);

  const statCards: {
    id: StatFilter;
    count: number;
    label: string;
    icon: typeof AlertCircle;
    accent: string;
  }[] = [
    { id: 'in_progress', count: currentPatients.length, label: 'Current Patient', icon: ClipboardCheck, accent: 'text-indigo-700 bg-gradient-to-br from-indigo-50 to-indigo-100' },
    { id: 'appointments', count: appointments.filter((a) => a.consultation_type === 'online_emergency' && a.status !== 'cancelled').length, label: 'Online Appointments', icon: Video, accent: 'text-indigo-700 bg-gradient-to-br from-indigo-50 to-indigo-100' },
    { id: 'awaiting', count: awaitingTokens.length, label: 'Awaiting Visits', icon: Clock, accent: 'text-amber-700 bg-gradient-to-br from-amber-50 to-amber-100' },
    { id: 'completed', count: completedTokens.length, label: 'Completed Visits', icon: CheckCircle2, accent: 'text-emerald-700 bg-gradient-to-br from-emerald-50 to-emerald-100' }
  ];

  const cardTitles: Record<StatFilter, string> = {
    priority: 'Priority Visits',
    appointments: 'Online Appointments',
    awaiting: 'Awaiting Visits',
    in_progress: 'Current Patient',
    completed: 'Completed Visits'
  };

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      {/* LEFT 8 COLUMNS: KPI Cards + Visits Table + Appointments Calendar */}
      <div className="xl:col-span-8 space-y-5">
        {/* 4 KPI Cards */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {statCards.map((card) => {
            const Icon = card.icon;
            const isActive = activeStat === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => {
                  setActiveStat((prev) => (prev === card.id ? 'priority' : card.id));
                  setPage(1);
                }}
                className={`flex items-center gap-3 rounded-[10px] p-3.5 text-left transition-all duration-200 shadow-xs border-[1.5px] hover:-translate-y-0.5 ${
                  isActive
                    ? 'bg-gradient-to-r from-[#2b1d84] to-[#4c35b5] border-[#2b1d84] text-white shadow-md shadow-indigo-500/20'
                    : 'bg-white border-[#dce3f0] text-slate-800 hover:border-indigo-300 hover:shadow-sm'
                }`}
              >
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                    isActive ? 'bg-white/20 text-white' : card.accent
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-lg font-extrabold leading-tight">
                    {String(Math.round(card.count * animProgress)).padStart(2, '0')}
                  </div>
                  <div className={`truncate text-[11px] font-medium ${isActive ? 'text-rose-100' : 'text-slate-500'}`}>
                    {card.label}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Priority / Visits Table Card */}
        <div className="md-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="relative flex h-9 w-9 items-center justify-center rounded-full bg-rose-50 text-rose-600">
                <AlertCircle className="h-5 w-5" />
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#e12d4b] px-1 text-[10px] font-bold text-white">
                  {displayPatients.length}
                </span>
              </div>
              <h2 className="text-sm font-bold text-slate-900">{cardTitles[activeStat]}</h2>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={tableSearch}
                  onChange={(e) => {
                    setTableSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="search visits"
                  className="w-44 sm:w-56 rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 py-1.5 text-xs focus:border-[#2b1d84] focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={onOpenAddPatient}
                className="btn-primary inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold"
              >
                <Plus className="h-3.5 w-3.5" /> Add Patient
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-separate border-spacing-y-2">
              <thead>
                <tr className="text-[11px] font-semibold text-slate-400">
                  <th className="px-4 pb-1">Patient ↕</th>
                  <th className="px-3 pb-1">Age ↕</th>
                  <th className="px-3 pb-1">Chief complaint ↕</th>
                  <th className="px-4 pb-1 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="text-xs">
                {pagedPatients.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      No matching patient visits.
                    </td>
                  </tr>
                ) : (
                  pagedPatients.map((p) => (
                    <tr
                      key={p.id}
                      onClick={() => onOpenConsult(p.id)}
                      className="group cursor-pointer bg-white transition hover:bg-indigo-50/30"
                    >
                      <td className="rounded-l-[10px] border-y border-l border-[#dce3f0] px-4 py-2.5 group-hover:border-indigo-300">
                        <div className="flex items-center gap-3">
                          <PatientAvatar name={p.full_name} photoUrl={p.photo_url} gender={p.gender} age={p.age} size="sm" />
                          <span className="font-semibold text-slate-900 whitespace-nowrap">
                            {p.full_name} ({p.gender?.[0] || 'U'})
                          </span>
                        </div>
                      </td>
                      <td className="border-y border-[#dce3f0] px-3 py-2.5 text-slate-600 whitespace-nowrap group-hover:border-indigo-300">
                        {p.age_group || (p.age ? `${p.age}y` : '-')}
                      </td>
                      <td className="border-y border-[#dce3f0] px-3 py-2.5 max-w-[260px] truncate text-slate-700 group-hover:border-indigo-300">
                        {p.chief_complaint || 'General consultation'}
                      </td>
                      <td className="rounded-r-[10px] border-y border-r border-[#dce3f0] px-4 py-2.5 text-right group-hover:border-indigo-300">
                        <div className="inline-flex items-center gap-2">
                          {(p.is_emergency_online || emergencyTokenPatientIds.has(p.id)) && (
                            <span className="rounded-md bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                              EMERGENCY
                            </span>
                          )}
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                              p.is_emergency_online
                                ? 'bg-rose-50 text-rose-600'
                                : p.active_token_number
                                ? 'bg-indigo-50 text-[#2b1d84]'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {p.active_token_number
                              ? `Token #${String(p.active_token_number).padStart(2, '0')}`
                              : p.fee_status.toUpperCase()}
                          </span>
                          <ChevronRight className="h-4 w-4 text-slate-400" />
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="mt-4 flex items-center justify-end gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-500 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setPage(n)}
                className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-semibold ${
                  safePage === n
                    ? 'border border-[#2b1d84] bg-indigo-50 text-[#2b1d84]'
                    : 'border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {n}
              </button>
            ))}
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-500 disabled:opacity-40"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Balanced 2-Column Row Below Priority Visits: Today's Follow-ups + Recent Patient Updates */}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {/* Today's Follow-ups Card */}
          <div className="md-card p-5">
            <div className="flex items-center gap-2.5 mb-4">
              <div className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-[#2b1d84]">
                <CalendarIcon className="h-4 w-4" />
                {dueFollowups.length > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#e12d4b] px-1 text-[10px] font-bold text-white">
                    {String(dueFollowups.length).padStart(2, '0')}
                  </span>
                )}
              </div>
              <h2 className="text-sm font-bold text-slate-900">Todays Follow-ups</h2>
            </div>

            <div className="space-y-2.5">
              {dueFollowups.length === 0 ? (
                <p className="text-xs text-slate-400 py-3 text-center">No follow-ups scheduled.</p>
              ) : (
                dueFollowups.slice(0, 4).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onOpenConsult(f.id)}
                    className="flex w-full items-center justify-between gap-2 rounded-xl p-2 text-left hover:bg-slate-50 transition"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PatientAvatar name={f.full_name} photoUrl={f.photo_url} size="sm" />
                      <div className="truncate">
                        <div className="truncate text-xs font-semibold text-slate-800">{f.full_name}</div>
                        <div className="truncate text-[10px] text-slate-400">{f.followup_note || 'Follow-up check'}</div>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-md px-2 py-1 text-[10px] font-semibold ${
                        f.followup_date <= today
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {f.followup_date}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Recent Patient Updates Card */}
          <div className="md-card p-5">
            <div className="flex items-center gap-2.5 mb-4">
              <div className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-[#2b1d84]">
                <MessageSquare className="h-4 w-4" />
                <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#e12d4b] px-1 text-[10px] font-bold text-white">
                  {patients.length}
                </span>
              </div>
              <h2 className="text-sm font-bold text-slate-900">Recent Patient Updates</h2>
            </div>

            <div className="space-y-2.5">
              {patients.slice(0, 4).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onOpenConsult(p.id)}
                  className="flex w-full items-center justify-between gap-3 text-left hover:bg-slate-50 rounded-xl p-1.5 transition"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PatientAvatar name={p.full_name} photoUrl={p.photo_url} gender={p.gender} age={p.age} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`h-2 w-2 rounded-full ${
                            p.is_emergency_online ? 'bg-rose-500' : 'bg-emerald-500'
                          }`}
                        />
                        <span className="truncate text-xs font-semibold text-slate-800">{p.full_name}</span>
                      </div>
                      <p className="truncate text-[11px] text-slate-400">
                        {p.chief_complaint || 'Consultation record'}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 text-[10px] text-slate-400">
                    {p.fee_status === 'paid' ? 'Paid' : 'Pending'}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT 4 COLUMNS: Visits Donut + Online Appointments */}
      <div className="xl:col-span-4 space-y-5">
        {/* Visits Donut Chart Card */}
        <div className="md-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-[#2b1d84]">
                <ClipboardCheck className="h-4 w-4" />
              </div>
              <h2 className="text-sm font-bold text-slate-900">Visits</h2>
            </div>
            <span className="rounded-xl border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-500">
              This Week
            </span>
          </div>

          <div className="flex flex-col items-center py-2">
            <div className="relative h-40 w-40">
              <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
                <circle cx="60" cy="60" r="46" fill="none" stroke="#f1f5f9" strokeWidth="14" />
                <circle
                  cx="60"
                  cy="60"
                  r="46"
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="14"
                  strokeDasharray={`${((completedPct * animProgress) / 100) * 289} 289`}
                />
                <circle
                  cx="60"
                  cy="60"
                  r="46"
                  fill="none"
                  stroke="#f97316"
                  strokeWidth="14"
                  strokeDasharray={`${((awaitingPct * animProgress) / 100) * 289} 289`}
                  strokeDashoffset={-(((completedPct * animProgress) / 100) * 289)}
                />
                <circle
                  cx="60"
                  cy="60"
                  r="46"
                  fill="none"
                  stroke="#2b1d84"
                  strokeWidth="14"
                  strokeDasharray={`${((apptPct * animProgress) / 100) * 289} 289`}
                  strokeDashoffset={-((((completedPct + awaitingPct) * animProgress) / 100) * 289)}
                />
              </svg>
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="text-xl font-extrabold text-slate-900">{Math.round(centerPct * animProgress)}%</span>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-4 text-[11px] font-medium text-slate-600">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Completed
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-orange-500" /> Awaiting
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#2b1d84]" /> Appointments
              </span>
            </div>
          </div>
        </div>

        {/* Online Appointments (From Home) Card */}
        <div className="md-card p-5">
          <div className="flex items-center justify-between mb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                <Video className="h-4 w-4" />
                {appointments.filter((a) => a.consultation_type === 'online_emergency' && a.status !== 'cancelled').length > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] font-bold text-white">
                    {appointments.filter((a) => a.consultation_type === 'online_emergency' && a.status !== 'cancelled').length}
                  </span>
                )}
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Online Appointments (From Home)</h2>
                <p className="text-[10px] text-slate-400">Direct patient video bookings</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenAppointments}
              className="text-[11px] font-semibold text-[#2b1d84] hover:underline"
            >
              View All
            </button>
          </div>

          <div className="space-y-2.5">
            {appointments.filter((a) => a.consultation_type === 'online_emergency' && a.status !== 'cancelled').length === 0 ? (
              <p className="text-xs text-slate-400 py-3 text-center">No online home appointments yet.</p>
            ) : (
              appointments
                .filter((a) => a.consultation_type === 'online_emergency' && a.status !== 'cancelled')
                .map((a) => {
                  const matchedPatient = patients.find((p) => p.id === a.patient_id);
                  return (
                    <div
                      key={a.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-emerald-100 bg-emerald-50/40 p-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenConsult(a.patient_id)}
                        className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                      >
                        <PatientAvatar
                          name={a.patient_name}
                          photoUrl={matchedPatient?.photo_url}
                          gender={matchedPatient?.gender}
                          age={matchedPatient?.age}
                          size="sm"
                        />
                        <div className="truncate">
                          <div className="truncate text-xs font-semibold text-slate-900">{a.patient_name}</div>
                          <div className="truncate text-[10px] text-slate-500">
                            {a.appointment_date} • {a.time_slot}
                          </div>
                        </div>
                      </button>
                      {matchedPatient && (
                        <button
                          type="button"
                          onClick={() => onStartVideoCall(matchedPatient)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-emerald-700 transition"
                        >
                          <Video className="h-3 w-3" /> Call
                        </button>
                      )}
                    </div>
                  );
                })
            )}
          </div>
        </div>

      </div>
    </div>
  );
}
