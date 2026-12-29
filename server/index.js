import express from 'express';
import cors from 'cors';
import multer from 'multer';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { put, del } from '@vercel/blob';
import { db, initDb, hashPassword, verifyPassword } from './db.js';
import { generatePatientAIInsights } from './ai.js';

const AUTH_SECRET = process.env.DOCUMEET_AUTH_SECRET || 'documeet-local-clinic-secret-key';

function signToken(userId) {
  const payload = Buffer.from(JSON.stringify({ uid: userId, iat: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
  if (sig !== expected) return null;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

function sanitizeUser(u) {
  if (!u) return null;
  const { password_hash, ...safe } = u;
  return safe;
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.join(__dirname, 'uploads');

async function saveUploadedFile(file, folder = 'uploads') {
  const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
  const filename = `${Date.now()}-${safeName}`;

  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const blob = await put(`${folder}/${filename}`, file.buffer, {
      access: 'public',
      contentType: file.mimetype || 'application/octet-stream'
    });
    return { url: blob.url, storedName: blob.url };
  }

  if (process.env.VERCEL) {
    const mime = file.mimetype || 'application/octet-stream';
    const dataUrl = `data:${mime};base64,${file.buffer.toString('base64')}`;
    return { url: dataUrl, storedName: dataUrl };
  }

  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  fs.writeFileSync(path.join(uploadsDir, filename), file.buffer);
  return { url: `/uploads/${filename}`, storedName: filename };
}

let dbInitPromise = null;
function ensureDb() {
  if (!dbInitPromise) {
    dbInitPromise = initDb().catch((err) => {
      dbInitPromise = null;
      throw err;
    });
  }
  return dbInitPromise;
}

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));
if (!process.env.BLOB_READ_WRITE_TOKEN) {
  app.use('/uploads', express.static(uploadsDir));
}

app.use(
  wrap(async (_req, _res, next) => {
    await ensureDb();
    next();
  })
);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }
});

async function getActor(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    const decoded = verifyToken(auth.slice(7).trim());
    if (decoded?.uid) {
      const user = await db.get('SELECT * FROM users WHERE id = ?', decoded.uid);
      if (user) return user;
    }
  }
  const userId = Number(req.headers['x-user-id'] || 1);
  return (await db.get('SELECT * FROM users WHERE id = ?', userId)) || (await db.get('SELECT * FROM users LIMIT 1'));
}

async function getSettingsMap() {
  const rows = await db.all('SELECT key, value FROM clinic_settings');
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

function formatPatient(row) {
  if (!row) return null;
  let suggestions = [];
  try {
    suggestions = JSON.parse(row.ai_suggestions || '[]');
  } catch {
    suggestions = [];
  }
  return {
    ...row,
    is_emergency_online: Boolean(row.is_emergency_online),
    followup_dismissed: Boolean(row.followup_dismissed),
    ai_suggestions: suggestions
  };
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, app: 'DocU Meet', timestamp: new Date().toISOString() });
});

