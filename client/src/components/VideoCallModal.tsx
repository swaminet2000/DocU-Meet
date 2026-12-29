import { useState, useEffect, useRef } from 'react';
import { Video, VideoOff, Mic, MicOff, PhoneOff, ShieldCheck } from 'lucide-react';
import type { Patient } from '../types';
import { PatientAvatar } from './PatientAvatar';

interface Props {
  patient: Patient | null;
  doctorName: string;
  onClose: () => void;
}

export function VideoCallModal({ patient, doctorName, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [seconds, setSeconds] = useState(0);
  const [mediaError, setMediaError] = useState('');

  useEffect(() => {
    if (!patient) return;
    setSeconds(0);
    setMediaError('');

    let active = true;
    navigator.mediaDevices
      ?.getUserMedia({ video: true, audio: true })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      })
      .catch(() => {
        setMediaError('Camera/Mic permission not granted — running in audio/room preview mode.');
      });

    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);

    return () => {
      active = false;
      clearInterval(timer);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [patient]);

  if (!patient) return null;

  const toggleMic = () => {
    const next = !micOn;
    setMicOn(next);
    streamRef.current?.getAudioTracks().forEach((t) => (t.enabled = next));
  };

  const toggleCam = () => {
    const next = !camOn;
    setCamOn(next);
    streamRef.current?.getVideoTracks().forEach((t) => (t.enabled = next));
  };

  const fmtTime = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs">
      <div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 text-white shadow-2xl animate-fade-up">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <div>
              <div className="text-sm font-bold">
                Emergency Online Video Consultation — {patient.full_name} ({patient.patient_code})
              </div>
              <div className="text-[11px] text-slate-400 flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                Encrypted Room • {doctorName} • {fmtTime}
              </div>
            </div>
          </div>
          <span className="rounded-lg bg-rose-500/20 border border-rose-500/40 px-2.5 py-1 text-[11px] font-bold text-rose-300">
            LIVE CALL
          </span>
        </div>

        {/* Video Stage */}
        <div className="relative grid grid-cols-1 sm:grid-cols-12 gap-3 p-4 bg-slate-950 min-h-[340px]">
          {/* Remote Patient Feed (Simulated / Waiting Room) */}
          <div className="sm:col-span-8 relative flex flex-col items-center justify-center rounded-xl bg-gradient-to-br from-[#1f1366] via-slate-900 to-slate-950 border border-slate-800 p-6 text-center">
            <PatientAvatar name={patient.full_name} photoUrl={patient.photo_url} gender={patient.gender} age={patient.age} size="lg" />
            <div className="mt-3 text-sm font-bold text-white">{patient.full_name} (From Home)</div>
            <div className="mt-1 max-w-md text-xs text-slate-300">
              {patient.chief_complaint || 'Emergency Online Consultation'}
            </div>
            <div className="mt-3 flex flex-wrap justify-center gap-2 text-[11px]">
              <span className="rounded-lg bg-white/10 px-2.5 py-1">BP: {patient.vitals_bp || '-'}</span>
              <span className="rounded-lg bg-white/10 px-2.5 py-1">Temp: {patient.vitals_temp || '-'}</span>
              <span className="rounded-lg bg-white/10 px-2.5 py-1">SpO2: {patient.vitals_spo2 || '-'}</span>
            </div>
            {mediaError && <p className="mt-4 text-[11px] text-amber-300">{mediaError}</p>}
          </div>

          {/* Doctor Local Camera */}
          <div className="sm:col-span-4 relative overflow-hidden rounded-xl border border-slate-800 bg-slate-900 flex items-center justify-center min-h-[180px]">
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              className={`h-full w-full object-cover ${!camOn || mediaError ? 'hidden' : ''}`}
            />
            {(!camOn || mediaError) && (
              <div className="text-center p-4">
                <VideoOff className="mx-auto h-8 w-8 text-slate-500 mb-2" />
                <div className="text-xs font-semibold text-slate-400">{doctorName}</div>
                <div className="text-[10px] text-slate-500">Camera Off</div>
              </div>
            )}
            <span className="absolute bottom-2 left-2 rounded bg-slate-950/75 px-2 py-0.5 text-[10px] font-semibold">
              You ({doctorName})
            </span>
          </div>
        </div>

        {/* Controls */}
        <div className="flex items-center justify-center gap-4 border-t border-slate-800 bg-slate-900 px-6 py-4">
          <button
            type="button"
            onClick={toggleMic}
            className={`flex h-11 w-11 items-center justify-center rounded-full transition ${
              micOn ? 'bg-slate-800 text-white hover:bg-slate-700' : 'bg-rose-600 text-white'
            }`}
            title={micOn ? 'Mute Mic' : 'Unmute Mic'}
          >
            {micOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={toggleCam}
            className={`flex h-11 w-11 items-center justify-center rounded-full transition ${
              camOn ? 'bg-slate-800 text-white hover:bg-slate-700' : 'bg-rose-600 text-white'
            }`}
            title={camOn ? 'Turn Camera Off' : 'Turn Camera On'}
          >
            {camOn ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-rose-700 transition"
          >
            <PhoneOff className="h-4 w-4" /> End Call
          </button>
        </div>
      </div>
    </div>
  );
}
