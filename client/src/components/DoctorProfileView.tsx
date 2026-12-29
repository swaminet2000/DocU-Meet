import { useState, useRef, useEffect } from 'react';
import { User as UserIcon, Info, Camera, CheckCircle2, AlertCircle, Upload } from 'lucide-react';
import { api } from '../api';
import type { User } from '../types';
import { M3Select, M3TextArea, M3TextField } from './M3FormControls';
import { PatientAvatar } from './PatientAvatar';

interface Props {
  user: User;
  onUpdated: (updated: User) => void;
  onCancel: () => void;
}

export function DoctorProfileView({ user, onUpdated, onCancel }: Props) {
  const cleanName = user.name.replace(/^Dr\.\s+/i, '').trim();
  const parts = cleanName.split(/\s+/);

  const [firstName, setFirstName] = useState(user.first_name || parts[0] || '');
  const [middleName, setMiddleName] = useState(user.middle_name || (parts.length > 2 ? parts[1] : ''));
  const [lastName, setLastName] = useState(user.last_name || (parts.length > 1 ? parts[parts.length - 1] : ''));
  const [dob, setDob] = useState(user.dob || '1986-05-14');
  const [gender, setGender] = useState(user.gender || 'Male');
  const [phone, setPhone] = useState(user.phone || '9876543210');
  const [whatsapp, setWhatsapp] = useState(user.whatsapp || '9876543210');
  const [photoUrl, setPhotoUrl] = useState(user.photo_url || '');

  const [degree, setDegree] = useState(user.degree || 'MBBS, MD');
  const [regNumber, setRegNumber] = useState(user.registration_number || 'MMC-2016-0989');
  const [specialization, setSpecialization] = useState(user.specialty || 'General Physician');
  const [workExp, setWorkExp] = useState(user.work_experience || '12');
  const [researchExp, setResearchExp] = useState(user.research_experience || '4');
  const [workExpDetails, setWorkExpDetails] = useState(
    user.work_experience_details ||
      `${user.name} is an experienced clinician dedicated to evidence-based patient care, clinical diagnostics, and preventive medicine.`
  );

  const [email, setEmail] = useState(user.email || '');
  const [password, setPassword] = useState('');
  const [repeatPassword, setRepeatPassword] = useState('');

  const [sigTab, setSigTab] = useState<'draw' | 'generate' | 'upload'>('draw');
  const [signatureData, setSignatureData] = useState(user.signature_data || '');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    if (sigTab === 'draw' && canvasRef.current && signatureData && signatureData.startsWith('data:image')) {
      const ctx = canvasRef.current.getContext('2d');
      const img = new Image();
      img.onload = () => {
        if (!ctx || !canvasRef.current) return;
        ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
        ctx.drawImage(img, 0, 0);
      };
      img.src = signatureData;
    }
  }, [sigTab]);

  const startDraw = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.strokeStyle = '#2b1d84';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
    drawingRef.current = true;
  };

  const onDraw = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const rect = canvasRef.current.getBoundingClientRect();
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.stroke();
  };

  const endDraw = () => {
    if (!drawingRef.current || !canvasRef.current) return;
    drawingRef.current = false;
    setSignatureData(canvasRef.current.toDataURL('image/png'));
  };

  const clearSignature = () => {
    setSignatureData('');
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
  };

  const generateSignature = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 360;
    canvas.height = 110;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#2b1d84';
      ctx.font = 'italic 34px Georgia, serif';
      ctx.fillText(`Dr. ${firstName} ${lastName}`.trim(), 24, 68);
      setSignatureData(canvas.toDataURL('image/png'));
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const res = await api.uploadUserPhoto(user.id, file);
    setPhotoUrl(res.photo_url);
    e.target.value = '';
  };

  const handleSignatureUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setSignatureData(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSavedMsg('');
    if (password && password !== repeatPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSaving(true);
    try {
      const updated = await api.updateUserProfile(user.id, {
        first_name: firstName,
        middle_name: middleName,
        last_name: lastName,
        dob,
        gender,
        phone,
        whatsapp,
        photo_url: photoUrl,
        degree,
        registration_number: regNumber,
        specialty: specialization,
        work_experience: workExp,
        research_experience: researchExp,
        work_experience_details: workExpDetails,
        email,
        signature_data: signatureData,
        ...(password ? { password } : {})
      });
      setPassword('');
      setRepeatPassword('');
      setSavedMsg('Profile saved to database');
      onUpdated(updated);
      setTimeout(() => setSavedMsg(''), 3000);
    } catch (err: any) {
      setError(err.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="md-card p-6 space-y-6 animate-fade-up">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-[#2b1d84]">
            <UserIcon className="h-5 w-5" />
          </div>
          <h2 className="text-base font-bold text-slate-900">Profile Details</h2>
          <Info className="h-4 w-4 text-slate-400" />
        </div>
        {savedMsg && (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="h-4 w-4" /> {savedMsg}
          </span>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          <AlertCircle className="h-4 w-4" /> {error}
        </div>
      )}

      {/* Personal Information */}
      <div className="space-y-4">
        <h3 className="text-sm font-bold text-slate-900">Personal Information</h3>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
          {/* Left Photo Card */}
          <div className="lg:col-span-2 flex flex-col items-center justify-center rounded-lg border border-[#dce3f0] bg-[#f7f9ff] p-4 relative">
            <PatientAvatar
              name={`Dr. ${firstName} ${lastName}`}
              photoUrl={photoUrl}
              gender={gender}
              age={40}
              size="lg"
            />
            <label
              className="mt-3 inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-[#2b1d84] hover:underline"
              title="Upload Doctor Photo"
            >
              <Camera className="h-3.5 w-3.5" /> Change Photo
              <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
            </label>
          </div>

          {/* Right Personal Fields */}
          <div className="lg:col-span-10 space-y-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <M3TextField label="First Name *" required value={firstName} onChange={(e) => setFirstName(e.target.value)} />
              <M3TextField label="Middle Name" value={middleName} onChange={(e) => setMiddleName(e.target.value)} />
              <M3TextField label="Last Name *" required value={lastName} onChange={(e) => setLastName(e.target.value)} />
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <M3TextField label="Date of Birth *" type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
              <M3TextField label="Phone No. (+91)" value={phone} onChange={(e) => setPhone(e.target.value)} />
              <M3TextField label="WhatsApp No. (+91)" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} />
            </div>

            <div className="flex items-center gap-6 pt-1 text-xs">
              <span className="font-semibold text-slate-600">Gender</span>
              {['Male', 'Female', 'Other'].map((g) => (
                <label key={g} className="flex items-center gap-1.5 cursor-pointer font-medium text-slate-800">
                  <input
                    type="radio"
                    name="doc-gender"
                    checked={gender === g}
                    onChange={() => setGender(g)}
                    className="accent-emerald-600"
                  />
                  {g}
                </label>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Professional Information */}
      <div className="space-y-4 border-t border-slate-100 pt-5">
        <h3 className="text-sm font-bold text-slate-900">Professional Information</h3>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          <M3Select label="Degree holding *" value={degree} onChange={(e) => setDegree(e.target.value)}>
            <option>MBBS</option>
            <option>MBBS, MD</option>
            <option>MBBS, MS</option>
            <option>BDS / MDS</option>
            <option>BAMS</option>
            <option>BHMS</option>
          </M3Select>
          <M3TextField label="Registration Number *" value={regNumber} onChange={(e) => setRegNumber(e.target.value)} />
          <M3Select label="Specialization *" value={specialization} onChange={(e) => setSpecialization(e.target.value)}>
            <option>General Physician & Clinic Owner</option>
            <option>General Physician</option>
            <option>Internal Medicine & Pediatrics</option>
            <option>Orthopedics & Emergency</option>
            <option>Cardiology</option>
            <option>Dermatology</option>
            <option>Senior Health Worker</option>
          </M3Select>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <M3TextField label="Work Experience (Years) *" value={workExp} onChange={(e) => setWorkExp(e.target.value)} />
          <M3TextField label="Research Experience (Years)" value={researchExp} onChange={(e) => setResearchExp(e.target.value)} />
        </div>

        <M3TextArea
          label="Work Experience Details *"
          rows={3}
          value={workExpDetails}
          onChange={(e) => setWorkExpDetails(e.target.value)}
        />
      </div>

      {/* User Details */}
      <div className="space-y-4 border-t border-slate-100 pt-5">
        <h3 className="text-sm font-bold text-slate-900">User details</h3>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          <M3TextField label="User ID / Email *" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <M3TextField label="New Password (optional)" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <M3TextField label="Repeat Password" type="password" value={repeatPassword} onChange={(e) => setRepeatPassword(e.target.value)} />
        </div>
      </div>

      {/* Add Signature */}
      <div className="space-y-4 border-t border-slate-100 pt-5">
        <h3 className="text-sm font-bold text-slate-900">Add Signature</h3>

        <div className="flex items-center gap-6 border-b border-slate-200 text-xs font-semibold">
          {[
            { id: 'draw', label: 'Draw' },
            { id: 'generate', label: 'Generate' },
            { id: 'upload', label: 'Upload Signature' }
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setSigTab(t.id as 'draw' | 'generate' | 'upload');
                if (t.id === 'generate') generateSignature();
              }}
              className={`pb-2.5 border-b-2 transition ${
                sigTab === t.id
                  ? 'border-[#2b1d84] text-[#2b1d84]'
                  : 'border-transparent text-slate-400 hover:text-slate-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-12 items-center">
          <div className="sm:col-span-5 rounded-lg border border-[#dce3f0] bg-white p-2 flex items-center justify-center min-h-[120px]">
            {sigTab === 'draw' ? (
              <canvas
                ref={canvasRef}
                width={340}
                height={110}
                onMouseDown={startDraw}
                onMouseMove={onDraw}
                onMouseUp={endDraw}
                onMouseLeave={endDraw}
                className="cursor-crosshair w-full h-[110px] rounded bg-slate-50/40"
              />
            ) : signatureData ? (
              <img src={signatureData} alt="Doctor Signature" className="max-h-[100px] object-contain" />
            ) : sigTab === 'upload' ? (
              <label className="cursor-pointer inline-flex items-center gap-2 text-xs font-semibold text-[#2b1d84]">
                <Upload className="h-4 w-4" /> Click to upload signature image
                <input type="file" accept="image/*" className="hidden" onChange={handleSignatureUpload} />
              </label>
            ) : (
              <span className="text-xs text-slate-400">Signature generated</span>
            )}
          </div>

          <div className="sm:col-span-7 space-y-2 text-xs">
            <button
              type="button"
              onClick={clearSignature}
              className="font-semibold text-slate-700 hover:text-rose-600"
            >
              Clear Sign
            </button>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              By signing this document with an electronic signature, I agree that such signature will be as valid as
              handwritten signatures to the extent allowed by local law.
            </p>
          </div>
        </div>
      </div>

      {/* Footer Buttons */}
      <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-4">
        <button type="button" onClick={onCancel} className="md-btn-outlined px-5 py-2 text-xs">
          Cancel
        </button>
        <button type="submit" disabled={saving} className="md-btn-filled px-6 py-2 text-xs disabled:opacity-50">
          {saving ? 'Saving...' : 'Modify'}
        </button>
      </div>
    </form>
  );
}