// Auth: Register
app.post(
  '/api/auth/register',
  wrap(async (req, res) => {
    const { name, email, password, role, specialty = '' } = req.body || {};
    if (!name?.trim() || !email?.trim() || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }
    if (!['doctor', 'health_worker'].includes(role)) {
      return res.status(400).json({ error: 'Please select a valid role: Doctor or Health Worker.' });
    }
    if (password.length < 4) {
      return res.status(400).json({ error: 'Password must be at least 4 characters.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await db.get('SELECT id FROM users WHERE LOWER(email) = ?', normalizedEmail);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
    }

    const pwHash = hashPassword(password);
    const inserted = await db.get(
      'INSERT INTO users (name, email, password_hash, role, is_owner, specialty) VALUES (?, ?, ?, ?, 0, ?) RETURNING id',
      name.trim(),
      normalizedEmail,
      pwHash,
      role,
      specialty.trim() || (role === 'doctor' ? 'General Physician' : 'Health Worker')
    );

    const user = await db.get('SELECT * FROM users WHERE id = ?', Number(inserted.id));
    res.status(201).json({ token: signToken(user.id), user: sanitizeUser(user) });
  })
);

// Auth: Login
app.post(
  '/api/auth/login',
  wrap(async (req, res) => {
    const { email, password } = req.body || {};
    if (!email?.trim() || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    const user = await db.get('SELECT * FROM users WHERE LOWER(email) = ?', email.trim().toLowerCase());
    if (!user || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    res.json({ token: signToken(user.id), user: sanitizeUser(user) });
  })
);

// Auth: Current session user
app.get(
  '/api/auth/me',
  wrap(async (req, res) => {
    const auth = req.headers.authorization || '';
    if (!auth.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Not authenticated' });
    }
    const decoded = verifyToken(auth.slice(7).trim());
    if (!decoded?.uid) {
      return res.status(401).json({ error: 'Invalid or expired session' });
    }
    const user = await db.get('SELECT * FROM users WHERE id = ?', decoded.uid);
    if (!user) return res.status(401).json({ error: 'User not found' });
    res.json({ user: sanitizeUser(user) });
  })
);

// Users (Doctors & Health Workers)
app.get(
  '/api/users',
  wrap(async (_req, res) => {
    const users = await db.all('SELECT * FROM users ORDER BY role ASC, is_owner DESC, id ASC');
    res.json(users.map(sanitizeUser));
  })
);

// Update Doctor / User Profile
app.put(
  '/api/users/:id/profile',
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await db.get('SELECT * FROM users WHERE id = ?', id);
    if (!existing) return res.status(404).json({ error: 'User not found' });

    const b = req.body || {};
    const firstName = (b.first_name ?? existing.first_name ?? '').trim();
    const middleName = (b.middle_name ?? existing.middle_name ?? '').trim();
    const lastName = (b.last_name ?? existing.last_name ?? '').trim();

    let fullName = b.name?.trim() || existing.name;
    if (firstName || lastName) {
      const joined = [firstName, middleName, lastName].filter(Boolean).join(' ');
      fullName = existing.role === 'doctor' && !joined.toLowerCase().startsWith('dr.') ? `Dr. ${joined}` : joined;
    }

    let pwHash = existing.password_hash;
    if (b.password && String(b.password).length >= 4) {
      pwHash = hashPassword(String(b.password));
    }

    await db.run(
      `UPDATE users SET
        name = ?, email = ?, password_hash = ?, specialty = ?,
        first_name = ?, middle_name = ?, last_name = ?, dob = ?, gender = ?,
        phone = ?, whatsapp = ?, photo_url = ?, degree = ?, registration_number = ?,
        work_experience = ?, research_experience = ?, work_experience_details = ?, signature_data = ?
      WHERE id = ?`,
      fullName,
      (b.email ?? existing.email).trim().toLowerCase(),
      pwHash,
      b.specialty ?? existing.specialty,
      firstName,
      middleName,
      lastName,
      b.dob ?? existing.dob ?? '',
      b.gender ?? existing.gender ?? 'Male',
      b.phone ?? existing.phone ?? '',
      b.whatsapp ?? existing.whatsapp ?? '',
      b.photo_url ?? existing.photo_url ?? '',
      b.degree ?? existing.degree ?? '',
      b.registration_number ?? existing.registration_number ?? '',
      b.work_experience ?? existing.work_experience ?? '',
      b.research_experience ?? existing.research_experience ?? '',
      b.work_experience_details ?? existing.work_experience_details ?? '',
      b.signature_data ?? existing.signature_data ?? '',
      id
    );

    const updated = await db.get('SELECT * FROM users WHERE id = ?', id);
    res.json(sanitizeUser(updated));
  })
);

// Upload Doctor / User Photo
app.post(
  '/api/users/:id/photo',
  upload.single('photo'),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await db.get('SELECT id FROM users WHERE id = ?', id);
    if (!existing) return res.status(404).json({ error: 'User not found' });
    if (!req.file) return res.status(400).json({ error: 'No photo uploaded' });

    const { url: photoUrl } = await saveUploadedFile(req.file, 'users');
    await db.run('UPDATE users SET photo_url = ? WHERE id = ?', photoUrl, id);
    res.json({ photo_url: photoUrl });
  })
);

// Clinic Settings
app.get(
  '/api/settings',
  wrap(async (_req, res) => {
    res.json(await getSettingsMap());
  })
);

app.put(
  '/api/settings',
  wrap(async (req, res) => {
    const actor = await getActor(req);
    if (actor.role !== 'doctor') {
      return res.status(403).json({ error: 'Only a Doctor / Owner can update clinic settings.' });
    }
    const updates = req.body || {};
    for (const [k, v] of Object.entries(updates)) {
      await db.run(
        'INSERT INTO clinic_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        k,
        String(v)
      );
    }
    res.json(await getSettingsMap());
  })
);

