import { useState, useEffect, useRef } from 'react';
import {
  Stethoscope,
  HeartPulse,
  AlertCircle,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck
} from 'lucide-react';
import { api, setAuthToken } from '../api';
import type { User } from '../types';
import { M3TextField } from './M3FormControls';

interface Props {
  onAuthenticated: (user: User) => void;
}

export function LoginPage({ onAuthenticated }: Props) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreedTerms, setAgreedTerms] = useState(true);
  const [role, setRole] = useState<'doctor' | 'health_worker' | ''>('');
  const [specialty, setSpecialty] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [slideIdx, setSlideIdx] = useState(0);

  const orbitRef = useRef<HTMLDivElement | null>(null);
  const portraitRef = useRef<HTMLDivElement | null>(null);

  // Live JS animation loop for rotating dashed orbit & gentle portrait float
  useEffect(() => {
    let rafId = 0;
    const start = performance.now();
    const animate = (now: number) => {
      const elapsed = (now - start) / 1000;
      if (orbitRef.current) {
        orbitRef.current.style.transform = `rotate(${(elapsed * 12) % 360}deg)`;
      }
      if (portraitRef.current) {
        const scale = 1 + Math.sin(elapsed * 1.2) * 0.012;
        portraitRef.current.style.transform = `scale(${scale})`;
      }
      rafId = requestAnimationFrame(animate);
    };
    rafId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const slides = [
    'Deliver quality health care where there is no doctor',
    'Smart AI triage, split-screen diagnosis & instant Rx automations',
    'Seamless token queue, appointments & PDF doctor transfers'
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!agreedTerms) {
      setError('Please agree to the Terms & Conditions and Privacy Policy.');
      return;
    }

    if (mode === 'register' && !role) {
      setError('Please select your role: Doctor or Health Worker.');
      return;
    }

    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.register({
              name,
              email,
              password,
              role: role as 'doctor' | 'health_worker',
              specialty
            });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const quickDemoLogin = async (demoEmail: string) => {
    setError('');
    setLoading(true);
    try {
      const res = await api.login(demoEmail, 'password123');
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: any) {
      setError(err.message || 'Demo login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#f2f7ff] overflow-hidden">
      {/* LEFT PANEL: Deep Indigo matching doctor-hero.jpg with Diagonal Edge */}
      <div
        className="relative flex flex-col justify-between bg-[#271a84] text-white px-8 py-8 lg:pr-16 lg:w-[48%] lg:min-h-screen"
        style={{
          clipPath: 'polygon(0 0, 100% 0, 92% 100%, 0% 100%)'
        }}
      >
        {/* Subtle dot grid top-left */}
        <div
          className="pointer-events-none absolute top-6 left-6 h-24 w-24 opacity-25"
          style={{
            backgroundImage: 'radial-gradient(#ffffff 1.5px, transparent 1.5px)',
            backgroundSize: '12px 12px'
          }}
        />

        {/* Brand Badge */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/25 bg-white/10 text-sm font-extrabold tracking-wider">
            DM
          </div>
          <div>
            <div className="text-sm font-bold tracking-wide">DocU Meet</div>
            <div className="text-[11px] text-indigo-200">Clinic & Consultation Suite</div>
          </div>
        </div>

        {/* Center Circular Doctor Portrait & Live JS Animated Rings */}
        <div className="relative z-10 my-6 flex flex-col items-center justify-center text-center w-full">
          <div className="relative flex items-center justify-center h-[320px] w-[320px] sm:h-[340px] sm:w-[340px]">
            {/* Live JS Rotating Outer Dashed Ring + Orbital Pulse Dots */}
            <div
              ref={orbitRef}
              className="pointer-events-none absolute inset-0 rounded-full border border-dashed border-white/30"
            >
              <span
                className="absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-500 ring-4 ring-rose-500/25"
                style={{ left: '93.30%', top: '25%' }}
              />
              <span
                className="absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-400 ring-4 ring-emerald-400/25"
                style={{ left: '14.64%', top: '85.36%' }}
              />
            </div>

            {/* Real Doctor Portrait seamlessly centered & clipped to the purple ring */}
            <div
              ref={portraitRef}
              className="relative h-[250px] w-[250px] sm:h-[268px] sm:w-[268px] overflow-hidden rounded-full"
            >
              <img
                src="/doctor-hero.jpg"
                alt="DocU Meet Doctor"
                className="pointer-events-none absolute max-w-none select-none"
                style={{
                  width: '150.74%',
                  height: '134.12%',
                  left: '-17.51%',
                  top: '-22.94%'
                }}
              />
            </div>
          </div>

          <h2 key={slideIdx} className="animate-fade-up mt-8 max-w-sm text-lg sm:text-xl font-bold leading-snug text-white">
            {slides[slideIdx]}
          </h2>

          {/* Carousel dots */}
          <div className="mt-5 flex items-center gap-2">
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setSlideIdx(i)}
                className={`h-1.5 rounded-full transition-all ${
                  slideIdx === i ? 'w-7 bg-white' : 'w-2 bg-white/40 hover:bg-white/70'
                }`}
                aria-label={`Slide ${i + 1}`}
              />
            ))}
          </div>
        </div>

        {/* Footer Copyright */}
        <div className="relative z-10 text-center text-[11px] text-indigo-200/80">
          © {new Date().getFullYear()} DocU Meet Clinic Platform. All rights reserved.
        </div>
      </div>

      {/* RIGHT PANEL: Clean Centered Login / Register Card */}
      <div className="flex flex-1 items-center justify-center bg-gradient-to-br from-[#f2f7ff] via-[#eef3ff] to-[#e6eeff] px-6 py-10">
        <div className="animate-fade-up w-full max-w-md rounded-2xl bg-white p-8 shadow-[0_14px_45px_rgba(30,41,59,0.08)] border border-slate-100">
          <div className="flex items-center justify-between mb-1">
            <h1 className="text-xl font-bold text-[#2b1d84]">
              {mode === 'login' ? 'Login' : 'First-Time Register'}
            </h1>
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'login' ? 'register' : 'login');
                setError('');
              }}
              className="text-xs font-semibold text-[#2b1d84] hover:underline"
            >
              {mode === 'login' ? 'New user? Register' : 'Already registered? Login'}
            </button>
          </div>
          <p className="text-xs text-slate-500 mb-6 leading-relaxed">
            {mode === 'login'
              ? 'Login with your provided email and password to access DocU Meet.'
              : 'Select your clinic role (Doctor or Health Worker) to create your account.'}
          </p>

          {error && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Select Your Role *
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setRole('doctor')}
                      className={`flex flex-col items-center gap-1 rounded-xl border-2 p-3 text-center transition ${
                        role === 'doctor'
                          ? 'border-[#2b1d84] bg-indigo-50/70 text-[#2b1d84]'
                          : 'border-slate-200 bg-slate-50/50 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      <Stethoscope className={`h-5 w-5 ${role === 'doctor' ? 'text-[#2b1d84]' : 'text-slate-400'}`} />
                      <span className="text-xs font-bold">Doctor</span>
                      <span className="text-[10px] text-slate-500">Diagnose, Rx, PDF</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setRole('health_worker')}
                      className={`flex flex-col items-center gap-1 rounded-xl border-2 p-3 text-center transition ${
                        role === 'health_worker'
                          ? 'border-[#2b1d84] bg-indigo-50/70 text-[#2b1d84]'
                          : 'border-slate-200 bg-slate-50/50 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      <HeartPulse className={`h-5 w-5 ${role === 'health_worker' ? 'text-[#2b1d84]' : 'text-slate-400'}`} />
                      <span className="text-xs font-bold">Health Worker</span>
                      <span className="text-[10px] text-slate-500">Intake, Tokens, Appts</span>
                    </button>
                  </div>
                </div>

                <M3TextField
                  label="Full Name *"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />

                {role === 'doctor' && (
                  <M3TextField
                    label="Specialty"
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                  />
                )}
              </>
            )}

            <div className="space-y-1">
              <M3TextField
                label="Email / Username *"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              {mode === 'login' && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setError('Use demo email: aarav@documeet.clinic or register a new account.')}
                    className="text-[11px] text-slate-400 underline hover:text-[#2b1d84]"
                  >
                    Forgot username ?
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-1">
              <M3TextField
                label="Password *"
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="[&_input]:pr-10"
                trailingIcon={
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="text-slate-400 hover:text-slate-700"
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                }
              />
              {mode === 'login' && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setError('Demo account password is: password123')}
                    className="text-[11px] text-slate-400 underline hover:text-[#2b1d84]"
                  >
                    Forgot password ?
                  </button>
                </div>
              )}
            </div>

            <label className="flex items-start gap-2.5 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={agreedTerms}
                onChange={(e) => setAgreedTerms(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-emerald-500"
              />
              <span className="text-xs text-slate-600">
                Agree to <span className="text-[#2b1d84] underline">Terms & Conditions</span> and{' '}
                <span className="text-[#2b1d84] underline">Privacy Policy</span>
              </span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary flex w-full items-center justify-between rounded-lg px-5 py-3 text-sm font-semibold text-white shadow-sm disabled:opacity-50"
            >
              <span className="mx-auto flex items-center gap-2">
                {loading
                  ? 'Please wait...'
                  : mode === 'login'
                  ? 'Login'
                  : 'Create Account'}
              </span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </button>
          </form>

          {/* Quick Demo Accounts */}
          {mode === 'login' && (
            <div className="mt-5 pt-4 border-t border-slate-100">
              <p className="text-[11px] font-semibold text-slate-500 mb-2 flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-[#2b1d84]" /> Quick Demo Access (Password: password123)
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => quickDemoLogin('pankaj@documeet.clinic')}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-left hover:border-[#2b1d84] hover:bg-indigo-50/40"
                >
                  <div className="text-xs font-bold text-slate-800">Dr. Pankaj Suralkar</div>
                  <div className="text-[10px] text-[#2b1d84] font-semibold">Doctor • Owner</div>
                </button>
                <button
                  type="button"
                  onClick={() => quickDemoLogin('ananya@documeet.clinic')}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-left hover:border-[#2b1d84] hover:bg-indigo-50/40"
                >
                  <div className="text-xs font-bold text-slate-800">Ananya Sharma</div>
                  <div className="text-[10px] text-emerald-700 font-semibold">Health Worker</div>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
