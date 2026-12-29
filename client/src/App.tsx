import { useState, useEffect, useCallback } from 'react';
import {
  Stethoscope,
  Users,
  Ticket,
  Calendar,
  Bell,
  Settings,
  Plus,
  Search,
  Edit3,
  Trash2,
  ArrowRightLeft,
  Send,
  Video,
  Sparkles,
  FileText,
  CheckCircle2,
  AlertCircle,
  Clock,
  Home,
  Info,
  Power,
  ChevronRight,
  ChevronLeft,
  Filter,
  UserCog
} from 'lucide-react';
import { api, getAuthToken, setApiUserId, setAuthToken } from './api';
import type {
  Appointment,
  ClinicSettings,
  FollowupAlert,
  Patient,
  PatientDocument,
  QueueToken,
  User
} from './types';
import { PatientFormModal } from './components/PatientFormModal';
import { DocumentViewerModal } from './components/DocumentViewerModal';
import { DoctorSplitConsult } from './components/DoctorSplitConsult';
import { TokenQueueView } from './components/TokenQueueView';
import { AppointmentsView } from './components/AppointmentsView';
import { TransferPdfModal } from './components/TransferPdfModal';
import { ShiftDoctorModal } from './components/ShiftDoctorModal';
import { SettingsModal } from './components/SettingsModal';
import { LoginPage } from './components/LoginPage';
import { DoctorDashboard } from './components/DoctorDashboard';
import { PatientAvatar } from './components/PatientAvatar';
import { DoctorProfileView } from './components/DoctorProfileView';
import { VideoCallModal } from './components/VideoCallModal';

type Tab = 'home' | 'patients' | 'tokens' | 'appointments' | 'consult' | 'profile';