// Patients list
app.get(
  '/api/patients',
  wrap(async (req, res) => {
    const { search = '', doctorId = '' } = req.query;
    const today = new Date().toISOString().slice(0, 10);

    let sql = `
      SELECT p.*,
        u.name as doctor_name,
        u.specialty as doctor_specialty,
        (SELECT COUNT(*) FROM patient_documents d WHERE d.patient_id = p.id) as document_count,
        (SELECT t.token_number FROM tokens t WHERE t.patient_id = p.id AND t.token_date = ? AND t.status IN ('waiting','in_consultation') ORDER BY t.id DESC LIMIT 1) as active_token_number,
        (SELECT t.status FROM tokens t WHERE t.patient_id = p.id AND t.token_date = ? AND t.status IN ('waiting','in_consultation') ORDER BY t.id DESC LIMIT 1) as active_token_status
      FROM patients p
      LEFT JOIN users u ON u.id = p.assigned_doctor_id
      WHERE 1=1
    `;
    const params = [today, today];

    if (search.trim()) {
      sql += ` AND (LOWER(p.full_name) LIKE LOWER(?) OR LOWER(p.patient_code) LIKE LOWER(?) OR LOWER(p.phone) LIKE LOWER(?) OR LOWER(p.chief_complaint) LIKE LOWER(?))`;
      const q = `%${search.trim()}%`;
      params.push(q, q, q, q);
    }
    if (doctorId) {
      sql += ` AND p.assigned_doctor_id = ?`;
      params.push(Number(doctorId));
    }

    sql += ` ORDER BY p.is_emergency_online DESC, p.updated_at DESC, p.id DESC`;
    const rows = await db.all(sql, ...params);
    res.json(rows.map(formatPatient));
  })
);

// Single patient with documents & shifts
app.get(
  '/api/patients/:id',
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const row = await db.get(
      `SELECT p.*, u.name as doctor_name, u.specialty as doctor_specialty
       FROM patients p
       LEFT JOIN users u ON u.id = p.assigned_doctor_id
       WHERE p.id = ?`,
      id
    );

    if (!row) return res.status(404).json({ error: 'Patient not found' });

    const documents = await db.all(
      'SELECT * FROM patient_documents WHERE patient_id = ? ORDER BY created_at DESC',
      id
    );

    const shifts = await db.all(
      `SELECT s.*, fd.name as from_doctor_name, td.name as to_doctor_name
       FROM patient_shifts s
       LEFT JOIN users fd ON fd.id = s.from_doctor_id
       LEFT JOIN users td ON td.id = s.to_doctor_id
       WHERE s.patient_id = ?
       ORDER BY s.shifted_at DESC`,
      id
    );

    res.json({ ...formatPatient(row), documents, shifts });
  })
);

