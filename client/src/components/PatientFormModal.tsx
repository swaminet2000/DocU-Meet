import { useState, useEffect, useRef } from 'react';
import { X, AlertCircle, Sparkles, Camera } from 'lucide-react';
import { api } from '../api';
import type { ClinicSettings, Patient, PatientDocument, User } from '../types';
import { PatientAvatar } from './PatientAvatar';
import { M3Select, M3TextArea, M3TextField } from './M3FormControls';

interface Props {
  open: boolean;
  patient: Patient | null;
  doctors: User[];
  settings: ClinicSettings;
  onClose: () => void;
  onSaved: (saved: Patient) => void;
  onViewDoc: (doc: PatientDocument) => void;
}

export function PatientFormModal({ open, patient, doctors, settings, onClose, onSaved }: Props) {
  const isEdit = Boolean(patient);
  const defaultFee = Number(settings.default_consultation_fee || 500);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Quick Info
  const [fullName, setFullName] = useState('');
  const [ageGroup, setAgeGroup] = useState('Adult');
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
  const [photoUrl, setPhotoUrl] = useState('');
  const [pendingPhoto, setPendingPhoto] = useState<File | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  const openCamera = async () => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera is not supported in this browser. Please use Upload Photo.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user' },
        audio: false
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      });
    } catch {
      setError('Unable to access camera. Please allow camera permission or use Upload Photo.');
    }
  };

  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      async (blob) => {
        if (!blob) return;
        const file = new File([blob], `patient-photo-${Date.now()}.jpg`, { type: 'image/jpeg' });
        stopCamera();
        if (isEdit && patient) {
          try {
            const res = await api.uploadPhoto(patient.id, file);
            setPhotoUrl(res.photo_url);
          } catch (err: any) {
            setError(err.message || 'Failed to upload captured photo');
          }
        } else {
          setPendingPhoto(file);
          setPhotoUrl(URL.createObjectURL(file));
        }
      },
      'image/jpeg',
      0.9
    );
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }
    setError('');
    setPendingPhoto(null);
    if (patient) {
      setPhotoUrl(patient.photo_url || '');
      setFullName(patient.full_name || '');
      setAgeGroup(
        patient.age_group ||
          (patient.age !== null && patient.age !== undefined
            ? patient.age <= 2
              ? 'Baby'
              : patient.age <= 12
              ? 'Child'
              : 'Adult'
            : 'Adult')
      );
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
    } else {
      setFullName('');
      setAgeGroup('Adult');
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
      setPhotoUrl('');
      setIssueToken(true);
    }
  }, [open, patient, doctors, defaultFee]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  if (!open) return null;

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
        age: patient?.age ?? null,
        age_group: ageGroup,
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
      onSaved(saved);
    } catch (err: any) {
      setError(err.message || 'Failed to save patient.');
    } finally {
      setSaving(false);
    }
  };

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

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          <div className="space-y-5">
              {/* Patient Photo Camera */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center gap-4">
                  <PatientAvatar name={fullName || 'Patient'} photoUrl={photoUrl} gender={gender} age={ageGroup === 'Baby' ? 1 : ageGroup === 'Child' ? 8 : 30} size="lg" />
                  <div className="flex-1 min-w-[180px]">
                    <div className="text-xs font-bold text-slate-800">Patient Profile Photo</div>
                    <div className="text-[11px] text-slate-500">Shown in circle icons across Dashboard, Patients List & Consult view.</div>
                  </div>
                  <button
                    type="button"
                    onClick={cameraOpen ? stopCamera : openCamera}
                    className="md-btn-outlined inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs"
                  >
                    <Camera className="h-3.5 w-3.5 text-[#2b1d84]" />
                    {cameraOpen ? 'Close Camera' : 'Take Photo'}
                  </button>
                </div>

                {cameraOpen && (
                  <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-slate-900 p-3">
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className="h-48 w-full max-w-xs rounded-lg object-cover bg-black"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={capturePhoto}
                        className="md-btn-filled inline-flex items-center gap-1.5 px-4 py-1.5 text-xs"
                      >
                        <Camera className="h-3.5 w-3.5" /> Capture Photo
                      </button>
                      <button
                        type="button"
                        onClick={stopCamera}
                        className="rounded-xl border border-white/25 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-white/10"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <M3TextField
                  label="Full Name *"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="sm:col-span-2"
                />
                <M3Select label="Age Group" value={ageGroup} onChange={(e) => setAgeGroup(e.target.value)}>
                  <option value="Baby">Baby</option>
                  <option value="Child">Child</option>
                  <option value="Adult">Adult</option>
                </M3Select>
              </div>

              <M3TextField label="Allergies" value={allergies} onChange={(e) => setAllergies(e.target.value)} />

              <M3TextArea
                label="Chief Complaint / Patient Issue"
                rows={3}
                value={chiefComplaint}
                onChange={(e) => setChiefComplaint(e.target.value)}
              />
          </div>
        </form>

        {/* Footer */}
        <div className="flex items-center justify-end border-t border-slate-200 bg-slate-50 px-6 py-3.5">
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
