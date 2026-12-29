import { useState } from 'react';
import { X, FileDown } from 'lucide-react';
import { exportPatientTransferPDF } from '../utils/pdfExport';
import type { Patient } from '../types';
import { M3TextArea, M3TextField } from './M3FormControls';

interface Props {
  patient: Patient | null;
  referringDoctor: string;
  currencySymbol: string;
  onClose: () => void;
}

export function TransferPdfModal({ patient, referringDoctor, currencySymbol, onClose }: Props) {
  const [recipientDoctor, setRecipientDoctor] = useState('');
  const [recipientClinic, setRecipientClinic] = useState('');
  const [transferReason, setTransferReason] = useState('Specialist opinion & further management');

  if (!patient) return null;

  const handleDownload = (e: React.FormEvent) => {
    e.preventDefault();
    exportPatientTransferPDF(patient, {
      recipientDoctor,
      recipientClinic,
      transferReason,
      referringDoctor,
      currencySymbol
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-slate-100 animate-fade-up">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-slate-900">Transfer Patient Details (PDF)</h3>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="text-xs text-slate-500 mb-4">
          Generates a complete clinical PDF for <span className="font-semibold text-slate-800">{patient.full_name} ({patient.patient_code})</span> including Quick Info, Vitals, Medical History, Diagnosis, Rx & Billing.
        </p>
        <form onSubmit={handleDownload} className="space-y-4 pt-1">
          <M3TextField
            label="Receiving Doctor Name *"
            required
            value={recipientDoctor}
            onChange={(e) => setRecipientDoctor(e.target.value)}
          />
          <M3TextField
            label="Receiving Clinic / Hospital"
            value={recipientClinic}
            onChange={(e) => setRecipientClinic(e.target.value)}
          />
          <M3TextArea
            label="Reason for Transfer"
            rows={2}
            value={transferReason}
            onChange={(e) => setTransferReason(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="md-btn-outlined px-4 py-2 text-xs">
              Cancel
            </button>
            <button type="submit" className="md-btn-filled inline-flex items-center gap-1.5 px-5 py-2 text-xs">
              <FileDown className="h-4 w-4" />
              Download Transfer PDF
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