// Create patient
app.post(
  '/api/patients',
  wrap(async (req, res) => {
    const actor = await getActor(req);
    const settings = await getSettingsMap();
    const body = req.body || {};

    if (!body.full_name || !body.full_name.trim()) {
      return res.status(400).json({ error: 'Patient full name is required.' });
    }

    const defaultFee = Number(settings.default_consultation_fee || 500);
    const defaultEmgFee = Number(settings.emergency_online_fee || 400);
    const isEmergencyOnline = body.is_emergency_online ? 1 : 0;
    const consultationFee = body.consultation_fee !== undefined ? Number(body.consultation_fee) : defaultFee;
    const emergencyFee =
      body.emergency_fee !== undefined ? Number(body.emergency_fee) : isEmergencyOnline ? defaultEmgFee : 0;

    const nextIdRow = await db.get('SELECT COALESCE(MAX(id), 0) + 1 as next_id FROM patients');
    const nextNum = Number(nextIdRow.next_id);
    const patientCode = `DM-${1000 + nextNum}`;
    const meetLink = isEmergencyOnline
      ? body.online_meet_link || `https://meet.documeet.clinic/emg-${1000 + nextNum}`
      : '';

    const ai = await generatePatientAIInsights(body);

    const feeStatus = body.fee_status || 'unpaid';
    const amountPaid = Number(body.amount_paid || 0);
    const paidAt = feeStatus === 'paid' ? new Date().toISOString() : '';

    const inserted = await db.get(
      `INSERT INTO patients (
        patient_code, full_name, age, gender, phone, blood_group, allergies,
        chief_complaint, vitals_bp, vitals_temp, vitals_pulse, vitals_spo2, vitals_weight,
        is_emergency_online, online_meet_link, past_medical_history, chronic_conditions,
        surgical_history, family_history, current_medications, lifestyle_notes,
        assigned_doctor_id, diagnosis, prescription, doctor_notes,
        ai_summary, ai_suggestions, consultation_fee, emergency_fee,
        fee_status, amount_paid, payment_method, paid_at,
        followup_date, followup_note, created_by_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      RETURNING id`,
      patientCode,
      body.full_name.trim(),
      body.age ? Number(body.age) : null,
      body.gender || 'Other',
      body.phone || '',
      body.blood_group || '',
      body.allergies || '',
      body.chief_complaint || '',
      body.vitals_bp || '',
      body.vitals_temp || '',
      body.vitals_pulse || '',
      body.vitals_spo2 || '',
      body.vitals_weight || '',
      isEmergencyOnline,
      meetLink,
      body.past_medical_history || '',
      body.chronic_conditions || '',
      body.surgical_history || '',
      body.family_history || '',
      body.current_medications || '',
      body.lifestyle_notes || '',
      body.assigned_doctor_id ? Number(body.assigned_doctor_id) : 1,
      body.diagnosis || '',
      body.prescription || '',
      body.doctor_notes || '',
      ai.summary,
      JSON.stringify(ai.suggestions),
      consultationFee,
      emergencyFee,
      feeStatus,
      amountPaid,
      body.payment_method || '',
      paidAt,
      body.followup_date || '',
      body.followup_note || '',
      actor.id
    );

    const newPatientId = Number(inserted.id);

    if (body.issue_token) {
      const today = new Date().toISOString().slice(0, 10);
      const maxTokRow = await db.get(
        'SELECT COALESCE(MAX(token_number), 0) as max_num FROM tokens WHERE token_date = ?',
        today
      );
      await db.run(
        'INSERT INTO tokens (token_number, token_date, patient_id, doctor_id, status, priority, is_online, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        Number(maxTokRow.max_num) + 1,
        today,
        newPatientId,
        body.assigned_doctor_id ? Number(body.assigned_doctor_id) : 1,
        'waiting',
        isEmergencyOnline ? 'emergency' : 'normal',
        isEmergencyOnline,
        body.chief_complaint || ''
      );
    }

    const created = await db.get('SELECT * FROM patients WHERE id = ?', newPatientId);
    res.status(201).json(formatPatient(created));
  })
);

// Update patient
app.put(
  '/api/patients/:id',
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await db.get('SELECT * FROM patients WHERE id = ?', id);
    if (!existing) return res.status(404).json({ error: 'Patient not found' });

    const body = req.body || {};
    const settings = await getSettingsMap();
    const merged = { ...existing, ...body };

    const isEmergencyOnline =
      body.is_emergency_online !== undefined ? (body.is_emergency_online ? 1 : 0) : existing.is_emergency_online;

    const emergencyFee =
      body.emergency_fee !== undefined
        ? Number(body.emergency_fee)
        : isEmergencyOnline && existing.emergency_fee === 0
        ? Number(settings.emergency_online_fee || 400)
        : !isEmergencyOnline
        ? 0
        : existing.emergency_fee;

    const meetLink = isEmergencyOnline
      ? merged.online_meet_link || `https://meet.documeet.clinic/emg-${existing.patient_code}`
      : '';

    let aiSummary = existing.ai_summary;
    let aiSuggestions = existing.ai_suggestions;
    if (body.refresh_ai || body.chief_complaint !== undefined || body.vitals_bp !== undefined || body.allergies !== undefined) {
      const ai = await generatePatientAIInsights(merged);
      aiSummary = ai.summary;
      aiSuggestions = JSON.stringify(ai.suggestions);
    }

    const feeStatus = body.fee_status ?? existing.fee_status;
    const paidAt = feeStatus === 'paid' && !existing.paid_at ? new Date().toISOString() : existing.paid_at;

    await db.run(
      `UPDATE patients SET
        full_name = ?, age = ?, gender = ?, phone = ?, blood_group = ?, allergies = ?,
        chief_complaint = ?, vitals_bp = ?, vitals_temp = ?, vitals_pulse = ?, vitals_spo2 = ?, vitals_weight = ?,
        is_emergency_online = ?, online_meet_link = ?, past_medical_history = ?, chronic_conditions = ?,
        surgical_history = ?, family_history = ?, current_medications = ?, lifestyle_notes = ?,
        assigned_doctor_id = ?, diagnosis = ?, prescription = ?, doctor_notes = ?,
        ai_summary = ?, ai_suggestions = ?, consultation_fee = ?, emergency_fee = ?,
        fee_status = ?, amount_paid = ?, payment_method = ?, paid_at = ?,
        followup_date = ?, followup_note = ?, followup_dismissed = ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?`,
      merged.full_name,
      merged.age ? Number(merged.age) : null,
      merged.gender || 'Other',
      merged.phone || '',
      merged.blood_group || '',
      merged.allergies || '',
      merged.chief_complaint || '',
      merged.vitals_bp || '',
      merged.vitals_temp || '',
      merged.vitals_pulse || '',
      merged.vitals_spo2 || '',
      merged.vitals_weight || '',
      isEmergencyOnline,
      meetLink,
      merged.past_medical_history || '',
      merged.chronic_conditions || '',
      merged.surgical_history || '',
      merged.family_history || '',
      merged.current_medications || '',
      merged.lifestyle_notes || '',
      merged.assigned_doctor_id ? Number(merged.assigned_doctor_id) : existing.assigned_doctor_id,
      merged.diagnosis || '',
      merged.prescription || '',
      merged.doctor_notes || '',
      aiSummary,
      aiSuggestions,
      Number(merged.consultation_fee ?? existing.consultation_fee),
      emergencyFee,
      feeStatus,
      Number(merged.amount_paid ?? existing.amount_paid),
      merged.payment_method || '',
      paidAt,
      merged.followup_date || '',
      merged.followup_note || '',
      body.followup_date !== undefined && body.followup_date !== existing.followup_date
        ? 0
        : body.followup_dismissed
        ? 1
        : existing.followup_dismissed,
      id
    );

    const updated = await db.get(
      `SELECT p.*, u.name as doctor_name, u.specialty as doctor_specialty
       FROM patients p LEFT JOIN users u ON u.id = p.assigned_doctor_id WHERE p.id = ?`,
      id
    );
    res.json(formatPatient(updated));
  })
);

