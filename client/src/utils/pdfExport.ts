import { jsPDF } from 'jspdf';
import type { Patient } from '../types';

export function exportPatientTransferPDF(
  patient: Patient,
  options: {
    recipientDoctor: string;
    recipientClinic: string;
    transferReason: string;
    referringDoctor: string;
    currencySymbol: string;
  }
) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 44;

  const addSectionHeader = (title: string) => {
    if (y > 740) {
      doc.addPage();
      y = 44;
    }
    doc.setFillColor(240, 253, 250);
    doc.rect(36, y - 14, pageWidth - 72, 20, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 118, 110);
    doc.text(title, 42, y);
    y += 18;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
  };

  const addLine = (label: string, value: string) => {
    if (!value) return;
    if (y > 760) {
      doc.addPage();
      y = 44;
    }
    doc.setFont('helvetica', 'bold');
    doc.text(`${label}:`, 42, y);
    doc.setFont('helvetica', 'normal');
    const lines = doc.splitTextToSize(value, pageWidth - 190);
    doc.text(lines, 160, y);
    y += Math.max(15, lines.length * 13);
  };

  // Header
  doc.setFillColor(15, 118, 110);
  doc.rect(0, 0, pageWidth, 68, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('DocU Meet — Patient Clinical Transfer Summary', 40, 34);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Generated: ${new Date().toLocaleString()}   |   Patient ID: ${patient.patient_code}`, 40, 52);

  y = 92;
  doc.setTextColor(30, 41, 59);

  addSectionHeader('TRANSFER DETAILS');
  addLine('Referring Doctor', options.referringDoctor || patient.doctor_name || 'Clinic Doctor');
  addLine('Transferred To', options.recipientDoctor || 'Receiving Specialist');
  addLine('Receiving Clinic', options.recipientClinic || 'External / Partner Clinic');
  addLine('Transfer Reason', options.transferReason || 'Specialist evaluation & continuity of care');
  y += 6;

  addSectionHeader('QUICK INFORMATION & VITALS');
  addLine('Patient Name', `${patient.full_name} (${patient.age ?? 'N/A'} yrs, ${patient.gender})`);
  addLine('Phone / Blood Grp', `${patient.phone || 'N/A'}  |  Blood Group: ${patient.blood_group || 'N/A'}`);
  addLine('Allergies', patient.allergies || 'None reported');
  addLine('Chief Complaint', patient.chief_complaint || 'N/A');
  addLine(
    'Vitals',
    `BP: ${patient.vitals_bp || '-'} | Temp: ${patient.vitals_temp || '-'} | Pulse: ${patient.vitals_pulse || '-'} | SpO2: ${patient.vitals_spo2 || '-'} | Wt: ${patient.vitals_weight || '-'}`
  );
  if (patient.is_emergency_online) {
    addLine('Consult Mode', `Emergency Online Consultation (${patient.online_meet_link})`);
  }
  y += 6;

  addSectionHeader('DETAILED MEDICAL HISTORY');
  addLine('Chronic Conditions', patient.chronic_conditions || 'None');
  addLine('Past Medical Hx', patient.past_medical_history || 'None');
  addLine('Surgical History', patient.surgical_history || 'None');
  addLine('Family History', patient.family_history || 'None');
  addLine('Current Meds', patient.current_medications || 'None');
  addLine('Lifestyle Notes', patient.lifestyle_notes || 'None');
  y += 6;

  addSectionHeader('CLINICAL ASSESSMENT, AI SUMMARY & PRESCRIPTION');
  addLine('AI Quick Summary', patient.ai_summary || 'N/A');
  addLine('Diagnosis', patient.diagnosis || 'Pending');
  addLine('Prescription (Rx)', patient.prescription || 'None issued');
  addLine('Doctor Notes', patient.doctor_notes || 'None');
  y += 6;

  addSectionHeader('FEES & FOLLOW-UP');
  const totalFee = (patient.consultation_fee || 0) + (patient.emergency_fee || 0);
  addLine(
    'Billing Status',
    `Total: ${options.currencySymbol}${totalFee} (Consult: ${options.currencySymbol}${patient.consultation_fee}, Emergency: ${options.currencySymbol}${patient.emergency_fee}) — Status: ${patient.fee_status.toUpperCase()}`
  );
  if (patient.followup_date) {
    addLine('Follow-up', `${patient.followup_date} — ${patient.followup_note || ''}`);
  }

  doc.save(`${patient.patient_code}-${patient.full_name.replace(/\s+/g, '_')}-Transfer.pdf`);
}
