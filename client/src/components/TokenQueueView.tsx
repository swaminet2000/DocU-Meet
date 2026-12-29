import { useState } from 'react';
import { Ticket, Play, CheckCircle, XCircle, Video, Plus, Stethoscope } from 'lucide-react';
import { api } from '../api';
import type { Patient, QueueToken, User } from '../types';
import { M3Select } from './M3FormControls';

interface Props {
  tokens: QueueToken[];
  patients: Patient[];
  doctors: User[];
  currentUser: User;
  onRefresh: () => void;
  onOpenConsult: (patientId: number) => void;
}

export function TokenQueueView({ tokens, patients, doctors, currentUser, onRefresh, onOpenConsult }: Props) {
  const [selectedPatientId, setSelectedPatientId] = useState<number>(patients[0]?.id || 0);
  const [selectedDoctorId, setSelectedDoctorId] = useState<number>(doctors[0]?.id || 1);
  const [priority, setPriority] = useState<'normal' | 'emergency'>('normal');
  const [isOnline, setIsOnline] = useState(false);
  const [issuing, setIssuing] = useState(false);

  const waitingCount = tokens.filter((t) => t.status === 'waiting').length;
  const activeCount = tokens.filter((t) => t.status === 'in_consultation').length;
  const doneCount = tokens.filter((t) => t.status === 'completed').length;

  const handleIssueToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPatientId) return;
    setIssuing(true);
    try {
      await api.createToken({
        patient_id: selectedPatientId,
        doctor_id: selectedDoctorId,
        priority,
        is_online: isOnline
      });
      onRefresh();
    } finally {
      setIssuing(false);
    }
  };

  const handleStatusChange = async (token: QueueToken, status: QueueToken['status']) => {
    await api.updateToken(token.id, { status });
    onRefresh();
    if (status === 'in_consultation' && currentUser.role === 'doctor') {
      onOpenConsult(token.patient_id);
    }
  };

  return (
    <div className="space-y-5">
      {/* Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
          <div className="text-xs font-semibold text-amber-800">Waiting in Queue</div>
          <div className="mt-1 text-2xl font-bold text-amber-900">{waitingCount}</div>
        </div>
        <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4">
          <div className="text-xs font-semibold text-teal-800">In Consultation</div>
          <div className="mt-1 text-2xl font-bold text-teal-900">{activeCount}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-semibold text-slate-500">Completed Today</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{doneCount}</div>
        </div>
      </div>

      {/* Issue New Token */}
      <form onSubmit={handleIssueToken} className="md-card p-5">
        <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
          <Ticket className="h-4 w-4 text-[#2b1d84]" />
          Issue New Queue Token
        </h3>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-5 items-center pt-1">
          <M3Select
            label="Patient"
            className="sm:col-span-2"
            value={selectedPatientId}
            onChange={(e) => setSelectedPatientId(Number(e.target.value))}
          >
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.patient_code} — {p.full_name}
              </option>
            ))}
          </M3Select>
          <M3Select
            label="Doctor"
            value={selectedDoctorId}
            onChange={(e) => setSelectedDoctorId(Number(e.target.value))}
          >
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </M3Select>
          <M3Select
            label="Priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as 'normal' | 'emergency')}
          >
            <option value="normal">Normal</option>
            <option value="emergency">Emergency</option>
          </M3Select>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
              <input type="checkbox" checked={isOnline} onChange={(e) => setIsOnline(e.target.checked)} className="h-4 w-4 rounded accent-[#2b1d84]" />
              Online
            </label>
            <button type="submit" disabled={issuing} className="md-btn-filled flex-1 inline-flex items-center justify-center gap-1 px-4 py-3 text-xs">
              <Plus className="h-4 w-4" /> Issue
            </button>
          </div>
        </div>
      </form>

      {/* Token List */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs">
        <div className="border-b border-slate-200 px-5 py-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Today's Token Board</h3>
          <span className="text-xs text-slate-500">Emergency & Online tokens are prioritized automatically</span>
        </div>
        {tokens.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">No tokens issued today yet.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {tokens.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 hover:bg-slate-50/70">
                <div className="flex items-center gap-4">
                  <div
                    className={`flex h-12 w-12 items-center justify-center rounded-xl text-base font-extrabold ${
                      t.status === 'in_consultation'
                        ? 'bg-teal-600 text-white'
                        : t.priority === 'emergency'
                        ? 'bg-red-100 text-red-700 border border-red-200'
                        : 'bg-slate-100 text-slate-800'
                    }`}
                  >
                    #{String(t.token_number).padStart(2, '0')}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 text-sm">{t.patient_name}</span>
                      <span className="text-xs text-slate-400">{t.patient_code}</span>
                      {t.priority === 'emergency' && (
                        <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">EMERGENCY</span>
                      )}
                      {Boolean(t.is_online) && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          <Video className="h-3 w-3" /> ONLINE
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Doctor: <span className="font-medium text-slate-700">{t.doctor_name}</span> • {t.chief_complaint || t.notes || 'Consultation'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ${
                      t.status === 'waiting'
                        ? 'bg-amber-100 text-amber-800'
                        : t.status === 'in_consultation'
                        ? 'bg-teal-100 text-teal-800'
                        : t.status === 'completed'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {t.status.replace('_', ' ')}
                  </span>

                  {t.status === 'waiting' && (
                    <button
                      onClick={() => handleStatusChange(t, 'in_consultation')}
                      className="md-btn-filled inline-flex items-center gap-1.5 px-4 py-1.5 text-xs"
                    >
                      <Play className="h-3.5 w-3.5" /> Start Consult
                    </button>
                  )}
                  {t.status === 'in_consultation' && (
                    <>
                      <button
                        onClick={() => onOpenConsult(t.patient_id)}
                        className="md-btn-outlined inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs"
                      >
                        <Stethoscope className="h-3.5 w-3.5" /> Open Screen
                      </button>
                      <button
                        onClick={() => handleStatusChange(t, 'completed')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-gradient-to-r hover:from-emerald-600 hover:to-teal-500 hover:shadow-md"
                      >
                        <CheckCircle className="h-3.5 w-3.5" /> Complete
                      </button>
                    </>
                  )}
                  {(t.status === 'waiting' || t.status === 'in_consultation') && (
                    <button
                      onClick={() => handleStatusChange(t, 'cancelled')}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      title="Cancel Token"
                    >
                      <XCircle className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