// Delete patient (Role-enforced!)
app.delete(
  '/api/patients/:id',
  wrap(async (req, res) => {
    const actor = await getActor(req);
    const settings = await getSettingsMap();

    if (actor.role === 'health_worker' && settings.hw_can_delete_patient !== 'true') {
      return res.status(403).json({
        error: 'Permission denied: Health Workers can only delete patients when Doctor allows it in Clinic Settings.'
      });
    }

    const id = Number(req.params.id);
    const result = await db.run('DELETE FROM patients WHERE id = ?', id);
    if (result.changes === 0) return res.status(404).json({ error: 'Patient not found' });
    res.json({ deleted: true, id });
  })
);

// Refresh AI insights
app.post(
  '/api/patients/:id/ai-refresh',
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const patient = await db.get('SELECT * FROM patients WHERE id = ?', id);
    if (!patient) return res.status(404).json({ error: 'Patient not found' });

    const ai = await generatePatientAIInsights(patient);
    await db.run(
      'UPDATE patients SET ai_summary = ?, ai_suggestions = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      ai.summary,
      JSON.stringify(ai.suggestions),
      id
    );
    res.json({ ai_summary: ai.summary, ai_suggestions: ai.suggestions });
  })
);

// Shift patient to another doctor
app.post(
  '/api/patients/:id/shift',
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const { to_doctor_id, reason = '' } = req.body || {};
    const patient = await db.get('SELECT * FROM patients WHERE id = ?', id);
    if (!patient) return res.status(404).json({ error: 'Patient not found' });
    if (!to_doctor_id) return res.status(400).json({ error: 'Target doctor is required.' });

    const targetDoctor = await db.get("SELECT * FROM users WHERE id = ? AND role = 'doctor'", Number(to_doctor_id));
    if (!targetDoctor) return res.status(404).json({ error: 'Target doctor not found.' });

    await db.run(
      'INSERT INTO patient_shifts (patient_id, from_doctor_id, to_doctor_id, reason) VALUES (?, ?, ?, ?)',
      id,
      patient.assigned_doctor_id,
      targetDoctor.id,
      reason
    );

    await db.run(
      'UPDATE patients SET assigned_doctor_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      targetDoctor.id,
      id
    );

    const today = new Date().toISOString().slice(0, 10);
    await db.run(
      "UPDATE tokens SET doctor_id = ?, status = 'waiting', notes = ? WHERE patient_id = ? AND token_date = ? AND status IN ('waiting', 'in_consultation')",
      targetDoctor.id,
      reason ? `Shifted: ${reason}` : 'Shifted to another doctor',
      id,
      today
    );

    res.json({
      shifted: true,
      to_doctor: sanitizeUser(targetDoctor),
      reason
    });
  })
);

