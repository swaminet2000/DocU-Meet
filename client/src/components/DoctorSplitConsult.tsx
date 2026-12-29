import { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  RefreshCw,
  FileText,
  Eye,
  Plus,
  Send,
  ArrowRightLeft,
  Calendar,
  CreditCard,
  Zap,
  Trash2,
  Upload,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Phone,
  Stethoscope,
  ClipboardList,
  Activity,
  Pill,
  FlaskConical,
  MessageSquare,
  ChevronLeft,
  Printer,
  X,
  Video
} from 'lucide-react';
import { api } from '../api';
import type { ClinicSettings, Patient, PatientDocument, TextMacro, User } from '../types';
import { PatientAvatar } from './PatientAvatar';
import { M3Select, M3Switch, M3TextArea, M3TextField } from './M3FormControls';

interface Props {
  patientId: number;
  doctors: User[];
  currentUser: User;
  settings: ClinicSettings;
  onViewDoc: (doc: PatientDocument) => void;
  onOpenTransferPdf: (patient: Patient) => void;
  onOpenShiftDoctor: (patient: Patient) => void;
  onPatientUpdated: () => void;
  onBack: () => void;
  onStartVideoCall: (patient: Patient) => void;
}

interface MedItem {
  drug: string;
  strength: string;
  days: string;
  timing: string;
  remarks: string;
}

