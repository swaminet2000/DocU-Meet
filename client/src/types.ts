export type UserRole = 'doctor' | 'health_worker';

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  is_owner: number;
  specialty: string;
  first_name?: string;
  middle_name?: string;
  last_name?: string;
  dob?: string;
  gender?: string;
  phone?: string;
  whatsapp?: string;
  photo_url?: string;
  degree?: string;
  registration_number?: string;
  work_experience?: string;
  research_experience?: string;
  work_experience_details?: string;
  signature_data?: string;
}

export interface ClinicSettings {
  hw_can_delete_patient: string;
  default_consultation_fee: string;
  emergency_online_fee: string;
  currency_symbol: string;
  clinic_name: string;
  [key: string]: string;
}

export interface PatientDocument {
  id: number;
  patient_id: number;
  file_name: string;
  original_name: string;
  mime_type: string;
  file_size: number;
  category: string;
  uploaded_by: string;
  created_at: string;
}

export interface PatientShift {
  id: number;
  patient_id: number;
  from_doctor_id: number | null;
  to_doctor_id: number;
  from_doctor_name?: string;
  to_doctor_name?: string;
  reason: string;
  shifted_at: string;
}

export interface Patient {
  id: number;
  patient_code: string;
  full_name: string;
  photo_url?: string;
  age: number | null;
  age_group?: string;
  gender: string;
  phone: string;
  blood_group: string;
  allergies: string;
  chief_complaint: string;
  vitals_bp: string;
  vitals_temp: string;
  vitals_pulse: string;
  vitals_spo2: string;
  vitals_weight: string;
  is_emergency_online: boolean;
  online_meet_link: string;
  past_medical_history: string;
  chronic_conditions: string;
  surgical_history: string;
  family_history: string;
  current_medications: string;
  lifestyle_notes: string;
  assigned_doctor_id: number;
  doctor_name?: string;
  doctor_specialty?: string;
  diagnosis: string;
  prescription: string;
  doctor_notes: string;
  ai_summary: string;
  ai_suggestions: string[];
  consultation_fee: number;
  emergency_fee: number;
  fee_status: 'paid' | 'unpaid' | 'partial';
  amount_paid: number;
  payment_method: string;
  paid_at: string;
  followup_date: string;
  followup_note: string;
  specialist_referral?: string;
  specialist_note?: string;
  followup_dismissed: boolean;
  document_count?: number;
  active_token_number?: number | null;
  active_token_status?: string | null;
  documents?: PatientDocument[];
  shifts?: PatientShift[];
  created_at: string;
  updated_at: string;
}

export interface QueueToken {
  id: number;
  token_number: number;
  token_date: string;
  patient_id: number;
  patient_name: string;
  patient_code: string;
  chief_complaint: string;
  phone: string;
  is_emergency_online: number;
  online_meet_link: string;
  fee_status: string;
  doctor_id: number;
  doctor_name: string;
  status: 'waiting' | 'in_consultation' | 'completed' | 'shifted' | 'cancelled';
  priority: 'normal' | 'emergency';
  is_online: number;
  notes: string;
  created_at: string;
}

export interface Appointment {
  id: number;
  patient_id: number;
  patient_name: string;
  patient_code: string;
  phone: string;
  fee_status: string;
  doctor_id: number;
  doctor_name: string;
  doctor_specialty: string;
  appointment_date: string;
  time_slot: string;
  consultation_type: 'in_clinic' | 'online_emergency';
  reason: string;
  status: 'scheduled' | 'checked_in' | 'completed' | 'cancelled';
  created_at: string;
}

export interface TextMacro {
  id: number;
  shortcut: string;
  title: string;
  category: string;
  content: string;
}

export interface FollowupAlert {
  id: number;
  patient_code: string;
  full_name: string;
  photo_url?: string;
  phone: string;
  followup_date: string;
  followup_note: string;
  specialist_referral?: string;
  specialist_note?: string;
  followup_dismissed: number;
  assigned_doctor_id: number;
  doctor_name: string;
}