// Complete visit
app.post(
  '/api/patients/:id/complete-visit',
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const patient = await db.get('SELECT id, assigned_doctor_id, is_emergency_online FROM patients WHERE id = ?', id);
    if (!patient) return res.status(404).json({ error: 'Patient not found' });

    const today = new Date().toISOString().slice(0, 10);
    const tokUpd = await db.run(
      "UPDATE tokens SET status = 'completed' WHERE patient_id = ? AND status IN ('waiting', 'in_consultation')",
      id
    );

    if (tokUpd.changes === 0) {
      const existingCompleted = await db.get(
        "SELECT id FROM tokens WHERE patient_id = ? AND token_date = ? AND status = 'completed'",
        id,
        today
      );
      if (!existingCompleted) {
        const maxNumRow = await db.get(
          'SELECT COALESCE(MAX(token_number), 0) as max_num FROM tokens WHERE token_date = ?',
          today
        );
        await db.run(
          "INSERT INTO tokens (token_number, token_date, patient_id, doctor_id, status, priority, is_online, notes) VALUES (?, ?, ?, ?, 'completed', ?, ?, 'Completed consultation')",
          Number(maxNumRow.max_num) + 1,
          today,
          id,
          patient.assigned_doctor_id || 1,
          patient.is_emergency_online ? 'emergency' : 'normal',
          patient.is_emergency_online ? 1 : 0
        );
      }
    }

    await db.run(
      "UPDATE appointments SET status = 'completed' WHERE patient_id = ? AND status IN ('scheduled', 'checked_in')",
      id
    );

    const alreadyInConsult = await db.get(
      "SELECT id, patient_id FROM tokens WHERE token_date = ? AND status = 'in_consultation' LIMIT 1",
      today
    );

    let nextToken = alreadyInConsult || null;
    if (!alreadyInConsult) {
      nextToken = await db.get(
        `SELECT id, patient_id FROM tokens
         WHERE token_date = ? AND status = 'waiting'
         ORDER BY CASE priority WHEN 'emergency' THEN 0 ELSE 1 END, token_number ASC, id ASC
         LIMIT 1`,
        today
      );
      if (nextToken) {
        await db.run("UPDATE tokens SET status = 'in_consultation' WHERE id = ?", nextToken.id);
      }
    }

    res.json({
      completed: true,
      patient_id: id,
      next_patient_id: nextToken?.patient_id || null
    });
  })
);

// Upload patient document
app.post(
  '/api/patients/:id/documents',
  upload.single('file'),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const actor = await getActor(req);
    const patient = await db.get('SELECT id FROM patients WHERE id = ?', id);
    if (!patient) return res.status(404).json({ error: 'Patient not found' });
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const { storedName } = await saveUploadedFile(req.file, 'documents');
    const category = req.body.category || 'Lab Report';
    const inserted = await db.get(
      'INSERT INTO patient_documents (patient_id, file_name, original_name, mime_type, file_size, category, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id',
      id,
      storedName,
      req.file.originalname,
      req.file.mimetype,
      req.file.size,
      category,
      actor.name
    );

    const doc = await db.get('SELECT * FROM patient_documents WHERE id = ?', Number(inserted.id));
    res.status(201).json(doc);
  })
);

app.delete(
  '/api/documents/:docId',
  wrap(async (req, res) => {
    const docId = Number(req.params.docId);
    const doc = await db.get('SELECT * FROM patient_documents WHERE id = ?', docId);
    if (!doc) return res.status(404).json({ error: 'Document not found' });

    if (doc.file_name.startsWith('http') && process.env.BLOB_READ_WRITE_TOKEN) {
      await del(doc.file_name).catch(() => {});
    } else if (!doc.file_name.startsWith('data:') && !doc.file_name.startsWith('http')) {
      const filePath = path.join(uploadsDir, doc.file_name);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }

    await db.run('DELETE FROM patient_documents WHERE id = ?', docId);
    res.json({ deleted: true });
  })
);

// Tokens / Queue System
app.get(
  '/api/tokens',
  wrap(async (req, res) => {
    const date = req.query.date || new Date().toISOString().slice(0, 10);
    const rows = await db.all(
      `SELECT t.*, p.full_name as patient_name, p.patient_code, p.chief_complaint, p.phone,
              p.is_emergency_online, p.online_meet_link, p.fee_status,
              u.name as doctor_name
       FROM tokens t
       JOIN patients p ON p.id = t.patient_id
       JOIN users u ON u.id = t.doctor_id
       WHERE t.token_date = ?
       ORDER BY
         CASE t.status WHEN 'in_consultation' THEN 0 WHEN 'waiting' THEN 1 ELSE 2 END,
         CASE t.priority WHEN 'emergency' THEN 0 ELSE 1 END,
         t.token_number ASC`,
      date
    );
    res.json(rows);
  })
);

