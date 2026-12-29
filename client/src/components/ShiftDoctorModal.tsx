import { useState } from 'react';
import { X, ArrowRightLeft } from 'lucide-react';
import { api } from '../api';
import type { Patient, User } from '../types';
import { M3Select, M3TextArea } from './M3FormControls';

interface Props {
  patient: Patient | null;
  doctors: User[];
  onClose: () => void;
  onShifted: () => void;
}

export function ShiftDoctorModal({ patient, doctors, onClose, onShifted }: Props) {
  const otherDoctors = doctors.filter((d) => d.id !== patient?.assigned_doctor_id);
  const [toDoctorId, setToDoctorId] = useState<number>(otherDoctors[0]?.id || doctors[0]?.id || 1);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!patient) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.shiftPatient(patient.id, toDoctorId, reason);
      onShifted();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-slate-100 animate-fade-up">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-slate-900">Shift Patient to Another Doctor</h3>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="text-xs text-slate-500 mb-4">
          Reassign <span className="font-semibold text-slate-800">{patient.full_name}</span> and any active queue token to another doctor in the clinic.
        </p>
        <form onSubmit={handleSubmit} className="space-y-4 pt-1">
          <M3Select
            label="Select Target Doctor"
            value={toDoctorId}
            onChange={(e) => setToDoctorId(Number(e.target.value))}
          >
            {otherDoctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.specialty})
              </option>
            ))}
          </M3Select>
          <M3TextArea
            label="Reason for Shifting"
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="md-btn-outlined px-4 py-2 text-xs">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="md-btn-filled inline-flex items-center gap-1.5 px-5 py-2 text-xs">
              <ArrowRightLeft className="h-4 w-4" />
              {submitting ? 'Shifting...' : 'Shift Patient'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