export default function App() {
  const [users, setUsers] = useState<User[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [settings, setSettings] = useState<ClinicSettings>({
    hw_can_delete_patient: 'false',
    default_consultation_fee: '500',
    emergency_online_fee: '400',
    currency_symbol: '₹',
    clinic_name: 'DocU Meet Clinic'
  });

  const [tab, setTab] = useState<Tab>('home');
  const [patients, setPatients] = useState<Patient[]>([]);
  const [tokens, setTokens] = useState<QueueToken[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [followups, setFollowups] = useState<FollowupAlert[]>([]);
  const [search, setSearch] = useState('');
  const [doctorFilter, setDoctorFilter] = useState('');

  // Active modals & selected records
  const [consultPatientId, setConsultPatientId] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [viewingDoc, setViewingDoc] = useState<PatientDocument | null>(null);
  const [transferPatient, setTransferPatient] = useState<Patient | null>(null);
  const [shiftPatient, setShiftPatient] = useState<Patient | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [videoCallPatient, setVideoCallPatient] = useState<Patient | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: 'ok' | 'err' } | null>(null);
  const [patientPage, setPatientPage] = useState(1);
  const patientPageSize = 8;

  const showToast = (msg: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3200);
  };

  const loadAll = useCallback(async () => {
    if (!currentUser) return;
    const [u, s, p, t, a, f] = await Promise.all([
      api.getUsers(),
      api.getSettings(),
      api.getPatients(search, doctorFilter),
      api.getTokens(),
      api.getAppointments(),
      api.getFollowups()
    ]);
    setUsers(u);
    setSettings(s);
    setPatients(p);
    setTokens(t);
    setAppointments(a);
    setFollowups(f);
  }, [search, doctorFilter, currentUser]);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setAuthChecked(true);
      return;
    }
    api
      .me()
      .then(({ user }) => {
        setCurrentUser(user);
        setApiUserId(user.id);
      })
      .catch(() => {
        setAuthToken('');
      })
      .finally(() => setAuthChecked(true));
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleLogout = () => {
    setAuthToken('');
    setCurrentUser(null);
    setConsultPatientId(null);
    setTab('home');
  };

  if (!authChecked) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Loading DocU Meet...</div>;
  }

  if (!currentUser) {
    return (
      <LoginPage
        onAuthenticated={(user) => {
          setCurrentUser(user);
          setApiUserId(user.id);
        }}
      />
    );
  }

  const doctors = users.filter((u) => u.role === 'doctor');
  const currency = settings.currency_symbol || '₹';
  const today = new Date().toISOString().slice(0, 10);

  const activeAlerts = followups.filter((f) => !f.followup_dismissed && f.followup_date <= today);
  const upcomingFollowups = followups.filter((f) => !f.followup_dismissed && f.followup_date > today);

  const canDeletePatient =
    currentUser?.role === 'doctor' || settings.hw_can_delete_patient === 'true';

  const handleDeletePatient = async (patient: Patient) => {
    if (!confirm(`Delete patient ${patient.full_name} (${patient.patient_code})? This cannot be undone.`)) return;
    try {
      await api.deletePatient(patient.id);
      showToast(`Deleted ${patient.full_name}`);
      loadAll();
    } catch (err: any) {
      showToast(err.message || 'Delete failed', 'err');
    }
  };

  const handleDismissFollowup = async (patientId: number) => {
    await api.dismissFollowup(patientId);
    loadAll();
  };

  const openConsult = (patientId: number) => {
    setConsultPatientId(patientId);
    setTab('consult');
  };

  return (
    <div className="min-h-screen flex bg-gradient-to-br from-[#f4f7fe] via-[#eef3fc] to-[#f8faff]">
      {/* LEFT VERTICAL INDIGO SIDEBAR */}
      <aside className="sticky top-0 z-30 flex h-screen w-16 sm:w-20 shrink-0 flex-col items-center justify-between bg-gradient-to-b from-[#21146b] via-[#2b1d84] to-[#412ea8] py-5 text-white shadow-lg">
        <div className="flex flex-col items-center gap-6 w-full">
          {/* Brand Logo */}
          <button
            type="button"
            onClick={() => setTab('home')}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/25 bg-white/10 text-sm font-extrabold tracking-wider hover:bg-white/20"
            title="DocU Meet Home"
          >
            DM
          </button>

          {/* Nav Icons */}
          <nav className="flex flex-col items-center gap-2.5 w-full px-2.5">
            {[
              { id: 'home', label: 'Dashboard', icon: Home },
              { id: 'patients', label: 'Patients', icon: Users },
              { id: 'tokens', label: 'Token Queue', icon: Ticket },
              { id: 'appointments', label: 'Appointments', icon: Calendar }
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id as Tab)}
                  title={item.label}
                  className={`flex h-11 w-full items-center justify-center rounded-xl transition ${
                    active
                      ? 'bg-[#4535b5] text-white shadow-sm'
                      : 'text-indigo-200 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                if (!consultPatientId) {
                  const activeTok =
                    tokens.find((t) => t.status === 'in_consultation') ||
                    tokens.find((t) => t.status === 'waiting');
                  const fallbackId = activeTok?.patient_id || patients[0]?.id;
                  if (fallbackId) {
                    setConsultPatientId(fallbackId);
                  } else {
                    showToast('No patients available yet. Add a patient first.', 'err');
                    return;
                  }
                }
                setTab('consult');
              }}
              title="Current Patient"
              className={`flex h-11 w-full items-center justify-center rounded-xl transition ${
                tab === 'consult'
                  ? 'bg-[#4535b5] text-white shadow-sm'
                  : 'text-indigo-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Stethoscope className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setTab('profile')}
              title="Doctor Profile Details"
              className={`flex h-11 w-full items-center justify-center rounded-xl transition ${
                tab === 'profile'
                  ? 'bg-[#4535b5] text-white shadow-sm'
                  : 'text-indigo-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <UserCog className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title="Clinic Settings & Permissions"
              className="flex h-11 w-full items-center justify-center rounded-xl text-indigo-200 hover:bg-white/10 hover:text-white transition"
            >
              <Info className="h-5 w-5" />
            </button>
          </nav>
        </div>

        {/* Bottom Logout */}
        <button
          type="button"
          onClick={handleLogout}
          title="Sign Out"
          className="flex h-11 w-11 items-center justify-center rounded-xl text-indigo-200 hover:bg-rose-500/20 hover:text-white transition"
        >
          <Power className="h-5 w-5" />
        </button>
      </aside>

      {/* RIGHT CONTENT SHELL */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Search & Greeting Header */}
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 bg-[#f4f7fe]/95 px-5 py-4 backdrop-blur-xs sm:px-7">
          <div className="relative w-full max-w-sm">
            <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by patient name or ID"
              className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 py-2 text-sm text-slate-800 shadow-2xs focus:border-[#2b1d84] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => setSettingsOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-white border border-slate-200 text-[#2b1d84] shadow-2xs hover:bg-slate-50"
              title="Clinic Settings & Permissions"
            >
              <Settings className="h-4 w-4" />
            </button>

            {/* Follow-up Alert Notification Bell */}
            <div className="relative">
              <button
                onClick={() => setAlertsOpen((v) => !v)}
                className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-white border border-slate-200 text-[#2b1d84] shadow-2xs hover:bg-slate-50"
                title="Follow-up Alert Notifications"
              >
                <Bell className="h-4 w-4" />
                {activeAlerts.length > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#e12d4b] px-1 text-[10px] font-bold text-white">
                    {activeAlerts.length}
                  </span>
                )}
              </button>

              {alertsOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white shadow-xl z-40 overflow-hidden">
                  <div className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">Follow-up Alerts</span>
                    <span className="text-[11px] text-red-600 font-semibold">{activeAlerts.length} due</span>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {activeAlerts.length === 0 && upcomingFollowups.length === 0 ? (
                      <div className="p-4 text-center text-xs text-slate-400">No follow-up alerts.</div>
                    ) : (
                      <>
                        {activeAlerts.map((a) => (
                          <div key={a.id} className="p-3 bg-red-50/40 space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-slate-900">{a.full_name} ({a.patient_code})</span>
                              <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                                {a.followup_date < today ? 'OVERDUE' : 'DUE TODAY'}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600">{a.followup_note || 'Scheduled follow-up'}</p>
                            <div className="flex items-center justify-between pt-1">
                              <button
                                onClick={() => {
                                  setAlertsOpen(false);
                                  openConsult(a.id);
                                }}
                                className="text-[11px] font-semibold text-[#2b1d84] hover:underline"
                              >
                                Open Patient →
                              </button>
                              <button
                                onClick={() => handleDismissFollowup(a.id)}
                                className="text-[11px] text-slate-400 hover:text-slate-700"
                              >
                                Dismiss
                              </button>
                            </div>
                          </div>
                        ))}
                        {upcomingFollowups.map((a) => (
                          <div key={a.id} className="p-3 space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-slate-800">{a.full_name}</span>
                              <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
                                <Clock className="h-3 w-3" /> {a.followup_date}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500">{a.followup_note || 'Upcoming follow-up'}</p>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Greeting & Doctor Photo Avatar (Click to open Profile Details) */}
            <button
              type="button"
              onClick={() => setTab('profile')}
              className="flex items-center gap-2.5 pl-1 text-left rounded-lg px-2 py-1 hover:bg-white/80 transition"
              title="Open Profile Details"
            >
              <PatientAvatar
                name={currentUser.name}
                photoUrl={currentUser.photo_url}
                gender={currentUser.gender || (currentUser.role === 'health_worker' ? 'Female' : 'Male')}
                age={40}
                size="md"
              />
              <div className="hidden sm:block">
                <div className="text-xs font-bold text-slate-900">Hello {currentUser.name} 👋</div>
                <div className="text-[10px] font-semibold text-slate-500">
                  {currentUser.role === 'doctor' ? (currentUser.is_owner ? 'Doctor • Owner' : 'Doctor') : 'Health Worker'}
                </div>
              </div>
            </button>
          </div>
        </header>

      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl px-4 py-3 text-xs font-semibold shadow-lg ${
            toast.type === 'err' ? 'bg-red-600 text-white' : 'bg-slate-900 text-white'
          }`}
        >
          {toast.type === 'err' ? <AlertCircle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4 text-teal-400" />}
          {toast.msg}
        </div>
      )}

      {/* Main Content */}
      <main key={tab} className="animate-fade-up w-full flex-1 px-5 pb-8 sm:px-7">
        {tab === 'home' && (
          <DoctorDashboard
            patients={patients}
            tokens={tokens}
            appointments={appointments}
            followups={followups}
            searchQuery={search}
            onOpenConsult={openConsult}
            onOpenAppointments={() => setTab('appointments')}
            onOpenAddPatient={() => {
              setEditingPatient(null);
              setFormOpen(true);
            }}
            onStartVideoCall={(p) => setVideoCallPatient(p)}
          />
        )}

        {tab === 'patients' && (
          <div className="md-card p-6 space-y-5">
            {/* Table Card Header */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="relative flex h-10 w-10 items-center justify-center rounded-full bg-rose-50 text-[#e12d4b]">
                  <Users className="h-5 w-5" />
                  <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#e12d4b] px-1 text-[10px] font-bold text-white">
                    {patients.length}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <h2 className="text-base font-bold text-slate-900">Patients List</h2>
                  <Info className="h-4 w-4 text-slate-400" />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-500">
                  <Filter className="h-3.5 w-3.5" />
                  <select
                    value={doctorFilter}
                    onChange={(e) => {
                      setDoctorFilter(e.target.value);
                      setPatientPage(1);
                    }}
                    className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none"
                  >
                    <option value="">All Doctors</option>
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                </div>

                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPatientPage(1);
                    }}
                    placeholder="search visits"
                    className="w-48 sm:w-60 rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-800 focus:border-[#2b1d84] focus:outline-none"
                  />
                </div>

                <button
                  onClick={() => {
                    setEditingPatient(null);
                    setFormOpen(true);
                  }}
                  className="md-btn-filled inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Patient
                </button>
              </div>
            </div>

            {/* Clean Rounded-Row Table */}
            {patients.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 p-12 text-center">
                <p className="text-sm font-medium text-slate-600">No patients found.</p>
                <p className="text-xs text-slate-400 mt-1">Click "Add Patient" to create a new record.</p>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-separate border-spacing-y-2.5">
                    <thead>
                      <tr className="text-[11px] font-semibold text-slate-400">
                        <th className="px-4 pb-1">Patient ↕</th>
                        <th className="px-3 pb-1">Age ↕</th>
                        <th className="px-3 pb-1">Chief complaint ↕</th>
                        <th className="px-3 pb-1">Visit / Fees</th>
                        <th className="px-4 pb-1 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {patients
                        .slice((patientPage - 1) * patientPageSize, patientPage * patientPageSize)
                        .map((p) => {
                          const totalFee = (p.consultation_fee || 0) + (p.emergency_fee || 0);
                          const initials = p.full_name
                            .split(' ')
                            .map((n) => n[0])
                            .slice(0, 2)
                            .join('')
                            .toUpperCase();
                          return (
                            <tr
                              key={p.id}
                              onClick={() => openConsult(p.id)}
                              className="group cursor-pointer bg-white transition hover:bg-indigo-50/30"
                            >
                              <td className="rounded-l-[10px] border-y border-l border-[#dce3f0] px-4 py-2.5 group-hover:border-indigo-300">
                                <div className="flex items-center gap-3">
                                  <PatientAvatar name={p.full_name} photoUrl={p.photo_url} gender={p.gender} age={p.age} size="md" />
                                  <div className="text-xs font-bold text-slate-900 whitespace-nowrap">
                                    {p.full_name} ({p.gender?.[0] || 'U'})
                                  </div>
                                </div>
                              </td>
                              <td className="border-y border-[#dce3f0] px-3 py-2.5 text-xs text-slate-700 group-hover:border-indigo-300">
                                {p.age ? `${p.age}y` : '-'}
                              </td>
                              <td className="border-y border-[#dce3f0] px-3 py-2.5 text-xs text-slate-700 max-w-[280px] truncate group-hover:border-indigo-300">
                                {p.chief_complaint || 'General consultation'}
                              </td>
                              <td className="border-y border-slate-100 px-3 py-3 text-xs group-hover:border-indigo-200">
                                <div className="inline-flex items-center gap-1.5 text-rose-600 font-medium">
                                  <FileText className="h-3.5 w-3.5" />
                                  <span>{currency}{totalFee}</span>
                                  <span
                                    className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                                      p.fee_status === 'paid'
                                        ? 'bg-emerald-100 text-emerald-700'
                                        : p.fee_status === 'partial'
                                        ? 'bg-amber-100 text-amber-700'
                                        : 'bg-rose-100 text-rose-700'
                                    }`}
                                  >
                                    {p.fee_status}
                                  </span>
                                </div>
                              </td>
                              <td
                                className="rounded-r-2xl border-y border-r border-slate-100 px-4 py-3 text-right group-hover:border-indigo-200"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    onClick={() => {
                                      setEditingPatient(p);
                                      setFormOpen(true);
                                    }}
                                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                    title="Edit Patient"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    onClick={() => setShiftPatient(p)}
                                    className="rounded-lg p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-[#2b1d84]"
                                    title="Shift to Another Doctor"
                                  >
                                    <ArrowRightLeft className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    onClick={() => setTransferPatient(p)}
                                    className="rounded-lg p-1.5 text-slate-400 hover:bg-teal-50 hover:text-teal-700"
                                    title="Transfer Details in PDF"
                                  >
                                    <Send className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handleDeletePatient(p)}
                                    disabled={!canDeletePatient}
                                    className={`rounded-lg p-1.5 ${
                                      canDeletePatient
                                        ? 'text-slate-400 hover:bg-rose-50 hover:text-rose-600'
                                        : 'text-slate-200 cursor-not-allowed'
                                    }`}
                                    title={canDeletePatient ? 'Delete Patient' : 'Health Worker delete disabled by Doctor'}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    onClick={() => openConsult(p.id)}
                                    className="rounded-lg p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-[#2b1d84]"
                                    title="Open Split-Screen Consult"
                                  >
                                    <ChevronRight className="h-4 w-4" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Footer */}
                <div className="flex items-center justify-end gap-1.5 pt-1">
                  <button
                    type="button"
                    disabled={patientPage <= 1}
                    onClick={() => setPatientPage((p) => Math.max(1, p - 1))}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  {Array.from({ length: Math.max(1, Math.ceil(patients.length / patientPageSize)) }, (_, i) => i + 1).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setPatientPage(n)}
                      className={`flex h-8 w-8 items-center justify-center rounded-lg text-xs font-semibold ${
                        patientPage === n
                          ? 'border border-[#2b1d84] bg-indigo-50 text-[#2b1d84]'
                          : 'border border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={patientPage >= Math.max(1, Math.ceil(patients.length / patientPageSize))}
                    onClick={() => setPatientPage((p) => Math.min(Math.max(1, Math.ceil(patients.length / patientPageSize)), p + 1))}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 disabled:opacity-40"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {tab === 'tokens' && currentUser && (
          <TokenQueueView
            tokens={tokens}
            patients={patients}
            doctors={doctors}
            currentUser={currentUser}
            onRefresh={loadAll}
            onOpenConsult={openConsult}
          />
        )}

        {tab === 'appointments' && (
          <AppointmentsView
            appointments={appointments}
            patients={patients}
            doctors={doctors}
            settings={settings}
            onRefresh={loadAll}
          />
        )}

        {tab === 'consult' && consultPatientId && currentUser && (
          <DoctorSplitConsult
            patientId={consultPatientId}
            doctors={doctors}
            currentUser={currentUser}
            settings={settings}
            onViewDoc={(doc) => setViewingDoc(doc)}
            onOpenTransferPdf={(p) => setTransferPatient(p)}
            onOpenShiftDoctor={(p) => setShiftPatient(p)}
            onPatientUpdated={loadAll}
            onBack={() => {
              setConsultPatientId(null);
              setTab('home');
            }}
            onStartVideoCall={(p) => setVideoCallPatient(p)}
          />
        )}

        {tab === 'profile' && currentUser && (
          <DoctorProfileView
            user={currentUser}
            onUpdated={(updated) => {
              setCurrentUser(updated);
              showToast('Doctor profile updated');
              loadAll();
            }}
            onCancel={() => setTab('home')}
          />
        )}
      </main>
      </div>

      {/* Modals */}
      <PatientFormModal
        open={formOpen}
        patient={editingPatient}
        doctors={doctors}
        settings={settings}
        onClose={() => setFormOpen(false)}
        onSaved={(saved) => {
          setFormOpen(false);
          showToast(editingPatient ? 'Patient updated' : 'Patient added & AI summary generated');
          loadAll();
          openConsult(saved.id);
        }}
        onViewDoc={(doc) => setViewingDoc(doc)}
      />

      <DocumentViewerModal doc={viewingDoc} onClose={() => setViewingDoc(null)} />

      <TransferPdfModal
        patient={transferPatient}
        referringDoctor={currentUser?.name || ''}
        currencySymbol={currency}
        onClose={() => setTransferPatient(null)}
      />

      <ShiftDoctorModal
        patient={shiftPatient}
        doctors={doctors}
        onClose={() => setShiftPatient(null)}
        onShifted={() => {
          showToast('Patient shifted to selected doctor');
          loadAll();
        }}
      />

      {currentUser && (
        <SettingsModal
          open={settingsOpen}
          settings={settings}
          currentUser={currentUser}
          onClose={() => setSettingsOpen(false)}
          onSaved={(updated) => {
            setSettings(updated);
            showToast('Clinic settings saved');
          }}
        />
      )}

      <VideoCallModal
        patient={videoCallPatient}
        doctorName={currentUser.name}
        onClose={() => setVideoCallPatient(null)}
      />
    </div>
  );
}