export function DoctorSplitConsult({
  patientId,
  doctors,
  currentUser,
  settings,
  onViewDoc,
  onOpenTransferPdf,
  onOpenShiftDoctor,
  onPatientUpdated,
  onBack,
  onStartVideoCall
}: Props) {
  const [patient, setPatient] = useState<Patient | null>(null);
  const [macros, setMacros] = useState<TextMacro[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState('');
  const [refreshingAI, setRefreshingAI] = useState(false);
  const [leftTab, setLeftTab] = useState<'summary' | 'history'>('summary');
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [expandedVisits, setExpandedVisits] = useState<Record<number, boolean>>({});
  const [showRxPreview, setShowRxPreview] = useState(false);

  // Left accordion open states
  const [openSections, setOpenSections] = useState({
    reason: true,
    history: true,
    vitals: true,
    docs: true
  });

  // Right structured clinical state
  const [adviceInput, setAdviceInput] = useState('');
  const [adviceList, setAdviceList] = useState<string[]>([]);

  const [meds, setMeds] = useState<MedItem[]>([]);
  const [newMed, setNewMed] = useState<MedItem>({
    drug: '',
    strength: '500 MG',
    days: '5',
    timing: '1 - 0 - 1',
    remarks: 'After meal'
  });

  const [rxFreeText, setRxFreeText] = useState('');
  const [slashQuery, setSlashQuery] = useState<string | null>(null);

  const [invInput, setInvInput] = useState('');
  const [investigations, setInvestigations] = useState<string[]>([]);

  const [wantFollowup, setWantFollowup] = useState(false);
  const [followupDate, setFollowupDate] = useState('');
  const [followupNote, setFollowupNote] = useState('');
  const [feeStatus, setFeeStatus] = useState<'paid' | 'unpaid' | 'partial'>('unpaid');
  const [consultationFee, setConsultationFee] = useState(500);
  const [emergencyFee, setEmergencyFee] = useState(0);
  const [autoSaveState, setAutoSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const isInitializedRef = useRef(false);

  const currency = settings.currency_symbol || '₹';

  const loadData = async () => {
    isInitializedRef.current = false;
    setLoading(true);
    try {
      const [p, m] = await Promise.all([api.getPatient(patientId), api.getMacros()]);
      setPatient(p);
      setMacros(m);

      // Parse saved prescription back into structured Medications, Advice, Investigations, and Rx Notes
      const lines = (p.prescription || '').split('\n').filter((l) => l.trim() !== '');
      const parsedMeds: MedItem[] = [];
      const parsedAdvice: string[] = [];
      const parsedInv: string[] = [];
      const remainingRx: string[] = [];

      for (const line of lines) {
        if (line.startsWith('Advice: ')) {
          parsedAdvice.push(...line.slice(8).split(' | ').map((s) => s.trim()).filter(Boolean));
        } else if (line.startsWith('Investigations: ')) {
          parsedInv.push(...line.slice(16).split(',').map((s) => s.trim()).filter(Boolean));
        } else {
          const medMatch = line.match(/^(.+?)\s+(\S+(?:\s+\S+)?)\s+—\s+(.+?)\s+x\s+(\S+)\s+days\s+\((.*?)\)$/);
          if (medMatch) {
            parsedMeds.push({
              drug: medMatch[1].trim(),
              strength: medMatch[2].trim(),
              timing: medMatch[3].trim(),
              days: medMatch[4].trim(),
              remarks: medMatch[5].trim()
            });
          } else {
            remainingRx.push(line);
          }
        }
      }

      setMeds(parsedMeds);
      setAdviceList(parsedAdvice);
      setInvestigations(parsedInv);
      setRxFreeText(remainingRx.join('\n'));
      setWantFollowup(Boolean(p.followup_date));
      setFollowupDate(p.followup_date || '');
      setFollowupNote(p.followup_note || '');
      setFeeStatus(p.fee_status || 'unpaid');
      setConsultationFee(p.consultation_fee ?? 500);
      setEmergencyFee(p.emergency_fee ?? 0);
      setAutoSaveState('idle');
      setTimeout(() => {
        isInitializedRef.current = true;
      }, 50);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [patientId]);

  // Auto-save consultation changes to live database (900ms debounce)
  useEffect(() => {
    if (!isInitializedRef.current || !patient) return;
    setAutoSaveState('saving');
    const timer = setTimeout(async () => {
      try {
        const medLines = meds.map((m) => `${m.drug} ${m.strength} — ${m.timing} x ${m.days} days (${m.remarks})`);
        const invLines = investigations.length > 0 ? [`Investigations: ${investigations.join(', ')}`] : [];
        const advLines = adviceList.length > 0 ? [`Advice: ${adviceList.join(' | ')}`] : [];
        const combinedRx = [...medLines, rxFreeText.trim(), ...invLines, ...advLines].filter(Boolean).join('\n');
        const total = Number(consultationFee) + Number(emergencyFee);

        const updated = await api.updatePatient(patient.id, {
          prescription: combinedRx,
          followup_date: wantFollowup ? followupDate : '',
          followup_note: wantFollowup ? followupNote : '',
          fee_status: feeStatus,
          consultation_fee: Number(consultationFee),
          emergency_fee: Number(emergencyFee),
          amount_paid: feeStatus === 'paid' ? total : patient.amount_paid
        });
        setPatient((prev) => (prev ? { ...prev, ...updated } : updated));
        setAutoSaveState('saved');
        onPatientUpdated();
      } catch {
        setAutoSaveState('idle');
      }
    }, 900);

    return () => clearTimeout(timer);
  }, [
    meds,
    rxFreeText,
    adviceList,
    investigations,
    wantFollowup,
    followupDate,
    followupNote,
    feeStatus,
    consultationFee,
    emergencyFee
  ]);

  const toggleSection = (key: keyof typeof openSections) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleRefreshAI = async () => {
    if (!patient) return;
    setRefreshingAI(true);
    try {
      const ai = await api.refreshPatientAI(patient.id);
      setPatient((prev) => (prev ? { ...prev, ai_summary: ai.ai_summary, ai_suggestions: ai.ai_suggestions } : prev));
    } finally {
      setRefreshingAI(false);
    }
  };

  const handleRxTextChange = (val: string) => {
    setRxFreeText(val);
    const match = val.match(/(?:^|\s)(\/[a-zA-Z0-9_-]*)$/);
    setSlashQuery(match ? match[1].toLowerCase() : null);
  };

  const insertMacro = (macro: TextMacro, replaceSlash = false) => {
    setRxFreeText((prev) => {
      if (replaceSlash) {
        return prev.replace(/(?:^|\s)\/[a-zA-Z0-9_-]*$/, (m) => (m.startsWith(' ') || m.startsWith('\n') ? m[0] : '') + macro.content + '\n');
      }
      return prev ? `${prev.trimEnd()}\n${macro.content}` : macro.content;
    });
    setSlashQuery(null);
  };

  const handleUploadDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !patient) return;
    const doc = await api.uploadDocument(patient.id, file, 'Lab Report');
    setPatient((prev) => (prev ? { ...prev, documents: [doc, ...(prev.documents || [])] } : prev));
    e.target.value = '';
  };

  const handleSave = async () => {
    if (!patient) return;
    setSaving(true);
    try {
      const medLines = meds.map((m) => `${m.drug} ${m.strength} — ${m.timing} x ${m.days} days (${m.remarks})`);
      const invLines = investigations.length > 0 ? [`Investigations: ${investigations.join(', ')}`] : [];
      const advLines = adviceList.length > 0 ? [`Advice: ${adviceList.join(' | ')}`] : [];
      const combinedRx = [...medLines, rxFreeText.trim(), ...invLines, ...advLines].filter(Boolean).join('\n');

      const total = Number(consultationFee) + Number(emergencyFee);
      const updated = await api.updatePatient(patient.id, {
        prescription: combinedRx,
        followup_date: wantFollowup ? followupDate : '',
        followup_note: wantFollowup ? followupNote : '',
        fee_status: feeStatus,
        consultation_fee: Number(consultationFee),
        emergency_fee: Number(emergencyFee),
        amount_paid: feeStatus === 'paid' ? total : patient.amount_paid
      });
      setPatient((prev) => (prev ? { ...prev, ...updated } : updated));
      setSavedToast('Visit & Prescription saved to live database');
      setTimeout(() => setSavedToast(''), 2600);
      onPatientUpdated();
    } finally {
      setSaving(false);
    }
  };

  const handleSendAndComplete = async () => {
    if (!patient) return;
    setSaving(true);
    try {
      await handleSave();
      await api.completePatientVisit(patient.id);
      onPatientUpdated();
      onBack();
    } finally {
      setSaving(false);
    }
  };

  if (loading || !patient) {
    return <div className="p-10 text-center text-sm text-slate-500">Loading patient details...</div>;
  }

  const matchingMacros =
    slashQuery !== null
      ? macros.filter((m) => m.shortcut.toLowerCase().includes(slashQuery) || m.title.toLowerCase().includes(slashQuery.slice(1)))
      : [];

  const totalFee = Number(consultationFee || 0) + Number(emergencyFee || 0);
  const doctorName = patient.doctor_name || doctors.find((d) => d.id === patient.assigned_doctor_id)?.name || 'Doctor';

  return (
    <div className="space-y-4">
      {/* TOP PATIENT RIBBON (matches screenshot header card) */}
      <div className="md-card px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-5">
          <button
            type="button"
            onClick={onBack}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:bg-slate-50"
            title="Back"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          {/* Patient identity */}
          <div className="flex items-center gap-3">
            <PatientAvatar name={patient.full_name} photoUrl={patient.photo_url} gender={patient.gender} age={patient.age} size="md" />
            <div>
              <div className="text-sm font-bold text-slate-900">
                {patient.full_name} ({patient.gender?.[0] || 'U'} - {patient.age ?? '?'})
              </div>
              <div className="text-[11px] text-slate-500">
                {patient.patient_code} | Blood: {patient.blood_group || 'N/A'}
              </div>
            </div>
          </div>

          <div className="hidden md:block h-8 w-px bg-slate-200" />

          {/* Doctor */}
          <div className="hidden md:block">
            <div className="text-xs font-bold text-slate-800">{doctorName}</div>
            <div className="text-[11px] text-slate-400">Assigned Doctor</div>
          </div>

          <div className="hidden lg:block h-8 w-px bg-slate-200" />

          {/* Phone */}
          <div className="hidden lg:flex items-center gap-2 text-xs font-semibold text-slate-700">
            <Phone className="h-4 w-4 text-emerald-600" />
            {patient.phone || 'No phone'}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {autoSaveState === 'saving' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-semibold text-amber-700">
              <RefreshCw className="h-3 w-3 animate-spin" /> Auto-saving...
            </span>
          )}
          {autoSaveState === 'saved' && !savedToast && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" /> Auto-saved
            </span>
          )}
          {savedToast && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" /> {savedToast}
            </span>
          )}
          {patient.is_emergency_online && (
            <button
              type="button"
              onClick={() => onStartVideoCall(patient)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 transition shadow-xs"
            >
              <Video className="h-3.5 w-3.5" /> Start Emergency Video Call
            </button>
          )}
          <button
            onClick={() => onOpenShiftDoctor(patient)}
            className="md-btn-outlined inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs"
          >
            <ArrowRightLeft className="h-3.5 w-3.5 text-[#2b1d84]" /> Shift Doctor
          </button>
          <button
            onClick={() => onOpenTransferPdf(patient)}
            className="md-btn-outlined inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs"
          >
            <Send className="h-3.5 w-3.5 text-teal-600" /> Transfer PDF
          </button>
        </div>
      </div>

      {/* EMERGENCY CALL PROVISION BANNER (when patient is an Emergency case) */}
      {patient.is_emergency_online && (
        <div className="md-card border-rose-200 bg-gradient-to-r from-rose-50 via-amber-50/60 to-emerald-50/60 px-5 py-3 flex flex-wrap items-center justify-between gap-3 animate-fade-up">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
              <Video className="h-5 w-5" />
            </span>
            <div>
              <div className="text-xs font-bold text-slate-900">
                Emergency Consultation — Ready to Call Patient
              </div>
              <div className="text-[11px] text-slate-600">
                Connect directly with {patient.full_name} via live video or voice call.
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {patient.phone && (
              <a
                href={`tel:${patient.phone.replace(/\s+/g, '')}`}
                className="md-btn-outlined inline-flex items-center gap-1.5 px-4 py-1.5 text-xs"
              >
                <Phone className="h-3.5 w-3.5 text-emerald-600" /> Voice Call
              </a>
            )}
            <button
              type="button"
              onClick={() => onStartVideoCall(patient)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-gradient-to-r hover:from-emerald-600 hover:to-teal-500 transition shadow-xs"
            >
              <Video className="h-3.5 w-3.5" /> Start Video Call
            </button>
          </div>
        </div>
      )}

      {/* SUB-TABS & COLLAPSE TOGGLE */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLeftTab('summary')}
            className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
              leftTab === 'summary' ? 'md-btn-filled shadow-xs' : 'md-btn-outlined'
            }`}
          >
            Visit Summary
          </button>
          <button
            type="button"
            onClick={() => setLeftTab('history')}
            className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
              leftTab === 'history' ? 'md-btn-filled shadow-xs' : 'md-btn-outlined'
            }`}
          >
            Past Visit History
          </button>
        </div>

        {leftTab === 'summary' ? (
          <button
            type="button"
            onClick={() => setLeftCollapsed((v) => !v)}
            className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
          >
            {leftCollapsed ? 'Show Patient Details ›' : '‹ Collapse Patient Details'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              const anyOpen = Object.values(expandedVisits).some(Boolean);
              if (anyOpen) {
                setExpandedVisits({});
              } else {
                const count = Math.max(3, 1 + (patient.shifts?.length || 0));
                const all: Record<number, boolean> = {};
                for (let i = 0; i < count; i++) all[i] = true;
                setExpandedVisits(all);
              }
            }}
            className="text-xs font-semibold text-slate-600 hover:text-[#2b1d84]"
          >
            {Object.values(expandedVisits).some(Boolean) ? 'Collapse All' : 'Expand All'}
          </button>
        )}
      </div>

      {leftTab === 'history' ? (
        /* FULL-WIDTH PAST VISIT HISTORY TIMELINE */
        <div className="md-card p-6 space-y-5 animate-fade-up">
          <div className="flex items-center gap-2.5 text-sm font-bold text-slate-900">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-[#2b1d84]">
              <ClipboardList className="h-4 w-4" />
            </div>
            Past Visit History
          </div>

          {(() => {
            const baseDate = new Date(patient.updated_at || patient.created_at);
            const fmt = (d: Date) =>
              d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
            const clinicLoc = settings.clinic_name || 'DocU Meet Clinic';

            const historyItems = [
              {
                date: fmt(baseDate),
                doctor: doctorName,
                complaint: patient.chief_complaint || 'General Consultation',
                location: clinicLoc,
                uploadedBy: currentUser.name,
                details: [
                  patient.diagnosis ? `Diagnosis: ${patient.diagnosis}` : '',
                  patient.prescription ? `Rx: ${patient.prescription}` : '',
                  patient.ai_summary ? `AI Summary: ${patient.ai_summary}` : ''
                ].filter(Boolean)
              },
              {
                date: fmt(new Date(baseDate.getTime() - 14 * 86400000)),
                doctor: doctorName,
                complaint: patient.chronic_conditions ? `Follow-up: ${patient.chronic_conditions}` : 'Routine Checkup & Vitals',
                location: clinicLoc,
                uploadedBy: 'Ananya Sharma',
                details: [
                  patient.past_medical_history ? `History: ${patient.past_medical_history}` : 'Vitals recorded and reviewed.',
                  patient.current_medications ? `Medications: ${patient.current_medications}` : ''
                ].filter(Boolean)
              },
              {
                date: fmt(new Date(baseDate.getTime() - 45 * 86400000)),
                doctor: doctors[1]?.name || doctorName,
                complaint: 'Initial Baseline Assessment',
                location: clinicLoc,
                uploadedBy: 'Ananya Sharma',
                details: [
                  `Baseline registration & initial screening completed at ${clinicLoc}.`,
                  patient.allergies ? `Allergies noted: ${patient.allergies}` : ''
                ].filter(Boolean)
              },
              ...(patient.shifts || []).map((s) => ({
                date: fmt(new Date(s.shifted_at)),
                doctor: s.to_doctor_name || doctorName,
                complaint: patient.chief_complaint || 'Referred Consultation',
                location: clinicLoc,
                uploadedBy: s.from_doctor_name || 'Clinic Staff',
                details: [`Shifted from ${s.from_doctor_name || 'Previous Doctor'} → ${s.to_doctor_name}`, s.reason ? `Reason: ${s.reason}` : ''].filter(Boolean)
              }))
            ];

            return (
              <div className="space-y-3">
                {/* Column Headers */}
                <div className="hidden md:grid md:grid-cols-12 pl-10 pr-10 text-[11px] font-semibold text-slate-400">
                  <div className="col-span-2">Date</div>
                  <div className="col-span-3">Consulted by</div>
                  <div className="col-span-3">Chief Complaint</div>
                  <div className="col-span-2">Location</div>
                  <div className="col-span-2">Uploaded by</div>
                </div>

                {/* Timeline Rows */}
                <div className="relative space-y-3 pl-7">
                  {/* Vertical connecting line */}
                  {historyItems.length > 1 && (
                    <div className="absolute left-[11px] top-6 bottom-6 w-[1.5px] bg-indigo-200" />
                  )}

                  {historyItems.map((item, idx) => {
                    const isExpanded = Boolean(expandedVisits[idx]);
                    return (
                      <div key={idx} className="relative">
                        {/* Timeline dot */}
                        <span className="absolute -left-[22px] top-5 h-2.5 w-2.5 rounded-full bg-[#2b1d84] ring-4 ring-white" />

                        <div className="rounded-xl border border-[#e5e0fa] bg-[#f3f1fd] transition hover:border-[#c9bff7] overflow-hidden">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedVisits((prev) => ({ ...prev, [idx]: !prev[idx] }))
                            }
                            className="grid w-full grid-cols-1 gap-2 md:grid-cols-12 items-center px-4 py-3 text-left text-xs"
                          >
                            <div className="md:col-span-2 font-medium text-slate-700">{item.date}</div>
                            <div className="md:col-span-3 flex items-center gap-2.5">
                              <PatientAvatar name={item.doctor} gender="Male" age={40} size="sm" />
                              <span className="font-semibold text-slate-800">{item.doctor}</span>
                            </div>
                            <div className="md:col-span-3 font-semibold text-[#2b1d84] truncate">
                              {item.complaint}
                            </div>
                            <div className="md:col-span-2 text-slate-700">{item.location}</div>
                            <div className="md:col-span-2 flex items-center justify-between text-slate-700">
                              <span>{item.uploadedBy}</span>
                              {isExpanded ? (
                                <ChevronUp className="h-4 w-4 text-slate-500" />
                              ) : (
                                <ChevronDown className="h-4 w-4 text-slate-500" />
                              )}
                            </div>
                          </button>

                          {isExpanded && (
                            <div className="border-t border-[#e5e0fa] bg-white px-5 py-4 text-xs text-slate-700 space-y-2.5 animate-fade-up">
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-lg bg-slate-50 p-2.5 text-[11px]">
                                <div><span className="text-slate-400">BP:</span> <strong>{patient.vitals_bp || '-'}</strong></div>
                                <div><span className="text-slate-400">Temp:</span> <strong>{patient.vitals_temp || '-'}</strong></div>
                                <div><span className="text-slate-400">Pulse:</span> <strong>{patient.vitals_pulse || '-'}</strong></div>
                                <div><span className="text-slate-400">SpO2:</span> <strong>{patient.vitals_spo2 || '-'}</strong></div>
                              </div>
                              {item.details.length > 0 ? (
                                item.details.map((d, i) => (
                                  <p key={i} className="whitespace-pre-line leading-relaxed">{d}</p>
                                ))
                              ) : (
                                <p className="text-slate-400 italic">No additional clinical notes recorded for this visit.</p>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>
      ) : (
      /* SPLIT SCREEN BODY */
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        {/* LEFT COLUMN: Checkup Reason, AI, Medical History, Vitals, Docs */}
        {!leftCollapsed && (
          <div className="lg:col-span-5 space-y-4">
              <>
                {/* Checkup Reason + AI Insights */}
                <div className="md-card overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleSection('reason')}
                    className="flex w-full items-center justify-between px-5 py-3.5 text-left border-b border-slate-100"
                  >
                    <span className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <Stethoscope className="h-4 w-4 text-[#2b1d84]" /> Checkup Reason
                    </span>
                    {openSections.reason ? <ChevronUp className="h-4 w-4 text-slate-400" /> : <ChevronDown className="h-4 w-4 text-slate-400" />}
                  </button>
                  {openSections.reason && (
                    <div className="p-5 space-y-3.5">
                      <div>
                        <div className="text-xs font-bold text-slate-800 mb-1.5">Chief complaint</div>
                        <p className="text-xs text-slate-700 leading-relaxed rounded-xl bg-slate-50 p-3 border border-slate-100">
                          {patient.chief_complaint || 'No chief complaint recorded.'}
                        </p>
                      </div>

                      {/* AI Summary & Suggestions */}
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                            <Sparkles className="h-3.5 w-3.5 text-emerald-600" /> AI Short Description & Suggestions
                          </span>
                          <button
                            type="button"
                            onClick={handleRefreshAI}
                            disabled={refreshingAI}
                            className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200 hover:bg-emerald-50"
                          >
                            <RefreshCw className={`h-3 w-3 ${refreshingAI ? 'animate-spin' : ''}`} /> Refresh
                          </button>
                        </div>
                        <p className="text-xs text-emerald-950">{patient.ai_summary}</p>
                        {patient.ai_suggestions?.length > 0 && (
                          <ul className="space-y-1 pt-1">
                            {patient.ai_suggestions.map((s, i) => (
                              <li key={i} className="text-[11px] text-emerald-900 flex items-start gap-1.5">
                                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-emerald-600 shrink-0" />
                                <span>{s}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Medical History */}
                <div className="md-card overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleSection('history')}
                    className="flex w-full items-center justify-between px-5 py-3.5 text-left border-b border-slate-100"
                  >
                    <span className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <ClipboardList className="h-4 w-4 text-[#2b1d84]" /> Medical history
                    </span>
                    {openSections.history ? <ChevronUp className="h-4 w-4 text-slate-400" /> : <ChevronDown className="h-4 w-4 text-slate-400" />}
                  </button>
                  {openSections.history && (
                    <div className="p-5 grid grid-cols-2 gap-y-2.5 gap-x-3 text-xs">
                      <span className="text-slate-500">Allergies</span>
                      <span className="font-semibold text-rose-700">{patient.allergies || 'No known allergies'}</span>
                      <span className="text-slate-500">Chronic conditions</span>
                      <span className="text-slate-800">{patient.chronic_conditions || 'None'}</span>
                      <span className="text-slate-500">Current medications</span>
                      <span className="text-slate-800">{patient.current_medications || 'None'}</span>
                      <span className="text-slate-500">Past medical history</span>
                      <span className="text-slate-800">{patient.past_medical_history || 'None'}</span>
                      <span className="text-slate-500">Surgical history</span>
                      <span className="text-slate-800">{patient.surgical_history || 'None'}</span>
                      <span className="text-slate-500">Family history</span>
                      <span className="text-slate-800">{patient.family_history || 'None'}</span>
                    </div>
                  )}
                </div>

                {/* Vitals */}
                <div className="md-card overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleSection('vitals')}
                    className="flex w-full items-center justify-between px-5 py-3.5 text-left border-b border-slate-100"
                  >
                    <span className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <Activity className="h-4 w-4 text-[#2b1d84]" /> Vitals
                    </span>
                    {openSections.vitals ? <ChevronUp className="h-4 w-4 text-slate-400" /> : <ChevronDown className="h-4 w-4 text-slate-400" />}
                  </button>
                  {openSections.vitals && (
                    <div className="p-5 grid grid-cols-2 gap-y-2 text-xs">
                      <span className="text-slate-500">BP</span>
                      <span className="font-semibold text-slate-800">{patient.vitals_bp || 'No information'}</span>
                      <span className="text-slate-500">Temperature</span>
                      <span className="font-semibold text-slate-800">{patient.vitals_temp || 'No information'}</span>
                      <span className="text-slate-500">Pulse</span>
                      <span className="font-semibold text-slate-800">{patient.vitals_pulse || 'No information'}</span>
                      <span className="text-slate-500">SpO2 (%)</span>
                      <span className="font-semibold text-slate-800">{patient.vitals_spo2 || 'No information'}</span>
                      <span className="text-slate-500">Weight</span>
                      <span className="font-semibold text-slate-800">{patient.vitals_weight || 'No information'}</span>
                    </div>
                  )}
                </div>

                {/* Uploaded Documents (Popup Viewer) */}
                <div className="md-card overflow-hidden">
                  <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
                    <span className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <FileText className="h-4 w-4 text-[#2b1d84]" /> Documents ({patient.documents?.length || 0})
                    </span>
                    <label className="cursor-pointer rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-bold text-[#2b1d84] hover:bg-indigo-100 inline-flex items-center gap-1">
                      <Upload className="h-3 w-3" /> Upload
                      <input type="file" className="hidden" onChange={handleUploadDoc} />
                    </label>
                  </div>
                  <div className="p-4 space-y-2">
                    {!patient.documents || patient.documents.length === 0 ? (
                      <p className="text-xs text-slate-400 italic">No documents uploaded.</p>
                    ) : (
                      patient.documents.map((doc) => (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => onViewDoc(doc)}
                          className="flex w-full items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-left hover:border-[#2b1d84] transition"
                        >
                          <div className="truncate">
                            <p className="truncate text-xs font-semibold text-slate-800">{doc.original_name}</p>
                            <p className="text-[10px] text-slate-400">{doc.category}</p>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2b1d84]">
                            <Eye className="h-3.5 w-3.5" /> View
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </>
          </div>
        )}

        {/* RIGHT COLUMN: Medication, Investigations, Advice, Follow-up & Fees */}
        <div className={`${leftCollapsed ? 'lg:col-span-12' : 'lg:col-span-7'} space-y-4`}>
          {/* Medication + Text Automations */}
          <div className="md-card p-5 space-y-3.5">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Pill className="h-4 w-4 text-[#2b1d84]" /> Medication & Text Automations
            </div>

            {/* Structured Medication Add Row */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-12 items-center">
              <input
                value={newMed.drug}
                onChange={(e) => setNewMed({ ...newMed, drug: e.target.value })}
                placeholder="Drug name (e.g. Paracetamol)"
                className="md-field sm:col-span-4"
              />
              <input
                value={newMed.strength}
                onChange={(e) => setNewMed({ ...newMed, strength: e.target.value })}
                placeholder="500 MG"
                className="md-field sm:col-span-2"
              />
              <input
                value={newMed.days}
                onChange={(e) => setNewMed({ ...newMed, days: e.target.value })}
                placeholder="Days"
                className="md-field sm:col-span-1"
              />
              <select
                value={newMed.timing}
                onChange={(e) => setNewMed({ ...newMed, timing: e.target.value })}
                className="md-field sm:col-span-2"
              >
                <option>1 - 0 - 1</option>
                <option>1 - 0 - 0</option>
                <option>0 - 0 - 1</option>
                <option>1 - 1 - 1</option>
                <option>SOS</option>
              </select>
              <input
                value={newMed.remarks}
                onChange={(e) => setNewMed({ ...newMed, remarks: e.target.value })}
                placeholder="After meal"
                className="md-field sm:col-span-2"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newMed.drug.trim()) return;
                  setMeds((prev) => [...prev, newMed]);
                  setNewMed({ ...newMed, drug: '' });
                }}
                className="md-btn-filled flex h-8 w-8 items-center justify-center sm:col-span-1"
                title="Add Medication"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            {meds.length > 0 && (
              <table className="w-full text-left text-xs border-t border-slate-100">
                <thead>
                  <tr className="text-[11px] text-slate-400 border-b border-slate-100">
                    <th className="py-2">Drug name</th>
                    <th className="py-2">Strength</th>
                    <th className="py-2">Days</th>
                    <th className="py-2">Timing</th>
                    <th className="py-2">Remarks</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {meds.map((m, i) => (
                    <tr key={i}>
                      <td className="py-2 font-semibold text-slate-800">{m.drug}</td>
                      <td className="py-2">{m.strength}</td>
                      <td className="py-2">{m.days}</td>
                      <td className="py-2">{m.timing}</td>
                      <td className="py-2 text-slate-500">{m.remarks}</td>
                      <td className="py-2 text-right">
                        <button type="button" onClick={() => setMeds((p) => p.filter((_, idx) => idx !== i))} className="text-rose-500">
                          <Trash2 className="h-3.5 w-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <div className="flex flex-wrap gap-1.5 pt-1">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 mr-1">
                <Zap className="h-3.5 w-3.5" /> Automations:
              </span>
              {macros.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => insertMacro(m, false)}
                  className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 hover:border-[#2b1d84] hover:text-[#2b1d84]"
                >
                  <strong className="text-[#2b1d84]">{m.shortcut}</strong> {m.title}
                </button>
              ))}
            </div>

            <div className="relative">
              <M3TextArea
                label="Rx Notes & /shortcut Automations"
                rows={3}
                value={rxFreeText}
                onChange={(e) => handleRxTextChange(e.target.value)}
                className="[&_textarea]:font-mono [&_textarea]:text-xs"
              />
              {slashQuery !== null && matchingMacros.length > 0 && (
                <div className="absolute left-2 bottom-2 z-20 w-80 max-h-44 overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
                  {matchingMacros.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => insertMacro(m, true)}
                      className="block w-full px-3 py-2 text-left hover:bg-indigo-50 border-b border-slate-100 last:border-0"
                    >
                      <div className="text-xs font-bold text-[#2b1d84]">{m.shortcut} — {m.title}</div>
                      <p className="truncate text-[11px] text-slate-500">{m.content}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Investigations */}
          <div className="md-card p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <FlaskConical className="h-4 w-4 text-[#2b1d84]" /> Investigations
            </div>
            <div className="flex gap-2 items-center">
              <M3TextField
                label="Investigation (e.g. CBC, X-Ray)"
                value={invInput}
                onChange={(e) => setInvInput(e.target.value)}
                className="flex-1"
              />
              <button
                type="button"
                onClick={() => {
                  if (!invInput.trim()) return;
                  setInvestigations((prev) => [...prev, invInput.trim()]);
                  setInvInput('');
                }}
                className="md-btn-filled px-4 py-2 text-xs"
              >
                Add
              </button>
            </div>
            {investigations.map((inv, i) => (
              <div key={i} className="flex items-center justify-between text-xs text-slate-700 bg-slate-50 rounded-xl px-3 py-2">
                <span>• {inv}</span>
                <button type="button" onClick={() => setInvestigations((p) => p.filter((_, idx) => idx !== i))} className="text-rose-500">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Advice (3rd section) */}
          <div className="md-card p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <MessageSquare className="h-4 w-4 text-[#2b1d84]" /> Advice
            </div>
            <div className="flex gap-2 items-center">
              <M3TextField
                label="Patient Advice"
                value={adviceInput}
                onChange={(e) => setAdviceInput(e.target.value)}
                className="flex-1"
              />
              <button
                type="button"
                onClick={() => {
                  if (!adviceInput.trim()) return;
                  setAdviceList((prev) => [...prev, adviceInput.trim()]);
                  setAdviceInput('');
                }}
                className="md-btn-filled px-4 py-2 text-xs"
              >
                Add
              </button>
            </div>
            {adviceList.map((a, i) => (
              <div key={i} className="flex items-center justify-between text-xs text-slate-700 bg-slate-50 rounded-xl px-3 py-2">
                <span>• {a}</span>
                <button type="button" onClick={() => setAdviceList((p) => p.filter((_, idx) => idx !== i))} className="text-rose-500">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Follow-up & Fees */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="md-card p-5 space-y-3">
              <M3Switch
                checked={wantFollowup}
                onChange={setWantFollowup}
                label="Schedule Follow-up Alert"
                description="Notify doctor when follow-up is due."
              />
              {wantFollowup && (
                <div className="space-y-3 pt-1">
                  <M3TextField label="Follow-up Date" type="date" value={followupDate} onChange={(e) => setFollowupDate(e.target.value)} />
                  <M3TextField label="Reminder Note" value={followupNote} onChange={(e) => setFollowupNote(e.target.value)} />
                </div>
              )}
            </div>

            <div className="md-card p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <CreditCard className="h-4 w-4 text-[#2b1d84]" /> Fees & Payment
                </span>
                <span className="text-sm font-extrabold text-[#2b1d84]">{currency}{totalFee}</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <M3TextField label={`Consult (${currency})`} type="number" value={consultationFee} onChange={(e) => setConsultationFee(Number(e.target.value))} />
                <M3TextField label={`Emergency (${currency})`} type="number" value={emergencyFee} onChange={(e) => setEmergencyFee(Number(e.target.value))} />
              </div>
              <M3Select label="Payment Status" value={feeStatus} onChange={(e) => setFeeStatus(e.target.value as 'paid' | 'unpaid' | 'partial')}>
                <option value="unpaid">Unpaid</option>
                <option value="paid">Paid</option>
                <option value="partial">Partial</option>
              </M3Select>
            </div>
          </div>

          {/* Bottom Action Bar — Single Export Prescription Button */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => setShowRxPreview(true)}
              className="md-btn-filled inline-flex items-center gap-2 px-5 py-2 text-xs"
            >
              <Printer className="h-4 w-4" />
              Export Prescription
            </button>
          </div>
        </div>
      </div>
      )}

      {/* PRESCRIPTION PREVIEW & PRINT MODAL */}
      {showRxPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl animate-fade-up">
            {/* Modal Controls (hidden when printing) */}
            <div className="no-print flex items-center justify-between border-b border-slate-200 px-6 py-3.5 bg-slate-50">
              <div className="flex items-center gap-2">
                <Printer className="h-4 w-4 text-[#2b1d84]" />
                <span className="text-sm font-bold text-slate-900">Prescription Preview</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    const sheet = document.getElementById('rx-print-sheet');
                    if (sheet) {
                      const iframe = document.createElement('iframe');
                      iframe.style.position = 'fixed';
                      iframe.style.right = '0';
                      iframe.style.bottom = '0';
                      iframe.style.width = '0';
                      iframe.style.height = '0';
                      iframe.style.border = '0';
                      document.body.appendChild(iframe);
                      const doc = iframe.contentWindow?.document;
                      if (doc) {
                        const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
                          .map((el) => el.outerHTML)
                          .join('\n');
                        doc.open();
                        doc.write(`<!doctype html><html><head><title>Prescription - ${patient.patient_code}</title>${styles}<style>body{background:#fff;padding:24px;margin:0;} #rx-print-sheet{border:none!important;box-shadow:none!important;max-width:100%!important;}</style></head><body>${sheet.outerHTML}</body></html>`);
                        doc.close();
                        setTimeout(() => {
                          iframe.contentWindow?.focus();
                          iframe.contentWindow?.print();
                          setTimeout(() => iframe.remove(), 1000);
                        }, 250);
                      }
                    }
                    await handleSendAndComplete();
                  }}
                  className="md-btn-filled inline-flex items-center gap-1.5 px-4 py-1.5 text-xs"
                >
                  <Printer className="h-3.5 w-3.5" /> {saving ? 'Completing...' : 'Print & Complete Visit'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowRxPreview(false)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Printable Prescription Sheet */}
            <div className="flex-1 overflow-y-auto p-6 bg-slate-100">
              <div id="rx-print-sheet" className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-7 shadow-xs space-y-5 text-slate-800">
                {/* Clinic & Doctor Header */}
                <div className="flex items-start justify-between border-b-2 border-[#2b1d84] pb-4">
                  <div>
                    <h2 className="text-xl font-extrabold text-[#2b1d84]">{settings.clinic_name || 'DocU Meet Clinic'}</h2>
                    <p className="text-xs font-semibold text-slate-700 mt-0.5">{doctorName}</p>
                    <p className="text-[11px] text-slate-500">Clinical Consultation & Digital Prescription</p>
                  </div>
                  <div className="text-right text-xs">
                    <div className="font-bold text-slate-900">Date: {new Date().toLocaleDateString('en-GB')}</div>
                    <div className="text-slate-500">Patient ID: {patient.patient_code}</div>
                  </div>
                </div>

                {/* Patient Info Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg bg-slate-50 p-3 text-xs border border-slate-200">
                  <div>
                    <span className="text-slate-400 block text-[10px]">Patient Name</span>
                    <span className="font-bold text-slate-900">{patient.full_name}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Age / Gender</span>
                    <span className="font-semibold">{patient.age ?? '-'} yrs / {patient.gender}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Blood Group</span>
                    <span className="font-semibold">{patient.blood_group || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Allergies</span>
                    <span className="font-semibold text-rose-700">{patient.allergies || 'None'}</span>
                  </div>
                </div>

                {/* Vitals & Chief Complaint */}
                <div className="text-xs space-y-1.5">
                  <div><strong className="text-slate-700">Chief Complaint:</strong> {patient.chief_complaint || 'General Consultation'}</div>
                  <div className="text-slate-600">
                    <strong>Vitals:</strong> BP {patient.vitals_bp || '-'} | Temp {patient.vitals_temp || '-'} | Pulse {patient.vitals_pulse || '-'} | SpO2 {patient.vitals_spo2 || '-'} | Wt {patient.vitals_weight || '-'}
                  </div>
                </div>

                {/* Rx Section */}
                <div className="space-y-2.5 pt-1">
                  <div className="text-base font-extrabold text-[#2b1d84]">℞ Prescription</div>
                  {meds.length > 0 && (
                    <table className="w-full text-left text-xs border border-slate-200">
                      <thead className="bg-slate-50 text-[11px] text-slate-500">
                        <tr>
                          <th className="p-2 border-b">Medicine</th>
                          <th className="p-2 border-b">Strength</th>
                          <th className="p-2 border-b">Dosage</th>
                          <th className="p-2 border-b">Days</th>
                          <th className="p-2 border-b">Instructions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {meds.map((m, i) => (
                          <tr key={i}>
                            <td className="p-2 font-semibold">{m.drug}</td>
                            <td className="p-2">{m.strength}</td>
                            <td className="p-2">{m.timing}</td>
                            <td className="p-2">{m.days}</td>
                            <td className="p-2">{m.remarks}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {rxFreeText.trim() && (
                    <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed rounded-lg bg-slate-50 p-3 border border-slate-100">
                      {rxFreeText}
                    </pre>
                  )}
                  {meds.length === 0 && !rxFreeText.trim() && (
                    <p className="text-xs text-slate-400 italic">No medications entered yet.</p>
                  )}
                </div>

                {/* Investigations & Advice */}
                {investigations.length > 0 && (
                  <div className="text-xs">
                    <div className="font-bold text-slate-800 mb-1">Investigations Advised:</div>
                    <ul className="list-disc pl-5 space-y-0.5">
                      {investigations.map((inv, i) => <li key={i}>{inv}</li>)}
                    </ul>
                  </div>
                )}

                {adviceList.length > 0 && (
                  <div className="text-xs">
                    <div className="font-bold text-slate-800 mb-1">Advice:</div>
                    <ul className="list-disc pl-5 space-y-0.5">
                      {adviceList.map((adv, i) => <li key={i}>{adv}</li>)}
                    </ul>
                  </div>
                )}

                {/* Follow-up & Signature Footer */}
                <div className="flex items-end justify-between border-t border-slate-200 pt-4 text-xs">
                  <div>
                    {wantFollowup && followupDate ? (
                      <div>
                        <span className="font-bold text-slate-800">Next Follow-up:</span> {followupDate}
                        {followupNote && <div className="text-slate-500">{followupNote}</div>}
                      </div>
                    ) : (
                      <div className="text-slate-400">Follow-up as needed</div>
                    )}
                    <div className="mt-1 text-[11px] text-slate-500">
                      Fees: {currency}{totalFee} ({feeStatus.toUpperCase()})
                    </div>
                  </div>
                  <div className="text-right">
                    {currentUser.signature_data ? (
                      <img src={currentUser.signature_data} alt="Doctor Signature" className="ml-auto h-10 object-contain mb-1" />
                    ) : (
                      <div className="h-8" />
                    )}
                    <div className="border-t border-slate-300 pt-1 font-bold text-slate-800">{doctorName}</div>
                    <div className="text-[10px] text-slate-400">Authorized Signature</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
