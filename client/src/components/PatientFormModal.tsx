import { useState, useEffect } from 'react';
import { X, Upload, FileText, Trash2, Video, AlertCircle, Sparkles, Eye, Camera } from 'lucide-react';
import { api } from '../api';
import type { ClinicSettings, Patient, PatientDocument, User } from '../types';
import { PatientAvatar } from './PatientAvatar';
import { M3Select, M3Switch, M3TextArea, M3TextField } from './M3FormControls';

interface Props {
  open: boolean;
  patient: Patient | null;
  doctors: User[];
  settings: ClinicSettings;
  onClose: () => void;
  onSaved: (saved: Patient) => void;
  onViewDoc: (doc: PatientDocument) => void;
}

export function PatientFormModal({ open, patient, doctors, settings, onClose, onSaved, onViewDoc }: Props) {
  const isEdit = Boolean(patient);
  const currency = settings.currency_symbol || '₹';
  const defaultFee = Number(settings.default_consultation_fee || 500);
  const defaultEmgFee = Number(settings.emergency_online_fee || 400);

  const [section, setSection] = useState<'quick' | 'detailed'>('quick');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Quick Info
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState('Male');
  const [phone, setPhone] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [allergies, setAllergies] = useState('');
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [vitalsBp, setVitalsBp] = useState('');
  const [vitalsTemp, setVitalsTemp] = useState('');
  const [vitalsPulse, setVitalsPulse] = useState('');
  const [vitalsSpo2, setVitalsSpo2] = useState('');
  const [vitalsWeight, setVitalsWeight] = useState('');
  const [isEmergencyOnline, setIsEmergencyOnline] = useState(false);
  const [assignedDoctorId, setAssignedDoctorId] = useState<number>(doctors[0]?.id || 1);
  const [issueToken, setIssueToken] = useState(true);

  // Fees
  const [consultationFee, setConsultationFee] = useState(defaultFee);
  const [emergencyFee, setEmergencyFee] = useState(0);
  const [feeStatus, setFeeStatus] = useState<'paid' | 'unpaid' | 'partial'>('unpaid');
  const [amountPaid, setAmountPaid] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('Cash / UPI');

  // Detailed Medical History
  const [pastMedicalHistory, setPastMedicalHistory] = useState('');
  const [chronicConditions, setChronicConditions] = useState('');
  const [surgicalHistory, setSurgicalHistory] = useState('');
  const [familyHistory, setFamilyHistory] = useState('');
  const [currentMedications, setCurrentMedications] = useState('');
  const [lifestyleNotes, setLifestyleNotes] = useState('');

  // Documents & Photo
  const [documents, setDocuments] = useState<PatientDocument[]>([]);
  const [pendingFiles, setPendingFiles] = useState<{ file: File; category: string }[]>([]);
  const [docCategory, setDocCategory] = useState('Lab Report');
  const [photoUrl, setPhotoUrl] = useState('');
  const [pendingPhoto, setPendingPhoto] = useState<File | null>(null);

  useEffect(() => {
    if (!open) return;
    setError('');
    setSection('quick');
    setPendingFiles([]);
    setPendingPhoto(null);
    if (patient) {
      setPhotoUrl(patient.photo_url || '');
      setFullName(patient.full_name || '');
      setAge(patient.age ? String(patient.age) : '');
      setGender(patient.gender || 'Male');
      setPhone(patient.phone || '');
      setBloodGroup(patient.blood_group || '');
      setAllergies(patient.allergies || '');
      setChiefComplaint(patient.chief_complaint || '');
      setVitalsBp(patient.vitals_bp || '');
      setVitalsTemp(patient.vitals_temp || '');
      setVitalsPulse(patient.vitals_pulse || '');
      setVitalsSpo2(patient.vitals_spo2 || '');
      setVitalsWeight(patient.vitals_weight || '');
      setIsEmergencyOnline(Boolean(patient.is_emergency_online));
      setAssignedDoctorId(patient.assigned_doctor_id || doctors[0]?.id || 1);
      setConsultationFee(patient.consultation_fee ?? defaultFee);
      setEmergencyFee(patient.emergency_fee ?? 0);
      setFeeStatus(patient.fee_status || 'unpaid');
      setAmountPaid(patient.amount_paid ?? 0);
      setPaymentMethod(patient.payment_method || 'Cash / UPI');
      setPastMedicalHistory(patient.past_medical_history || '');
      setChronicConditions(patient.chronic_conditions || '');
      setSurgicalHistory(patient.surgical_history || '');
      setFamilyHistory(patient.family_history || '');
      setCurrentMedications(patient.current_medications || '');
      setLifestyleNotes(patient.lifestyle_notes || '');
      setIssueToken(false);
      api.getPatient(patient.id).then((full) => setDocuments(full.documents || [])).catch(() => {});
    } else {
      setFullName('');
      setAge('');
      setGender('Male');
      setPhone('');
      setBloodGroup('');
      setAllergies('');
      setChiefComplaint('');
      setVitalsBp('');
      setVitalsTemp('');
      setVitalsPulse('');
      setVitalsSpo2('');
      setVitalsWeight('');
      setIsEmergencyOnline(false);
      setAssignedDoctorId(doctors[0]?.id || 1);
      setConsultationFee(defaultFee);
      setEmergencyFee(0);
      setFeeStatus('unpaid');
      setAmountPaid(0);
      setPaymentMethod('Cash / UPI');
      setPastMedicalHistory('');
      setChronicConditions('');
      setSurgicalHistory('');
      setFamilyHistory('');
      setCurrentMedications('');
      setLifestyleNotes('');
      setDocuments([]);
      setPhotoUrl('');
      setIssueToken(true);
    }
  }, [open, patient, doctors, defaultFee]);

  if (!open) return null;

  const handleToggleEmergency = (checked: boolean) => {
    setIsEmergencyOnline(checked);
    setEmergencyFee(checked ? defaultEmgFee : 0);
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    if (isEdit && patient) {
      for (const file of files) {
        const uploaded = await api.uploadDocument(patient.id, file, docCategory);
        setDocuments((prev) => [uploaded, ...prev]);
      }
    } else {
      setPendingFiles((prev) => [...prev, ...files.map((f) => ({ file: f, category: docCategory }))]);
    }
    e.target.value = '';
  };

  const handleRemoveDoc = async (docId: number) => {
    await api.deleteDocument(docId);
    setDocuments((prev) => prev.filter((d) => d.id !== docId));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setError('Patient full name is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        full_name: fullName.trim(),
        age: age ? Number(age) : null,
        gender,
        phone,
        blood_group: bloodGroup,
        allergies,
        chief_complaint: chiefComplaint,
        vitals_bp: vitalsBp,
        vitals_temp: vitalsTemp,
        vitals_pulse: vitalsPulse,
        vitals_spo2: vitalsSpo2,
        vitals_weight: vitalsWeight,
        is_emergency_online: isEmergencyOnline,
        assigned_doctor_id: assignedDoctorId,
        consultation_fee: Number(consultationFee),
        emergency_fee: Number(emergencyFee),
        fee_status: feeStatus,
        amount_paid: feeStatus === 'paid' ? Number(consultationFee) + Number(emergencyFee) : Number(amountPaid),
        payment_method: paymentMethod,
        past_medical_history: pastMedicalHistory,
        chronic_conditions: chronicConditions,
        surgical_history: surgicalHistory,
        family_history: familyHistory,
        current_medications: currentMedications,
        lifestyle_notes: lifestyleNotes,
        issue_token: !isEdit && issueToken
      };

      const saved = isEdit && patient
        ? await api.updatePatient(patient.id, { ...payload, refresh_ai: true })
        : await api.createPatient(payload);

      if (!isEdit && pendingPhoto) {
        await api.uploadPhoto(saved.id, pendingPhoto);
      }
      if (!isEdit && pendingFiles.length > 0) {
        for (const item of pendingFiles) {
          await api.uploadDocument(saved.id, item.file, item.category);
        }
      }
      onSaved(saved);
    } catch (err: any) {
      setError(err.message || 'Failed to save patient.');
    } finally {
      setSaving(false);
    }
  };

  const totalFee = Number(consultationFee || 0) + Number(emergencyFee || 0);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl border border-slate-100 animate-fade-up">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {isEdit ? `Edit Patient — ${patient?.patient_code}` : 'Add New Patient'}
            </h2>
            <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
              <Sparkles className="h-3.5 w-3.5 text-teal-600" />
              AI automatically generates a short clinical summary & suggestions from Quick Information.
            </p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 2-Section Tabs */}
        <div className="flex border-b border-slate-200 bg-slate-50 px-6 pt-2 gap-2">
          <button
            type="button"
            onClick={() => setSection('quick')}
            className={`rounded-t-lg px-4 py-2 text-sm font-semibold border-b-2 transition ${
              section === 'quick'
                ? 'border-[#2b1d84] bg-white text-[#2b1d84]'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            1. Quick Information
          </button>
          <button
            type="button"
            onClick={() => setSection('detailed')}
            className={`rounded-t-lg px-4 py-2 text-sm font-semibold border-b-2 transition ${
              section === 'detailed'
                ? 'border-[#2b1d84] bg-white text-[#2b1d84]'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            2. Detailed Information (Vitals, Doctor, Fees & History)
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          {section === 'quick' ? (
            <div className="space-y-5">
              {/* Patient Photo Circle Upload */}
              <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
                <PatientAvatar name={fullName || 'Patient'} photoUrl={photoUrl} gender={gender} age={age ? Number(age) : null} size="lg" />
                <div className="flex-1">
                  <div className="text-xs font-bold text-slate-800">Patient Profile Photo</div>
                  <div className="text-[11px] text-slate-500">Shown in circle icons across Dashboard, Patients List & Consult view.</div>
                </div>
                <label className="md-btn-outlined cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs">
                  <Camera className="h-3.5 w-3.5 text-[#2b1d84]" />
                  {photoUrl ? 'Change Photo' : 'Upload Photo'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (isEdit && patient) {
                        const res = await api.uploadPhoto(patient.id, file);
                        setPhotoUrl(res.photo_url);
                      } else {
                        setPendingPhoto(file);
                        setPhotoUrl(URL.createObjectURL(file));
                      }
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <M3TextField
                  label="Full Name *"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="sm:col-span-2"
                />
                <M3TextField
                  label="Age (Yrs)"
                  type="number"
                  min={0}
                  max={120}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                />
                <M3Select label="Gender" value={gender} onChange={(e) => setGender(e.target.value)}>
                  <option>Male</option>
                  <option>Female</option>
                  <option>Other</option>
                </M3Select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <M3TextField label="Phone Number" value={phone} onChange={(e) => setPhone(e.target.value)} />
                <M3TextField label="Allergies" value={allergies} onChange={(e) => setAllergies(e.target.value)} />
              </div>

              <M3TextArea
                label="Chief Complaint / Patient Issue"
                rows={3}
                value={chiefComplaint}
                onChange={(e) => setChiefComplaint(e.target.value)}
              />
            </div>
          ) : (
            <div className="space-y-4">
              {/* Blood Group & Vitals */}
              <div className="rounded-2xl border border-[#e7e0ec] bg-[#f7f9ff] p-4 space-y-3.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">Blood Group & Vitals</h4>
                <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-6">
                  <M3Select label="Blood Group" value={bloodGroup} onChange={(e) => setBloodGroup(e.target.value)}>
                    <option value="">Select</option>
                    {['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'].map((bg) => (
                      <option key={bg} value={bg}>{bg}</option>
                    ))}
                  </M3Select>
                  <M3TextField label="BP (mmHg)" value={vitalsBp} onChange={(e) => setVitalsBp(e.target.value)} />
                  <M3TextField label="Temp" value={vitalsTemp} onChange={(e) => setVitalsTemp(e.target.value)} />
                  <M3TextField label="Pulse" value={vitalsPulse} onChange={(e) => setVitalsPulse(e.target.value)} />
                  <M3TextField label="SpO2" value={vitalsSpo2} onChange={(e) => setVitalsSpo2(e.target.value)} />
                  <M3TextField label="Weight" value={vitalsWeight} onChange={(e) => setVitalsWeight(e.target.value)} />
                </div>
              </div>

              {/* Assigned Doctor & Fees */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-[#e7e0ec] p-4 space-y-3.5">
                  <M3Select
                    label="Assigned Doctor"
                    value={assignedDoctorId}
                    onChange={(e) => setAssignedDoctorId(Number(e.target.value))}
                  >
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>{d.name} ({d.specialty})</option>
                    ))}
                  </M3Select>

                  <M3Switch
                    checked={isEmergencyOnline}
                    onChange={handleToggleEmergency}
                    label="Emergency Online Consult"
                    description={`Adds emergency fee (+${currency}${defaultEmgFee}) & prioritizes queue.`}
                  />

                  {!isEdit && (
                    <M3Switch
                      checked={issueToken}
                      onChange={setIssueToken}
                      label="Auto-Issue Queue Token"
                      description="Adds patient to today's live token queue on save."
                    />
                  )}
                </div>

                {/* Fees */}
                <div className="rounded-2xl border border-[#e7e0ec] p-4 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">Fees & Payment</h4>
                    <span className="text-sm font-bold text-[#2b1d84]">Total: {currency}{totalFee}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <M3TextField
                      label={`Consult Fee (${currency})`}
                      type="number"
                      value={consultationFee}
                      onChange={(e) => setConsultationFee(Number(e.target.value))}
                    />
                    <M3TextField
                      label={`Emergency Fee (${currency})`}
                      type="number"
                      value={emergencyFee}
                      onChange={(e) => setEmergencyFee(Number(e.target.value))}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <M3Select
                      label="Payment Status"
                      value={feeStatus}
                      onChange={(e) => setFeeStatus(e.target.value as 'paid' | 'unpaid' | 'partial')}
                    >
                      <option value="unpaid">Unpaid</option>
                      <option value="paid">Paid</option>
                      <option value="partial">Partial</option>
                    </M3Select>
                    <M3TextField
                      label="Payment Method"
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <M3TextArea label="Chronic Conditions" rows={2} value={chronicConditions} onChange={(e) => setChronicConditions(e.target.value)} />
                <M3TextArea label="Current Medications" rows={2} value={currentMedications} onChange={(e) => setCurrentMedications(e.target.value)} />
                <M3TextArea label="Past Medical History" rows={2} value={pastMedicalHistory} onChange={(e) => setPastMedicalHistory(e.target.value)} />
                <M3TextArea label="Surgical History" rows={2} value={surgicalHistory} onChange={(e) => setSurgicalHistory(e.target.value)} />
                <M3TextArea label="Family History" rows={2} value={familyHistory} onChange={(e) => setFamilyHistory(e.target.value)} />
                <M3TextArea label="Lifestyle & Notes" rows={2} value={lifestyleNotes} onChange={(e) => setLifestyleNotes(e.target.value)} />
              </div>

              {/* Document Upload Section */}
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-800">Upload Medical Documents</h4>
                    <p className="text-xs text-slate-500">Lab reports, X-rays, scans, or previous prescriptions (Doctor can view in popup).</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={docCategory}
                      onChange={(e) => setDocCategory(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option>Lab Report</option>
                      <option>Scan / X-Ray</option>
                      <option>Prescription</option>
                      <option>Referral</option>
                      <option>Other</option>
                    </select>
                    <label className="md-btn-filled inline-flex cursor-pointer items-center gap-1.5 px-4 py-1.5 text-xs">
                      <Upload className="h-3.5 w-3.5" />
                      Upload File
                      <input type="file" multiple className="hidden" onChange={handleFileSelect} />
                    </label>
                  </div>
                </div>

                {documents.length === 0 && pendingFiles.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">No documents attached yet.</p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {documents.map((doc) => (
                      <div key={doc.id} className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="h-4 w-4 text-teal-600 shrink-0" />
                          <div className="truncate">
                            <p className="truncate text-xs font-medium text-slate-800">{doc.original_name}</p>
                            <p className="text-[10px] text-slate-500">{doc.category}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button type="button" onClick={() => onViewDoc(doc)} className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-teal-700" title="View in popup">
                            <Eye className="h-4 w-4" />
                          </button>
                          <button type="button" onClick={() => handleRemoveDoc(doc.id)} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" title="Delete">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                    {pendingFiles.map((item, idx) => (
                      <div key={idx} className="flex items-center justify-between rounded-lg border border-teal-200 bg-teal-50/40 px-3 py-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="h-4 w-4 text-teal-600 shrink-0" />
                          <div className="truncate">
                            <p className="truncate text-xs font-medium text-slate-800">{item.file.name}</p>
                            <p className="text-[10px] text-teal-700">{item.category} (queued)</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPendingFiles((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </form>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <div className="text-xs text-slate-500">
            {section === 'quick' ? 'Tip: Switch to tab 2 for Medical History & Document Uploads.' : 'All changes save directly to the live SQLite database.'}
          </div>
          <div className="flex items-center gap-2.5">
            <button type="button" onClick={onClose} className="md-btn-outlined px-5 py-2 text-sm">
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSubmit}
              className="md-btn-filled px-6 py-2 text-sm disabled:opacity-50"
            >
              {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Save Patient'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
