import { useState } from 'react';
import { Calendar, Clock, Video, Ticket, Plus, XCircle } from 'lucide-react';
import { api } from '../api';
import type { Appointment, ClinicSettings, Patient, User } from '../types';
import { M3Select, M3TextField } from './M3FormControls';

interface Props {
  appointments: Appointment[];
  patients: Patient[];
  doctors: User[];
  settings: ClinicSettings;
  onRefresh: () => void;
}

const TIME_SLOTS = ['09:30 AM', '10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM', '12:00 PM', '04:00 PM', '04:30 PM', '05:00 PM', '06:00 PM'];

export function AppointmentsView({ appointments, patients, doctors, settings, onRefresh }: Props) {
  const today = new Date().toISOString().slice(0, 10);
  const [patientId, setPatientId] = useState<number>(patients[0]?.id || 0);
  const [doctorId, setDoctorId] = useState<number>(doctors[0]?.id || 1);
  const [date, setDate] = useState(today);
  const [timeSlot, setTimeSlot] = useState(TIME_SLOTS[0]);
  const [consultType, setConsultType] = useState<'in_clinic' | 'online_emergency'>('in_clinic');
  const [reason, setReason] = useState('');
  const [booking, setBooking] = useState(false);

  const currency = settings.currency_symbol || '₹';
  const emgFee = settings.emergency_online_fee || '400';

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientId) return;
    setBooking(true);
    try {
      await api.createAppointment({
        patient_id: patientId,
        doctor_id: doctorId,
        appointment_date: date,
        time_slot: timeSlot,
        consultation_type: consultType,
        reason
      });
      setReason('');
      onRefresh();
    } finally {
      setBooking(false);
    }
  };

  const handleCheckIn = async (id: number) => {
    await api.checkinAppointment(id);
    onRefresh();
  };

  const handleCancel = async (id: number) => {
    await api.updateAppointment(id, { status: 'cancelled' });
    onRefresh();
  };

  return (
    <div className="space-y-5">
      {/* Book Appointment Form */}
      <form onSubmit={handleBook} className="md-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[#2b1d84]" />
            Book Doctor Appointment
          </h3>
          {consultType === 'online_emergency' && (
            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
              Emergency Online adds +{currency}{emgFee} fee
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-5 pt-1">
          <M3Select label="Patient" value={patientId} onChange={(e) => setPatientId(Number(e.target.value))}>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>{p.patient_code} — {p.full_name}</option>
            ))}
          </M3Select>
          <M3Select label="Doctor" value={doctorId} onChange={(e) => setDoctorId(Number(e.target.value))}>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </M3Select>
          <M3TextField label="Date *" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          <M3Select label="Time Slot" value={timeSlot} onChange={(e) => setTimeSlot(e.target.value)}>
            {TIME_SLOTS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </M3Select>
          <M3Select label="Consultation Type" value={consultType} onChange={(e) => setConsultType(e.target.value as 'in_clinic' | 'online_emergency')}>
            <option value="in_clinic">In-Clinic Visit</option>
            <option value="online_emergency">Online Emergency (+Fee)</option>
          </M3Select>
        </div>

        <div className="flex flex-wrap gap-3 items-center">
          <M3TextField
            label="Reason for Appointment / Symptoms"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="flex-1 min-w-[220px]"
          />
          <button type="submit" disabled={booking} className="md-btn-filled inline-flex items-center gap-1.5 px-6 py-3 text-sm">
            <Plus className="h-4 w-4" /> {booking ? 'Booking...' : 'Book Appointment'}
          </button>
        </div>
      </form>

      {/* Appointments List */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs">
        <div className="border-b border-slate-200 px-5 py-3">
          <h3 className="text-sm font-bold text-slate-900">Scheduled Appointments ({appointments.length})</h3>
        </div>
        {appointments.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">No appointments booked yet.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {appointments.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 hover:bg-slate-50/70">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900 text-sm">{a.patient_name}</span>
                    <span className="text-xs text-slate-400">{a.patient_code}</span>
                    {a.consultation_type === 'online_emergency' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        <Video className="h-3 w-3" /> Online Emergency
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 flex items-center gap-2">
                    <span className="inline-flex items-center gap-1"><Calendar className="h-3 w-3" /> {a.appointment_date}</span>
                    <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> {a.time_slot}</span>
                    <span>• {a.doctor_name}</span>
                    {a.reason && <span>• "{a.reason}"</span>}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ${
                      a.status === 'scheduled'
                        ? 'bg-sky-100 text-sky-800'
                        : a.status === 'checked_in'
                        ? 'bg-teal-100 text-teal-800'
                        : a.status === 'cancelled'
                        ? 'bg-red-100 text-red-700'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {a.status.replace('_', ' ')}
                  </span>

                  {a.status === 'scheduled' && (
                    <>
                      <button
                        onClick={() => handleCheckIn(a.id)}
                        className="md-btn-filled inline-flex items-center gap-1.5 px-4 py-1.5 text-xs"
                      >
                        <Ticket className="h-3.5 w-3.5" /> Check-In & Issue Token
                      </button>
                      <button
                        onClick={() => handleCancel(a.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        title="Cancel Appointment"
                      >
                        <XCircle className="h-4 w-4" />
                      </button>
                    </>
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