app.post(
  '/api/tokens',
  wrap(async (req, res) => {
    const { patient_id, doctor_id, priority = 'normal', is_online = false, notes = '' } = req.body || {};
    if (!patient_id || !doctor_id) return res.status(400).json({ error: 'patient_id and doctor_id are required.' });

    const today = new Date().toISOString().slice(0, 10);
    const maxNumRow = await db.get(
      'SELECT COALESCE(MAX(token_number), 0) as max_num FROM tokens WHERE token_date = ?',
      today
    );

    const inserted = await db.get(
      'INSERT INTO tokens (token_number, token_date, patient_id, doctor_id, status, priority, is_online, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
      Number(maxNumRow.max_num) + 1,
      today,
      Number(patient_id),
      Number(doctor_id),
      'waiting',
      priority,
      is_online ? 1 : 0,
      notes
    );

    const token = await db.get('SELECT * FROM tokens WHERE id = ?', Number(inserted.id));
    res.status(201).json(token);
  })
);

app.patch(
  '/api/tokens/:id',
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await db.get('SELECT * FROM tokens WHERE id = ?', id);
    if (!existing) return res.status(404).json({ error: 'Token not found' });

    const { status, priority, doctor_id, notes } = req.body || {};
    await db.run(
      'UPDATE tokens SET status = ?, priority = ?, doctor_id = ?, notes = ? WHERE id = ?',
      status ?? existing.status,
      priority ?? existing.priority,
      doctor_id ? Number(doctor_id) : existing.doctor_id,
      notes ?? existing.notes,
      id
    );
    res.json(await db.get('SELECT * FROM tokens WHERE id = ?', id));
  })
);

// Appointments
app.get(
  '/api/appointments',
  wrap(async (req, res) => {
    const { date = '' } = req.query;
    let sql = `
      SELECT a.*, p.full_name as patient_name, p.patient_code, p.phone, p.fee_status,
             u.name as doctor_name, u.specialty as doctor_specialty
      FROM appointments a
      JOIN patients p ON p.id = a.patient_id
      JOIN users u ON u.id = a.doctor_id
      WHERE 1=1
    `;
    const params = [];
    if (date) {
      sql += ' AND a.appointment_date = ?';
      params.push(date);
    }
    sql += ' ORDER BY a.appointment_date ASC, a.time_slot ASC';
    res.json(await db.all(sql, ...params));
  })
);

app.post(
  '/api/appointments',
  wrap(async (req, res) => {
    const { patient_id, doctor_id, appointment_date, time_slot, consultation_type = 'in_clinic', reason = '' } =
      req.body || {};
    if (!patient_id || !doctor_id || !appointment_date || !time_slot) {
      return res.status(400).json({ error: 'patient_id, doctor_id, appointment_date, and time_slot are required.' });
    }

    const settings = await getSettingsMap();
    if (consultation_type === 'online_emergency') {
      const emgFee = Number(settings.emergency_online_fee || 400);
      const patient = await db.get('SELECT patient_code FROM patients WHERE id = ?', Number(patient_id));
      const meetLink = `https://meet.documeet.clinic/emg-${patient?.patient_code || patient_id}`;
      await db.run(
        'UPDATE patients SET is_emergency_online = 1, emergency_fee = ?, online_meet_link = ? WHERE id = ?',
        emgFee,
        meetLink,
        Number(patient_id)
      );
    }

    const inserted = await db.get(
      'INSERT INTO appointments (patient_id, doctor_id, appointment_date, time_slot, consultation_type, reason) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
      Number(patient_id),
      Number(doctor_id),
      appointment_date,
      time_slot,
      consultation_type,
      reason
    );

    const appt = await db.get('SELECT * FROM appointments WHERE id = ?', Number(inserted.id));
    res.status(201).json(appt);
  })
);

app.patch(
  '/api/appointments/:id',
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await db.get('SELECT * FROM appointments WHERE id = ?', id);
    if (!existing) return res.status(404).json({ error: 'Appointment not found' });

    const { status, time_slot, appointment_date, doctor_id } = req.body || {};
    await db.run(
      'UPDATE appointments SET status = ?, time_slot = ?, appointment_date = ?, doctor_id = ? WHERE id = ?',
      status ?? existing.status,
      time_slot ?? existing.time_slot,
      appointment_date ?? existing.appointment_date,
      doctor_id ? Number(doctor_id) : existing.doctor_id,
      id
    );
    res.json(await db.get('SELECT * FROM appointments WHERE id = ?', id));
  })
);

