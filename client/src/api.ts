import type {
  Appointment,
  ClinicSettings,
  FollowupAlert,
  Patient,
  PatientDocument,
  QueueToken,
  TextMacro,
  User
} from './types';

let currentUserId = 1;
const TOKEN_KEY = 'documeet_token';

export function setApiUserId(id: number) {
  currentUserId = id;
}

export function getAuthToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setAuthToken(token: string) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'x-user-id': String(currentUserId),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers as Record<string, string> | undefined)
  };
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  login: (email: string, password: string) =>
    request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    }),
  register: (payload: {
    name: string;
    email: string;
    password: string;
    role: 'doctor' | 'health_worker';
    specialty?: string;
  }) =>
    request<{ token: string; user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  me: () => request<{ user: User }>('/api/auth/me'),

  getUsers: () => request<User[]>('/api/users'),
  updateUserProfile: (id: number, payload: Partial<User> & { password?: string }) =>
    request<User>(`/api/users/${id}/profile`, { method: 'PUT', body: JSON.stringify(payload) }),
  uploadUserPhoto: (id: number, file: File) => {
    const fd = new FormData();
    fd.append('photo', file);
    return request<{ photo_url: string }>(`/api/users/${id}/photo`, { method: 'POST', body: fd });
  },
  getSettings: () => request<ClinicSettings>('/api/settings'),
  updateSettings: (updates: Partial<ClinicSettings>) =>
    request<ClinicSettings>('/api/settings', { method: 'PUT', body: JSON.stringify(updates) }),

  getPatients: (search = '', doctorId = '') => {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (doctorId) params.set('doctorId', doctorId);
    return request<Patient[]>(`/api/patients?${params.toString()}`);
  },
  getPatient: (id: number) => request<Patient>(`/api/patients/${id}`),
  createPatient: (payload: Partial<Patient> & { issue_token?: boolean }) =>
    request<Patient>('/api/patients', { method: 'POST', body: JSON.stringify(payload) }),
  updatePatient: (id: number, payload: Partial<Patient> & { refresh_ai?: boolean }) =>
    request<Patient>(`/api/patients/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deletePatient: (id: number) => request<{ deleted: boolean }>(`/api/patients/${id}`, { method: 'DELETE' }),
  refreshPatientAI: (
    id: number,
    options?: { mode?: 'default' | 'alternative' | 'deeper'; prompt?: string; variant?: number }
  ) =>
    request<{ ai_summary: string; ai_suggestions: string[] }>(`/api/patients/${id}/ai-refresh`, {
      method: 'POST',
      body: JSON.stringify(options || {})
    }),
  shiftPatient: (id: number, to_doctor_id: number, reason: string) =>
    request<{ shifted: boolean }>(`/api/patients/${id}/shift`, {
      method: 'POST',
      body: JSON.stringify({ to_doctor_id, reason })
    }),
  completePatientVisit: (id: number) =>
    request<{ completed: boolean }>(`/api/patients/${id}/complete-visit`, { method: 'POST' }),

  uploadPhoto: (patientId: number, file: File) => {
    const fd = new FormData();
    fd.append('photo', file);
    return request<{ photo_url: string }>(`/api/patients/${patientId}/photo`, { method: 'POST', body: fd });
  },

  uploadDocument: (patientId: number, file: File, category: string) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('category', category);
    return request<PatientDocument>(`/api/patients/${patientId}/documents`, { method: 'POST', body: fd });
  },
  deleteDocument: (docId: number) => request<{ deleted: boolean }>(`/api/documents/${docId}`, { method: 'DELETE' }),

  getTokens: (date?: string) =>
    request<QueueToken[]>(`/api/tokens${date ? `?date=${encodeURIComponent(date)}` : ''}`),
  createToken: (payload: { patient_id: number; doctor_id: number; priority?: string; is_online?: boolean; notes?: string }) =>
    request<QueueToken>('/api/tokens', { method: 'POST', body: JSON.stringify(payload) }),
  updateToken: (id: number, payload: Partial<QueueToken>) =>
    request<QueueToken>(`/api/tokens/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  getAppointments: (date = '') =>
    request<Appointment[]>(`/api/appointments${date ? `?date=${encodeURIComponent(date)}` : ''}`),
  createAppointment: (payload: {
    patient_id: number;
    doctor_id: number;
    appointment_date: string;
    time_slot: string;
    consultation_type: 'in_clinic' | 'online_emergency';
    reason: string;
  }) => request<Appointment>('/api/appointments', { method: 'POST', body: JSON.stringify(payload) }),
  updateAppointment: (id: number, payload: Partial<Appointment>) =>
    request<Appointment>(`/api/appointments/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  checkinAppointment: (id: number) =>
    request<{ checked_in: boolean; token_number: number }>(`/api/appointments/${id}/checkin`, { method: 'POST' }),

  getMacros: () => request<TextMacro[]>('/api/macros'),
  createMacro: (payload: { shortcut: string; title: string; category: string; content: string }) =>
    request<TextMacro>('/api/macros', { method: 'POST', body: JSON.stringify(payload) }),
  deleteMacro: (id: number) => request<{ deleted: boolean }>(`/api/macros/${id}`, { method: 'DELETE' }),

  getFollowups: () => request<FollowupAlert[]>('/api/followups'),
  dismissFollowup: (patientId: number) =>
    request<{ dismissed: boolean }>(`/api/patients/${patientId}/followup-dismiss`, { method: 'PATCH' })
};
