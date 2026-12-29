import { useState } from 'react';
import { X, ShieldCheck, Save } from 'lucide-react';
import { api } from '../api';
import type { ClinicSettings, User } from '../types';
import { M3Switch, M3TextField } from './M3FormControls';

interface Props {
  open: boolean;
  settings: ClinicSettings;
  currentUser: User;
  onClose: () => void;
  onSaved: (updated: ClinicSettings) => void;
}

export function SettingsModal({ open, settings, currentUser, onClose, onSaved }: Props) {
  const [hwCanDelete, setHwCanDelete] = useState(settings.hw_can_delete_patient === 'true');
  const [consultFee, setConsultFee] = useState(settings.default_consultation_fee || '500');
  const [emergencyFee, setEmergencyFee] = useState(settings.emergency_online_fee || '400');
  const [currency, setCurrency] = useState(settings.currency_symbol || '₹');
  const [clinicName, setClinicName] = useState(settings.clinic_name || 'DocU Meet Clinic');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const isDoctor = currentUser.role === 'doctor';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const updated = await api.updateSettings({
        hw_can_delete_patient: hwCanDelete ? 'true' : 'false',
        default_consultation_fee: consultFee,
        emergency_online_fee: emergencyFee,
        currency_symbol: currency,
        clinic_name: clinicName
      });
      onSaved(updated);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl border border-slate-100 animate-fade-up">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-teal-600" />
            <h3 className="text-base font-bold text-slate-900">Clinic Settings & Permissions</h3>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        {!isDoctor && (
          <div className="mb-4 rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800">
            You are viewing as a <strong>Health Worker</strong>. Only a Doctor / Owner can modify clinic permissions and fee settings.
          </div>
        )}
        {error && <div className="mb-3 rounded-lg bg-red-50 p-3 text-xs text-red-700">{error}</div>}

        <form onSubmit={handleSave} className="space-y-4">
          <M3Switch
            checked={hwCanDelete}
            disabled={!isDoctor}
            onChange={setHwCanDelete}
            label="Allow Health Workers to Delete Patients"
            description="When off, Health Workers can add and edit patients, but only Doctors can delete records."
          />

          <div className="grid grid-cols-2 gap-3.5 pt-1">
            <M3TextField
              label="Default Consultation Fee"
              type="number"
              disabled={!isDoctor}
              value={consultFee}
              onChange={(e) => setConsultFee(e.target.value)}
            />
            <M3TextField
              label="Emergency Online Add-on Fee"
              type="number"
              disabled={!isDoctor}
              value={emergencyFee}
              onChange={(e) => setEmergencyFee(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <M3TextField
              label="Currency Symbol"
              disabled={!isDoctor}
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
            />
            <M3TextField
              label="Clinic Display Name"
              disabled={!isDoctor}
              value={clinicName}
              onChange={(e) => setClinicName(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="md-btn-outlined px-4 py-2 text-xs">
              Close
            </button>
            {isDoctor && (
              <button type="submit" disabled={saving} className="md-btn-filled inline-flex items-center gap-1.5 px-5 py-2 text-xs">
                <Save className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save Settings'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