app.post(
  '/api/appointments/:id/checkin',
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const appt = await db.get('SELECT * FROM appointments WHERE id = ?', id);
    if (!appt) return res.status(404).json({ error: 'Appointment not found' });

    await db.run("UPDATE appointments SET status = 'checked_in' WHERE id = ?", id);

    const today = new Date().toISOString().slice(0, 10);
    const maxNumRow = await db.get(
      'SELECT COALESCE(MAX(token_number), 0) as max_num FROM tokens WHERE token_date = ?',
      today
    );
    const nextTokenNum = Number(maxNumRow.max_num) + 1;

    const isEmg = appt.consultation_type === 'online_emergency';
    const tokRes = await db.get(
      'INSERT INTO tokens (token_number, token_date, patient_id, doctor_id, status, priority, is_online, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
      nextTokenNum,
      today,
      appt.patient_id,
      appt.doctor_id,
      'waiting',
      isEmg ? 'emergency' : 'normal',
      isEmg ? 1 : 0,
      appt.reason || 'Checked-in from appointment'
    );

    res.json({ checked_in: true, token_id: Number(tokRes.id), token_number: nextTokenNum });
  })
);

// Text Automations / Macros for Prescriptions
app.get(
  '/api/macros',
  wrap(async (_req, res) => {
    res.json(await db.all('SELECT * FROM text_macros ORDER BY category ASC, shortcut ASC'));
  })
);

app.post(
  '/api/macros',
  wrap(async (req, res) => {
    const { shortcut, title, category = 'Medication', content } = req.body || {};
    if (!shortcut || !title || !content) {
      return res.status(400).json({ error: 'shortcut, title, and content are required.' });
    }
    const normalizedShortcut = shortcut.startsWith('/') ? shortcut.trim() : `/${shortcut.trim()}`;
    try {
      const inserted = await db.get(
        'INSERT INTO text_macros (shortcut, title, category, content) VALUES (?, ?, ?, ?) RETURNING id',
        normalizedShortcut,
        title.trim(),
        category,
        content.trim()
      );
      res.status(201).json(await db.get('SELECT * FROM text_macros WHERE id = ?', Number(inserted.id)));
    } catch {
      res.status(400).json({ error: 'Macro shortcut already exists.' });
    }
  })
);

app.delete(
  '/api/macros/:id',
  wrap(async (req, res) => {
    await db.run('DELETE FROM text_macros WHERE id = ?', Number(req.params.id));
    res.json({ deleted: true });
  })
);

// Upload patient profile photo
app.post(
  '/api/patients/:id/photo',
  upload.single('photo'),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    const patient = await db.get('SELECT id FROM patients WHERE id = ?', id);
    if (!patient) return res.status(404).json({ error: 'Patient not found' });
    if (!req.file) return res.status(400).json({ error: 'No photo uploaded' });

    const { url: photoUrl } = await saveUploadedFile(req.file, 'patients');
    await db.run('UPDATE patients SET photo_url = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', photoUrl, id);
    res.json({ photo_url: photoUrl });
  })
);

// Follow-up Alerts
app.get(
  '/api/followups',
  wrap(async (_req, res) => {
    const rows = await db.all(
      `SELECT p.id, p.patient_code, p.full_name, p.photo_url, p.phone, p.followup_date, p.followup_note,
              p.followup_dismissed, p.assigned_doctor_id, u.name as doctor_name
       FROM patients p
       LEFT JOIN users u ON u.id = p.assigned_doctor_id
       WHERE p.followup_date IS NOT NULL AND p.followup_date != ''
       ORDER BY p.followup_date ASC`
    );
    res.json(rows);
  })
);

app.patch(
  '/api/patients/:id/followup-dismiss',
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    await db.run('UPDATE patients SET followup_dismissed = 1 WHERE id = ?', id);
    res.json({ dismissed: true });
  })
);

// Global error handler
app.use((err, _req, res, _next) => {
  console.error('API Error:', err);
  res.status(500).json({ error: err?.message || 'Internal server error' });
});

if (!process.env.VERCEL) {
  ensureDb()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`DocU Meet API server running on http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to initialize database:', err);
      process.exit(1);
    });
}

export default app;
