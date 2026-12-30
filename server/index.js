import express from 'express';
import cors from 'cors';
import multer from 'multer';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { put, del } from '@vercel/blob';
import { getDb, getNextId, initDb, hashPassword, verifyPassword } from './db.js';
import { generatePatientAIInsights } from './ai.js';

const AUTH_SECRET = process.env.DOCUMEET_AUTH_SECRET || 'documeet-local-clinic-secret-key';
const NO_ID = { projection: { _id: 0 } };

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
  const { password_hash, _id, ...safe } = u;
  return safe;
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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
  const db = await getDb();
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    const decoded = verifyToken(auth.slice(7).trim());
    if (decoded?.uid) {
      const user = await db.collection('users').findOne({ id: decoded.uid }, NO_ID);
      if (user) return user;
    }
  }
  const userId = Number(req.headers['x-user-id'] || 1);
  return (
    (await db.collection('users').findOne({ id: userId }, NO_ID)) ||
    (await db.collection('users').findOne({}, NO_ID))
  );
}

async function getSettingsMap() {
  const db = await getDb();
  const rows = await db.collection('clinic_settings').find({}, NO_ID).toArray();
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

function formatPatient(row) {
  if (!row) return null;
  let suggestions = [];
  if (Array.isArray(row.ai_suggestions)) {
    suggestions = row.ai_suggestions;
  } else {
    try {
      suggestions = JSON.parse(row.ai_suggestions || '[]');
    } catch {
      suggestions = [];
    }
  }
  const { _id, ...clean } = row;
  return {
    ...clean,
    is_emergency_online: Boolean(row.is_emergency_online),
    followup_dismissed: Boolean(row.followup_dismissed),
    ai_suggestions: suggestions
  };
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, app: 'DocU Meet', db: 'mongodb', timestamp: new Date().toISOString() });
});

// Auth: Register
app.post(
  '/api/auth/register',
  wrap(async (req, res) => {
    const db = await getDb();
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
    const existing = await db.collection('users').findOne({ email: normalizedEmail }, NO_ID);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
    }

    const newId = await getNextId('users');
    const newUser = {
      id: newId,
      name: name.trim(),
      email: normalizedEmail,
      password_hash: hashPassword(password),
      role,
      is_owner: 0,
      specialty: specialty.trim() || (role === 'doctor' ? 'General Physician' : 'Health Worker'),
      first_name: '',
      middle_name: '',
      last_name: '',
      dob: '',
      gender: 'Male',
      phone: '',
      whatsapp: '',
      photo_url: '',
      degree: 'MBBS, MD',
      registration_number: 'MMC-2016-0989',
      work_experience: '10',
      research_experience: '4',
      work_experience_details: '',
      signature_data: '',
      created_at: new Date().toISOString()
    };

    await db.collection('users').insertOne({ ...newUser });
    res.status(201).json({ token: signToken(newId), user: sanitizeUser(newUser) });
  })
);

// Auth: Login
app.post(
  '/api/auth/login',
  wrap(async (req, res) => {
    const db = await getDb();
    const { email, password } = req.body || {};
    if (!email?.trim() || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    const user = await db.collection('users').findOne({ email: email.trim().toLowerCase() }, NO_ID);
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
    const db = await getDb();
    const auth = req.headers.authorization || '';
    if (!auth.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Not authenticated' });
    }
    const decoded = verifyToken(auth.slice(7).trim());
    if (!decoded?.uid) {
      return res.status(401).json({ error: 'Invalid or expired session' });
    }
    const user = await db.collection('users').findOne({ id: decoded.uid }, NO_ID);
    if (!user) return res.status(401).json({ error: 'User not found' });
    res.json({ user: sanitizeUser(user) });
  })
);

// Users (Doctors & Health Workers)
app.get(
  '/api/users',
  wrap(async (_req, res) => {
    const db = await getDb();
    const users = await db
      .collection('users')
      .find({}, NO_ID)
      .sort({ role: 1, is_owner: -1, id: 1 })
      .toArray();
    res.json(users.map(sanitizeUser));
  })
);

// Update Doctor / User Profile
app.put(
  '/api/users/:id/profile',
  wrap(async (req, res) => {
    const db = await getDb();
    const id = Number(req.params.id);
    const existing = await db.collection('users').findOne({ id }, NO_ID);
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

    await db.collection('users').updateOne(
      { id },
      {
        $set: {
          name: fullName,
          email: (b.email ?? existing.email).trim().toLowerCase(),
          password_hash: pwHash,
          specialty: b.specialty ?? existing.specialty,
          first_name: firstName,
          middle_name: middleName,
          last_name: lastName,
          dob: b.dob ?? existing.dob ?? '',
          gender: b.gender ?? existing.gender ?? 'Male',
          phone: b.phone ?? existing.phone ?? '',
          whatsapp: b.whatsapp ?? existing.whatsapp ?? '',
          photo_url: b.photo_url ?? existing.photo_url ?? '',
          degree: b.degree ?? existing.degree ?? '',
          registration_number: b.registration_number ?? existing.registration_number ?? '',
          work_experience: b.work_experience ?? existing.work_experience ?? '',
          research_experience: b.research_experience ?? existing.research_experience ?? '',
          work_experience_details: b.work_experience_details ?? existing.work_experience_details ?? '',
          signature_data: b.signature_data ?? existing.signature_data ?? ''
        }
      }
    );

    const updated = await db.collection('users').findOne({ id }, NO_ID);
    res.json(sanitizeUser(updated));
  })
);

// Upload Doctor / User Photo
app.post(
  '/api/users/:id/photo',
  upload.single('photo'),
  wrap(async (req, res) => {
    const db = await getDb();
    const id = Number(req.params.id);
    const existing = await db.collection('users').findOne({ id }, { projection: { id: 1 } });
    if (!existing) return res.status(404).json({ error: 'User not found' });
    if (!req.file) return res.status(400).json({ error: 'No photo uploaded' });

    const { url: photoUrl } = await saveUploadedFile(req.file, 'users');
    await db.collection('users').updateOne({ id }, { $set: { photo_url: photoUrl } });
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
    const db = await getDb();
    const updates = req.body || {};
    for (const [k, v] of Object.entries(updates)) {
      await db.collection('clinic_settings').updateOne(
        { key: k },
        { $set: { key: k, value: String(v) } },
        { upsert: true }
      );
    }
    res.json(await getSettingsMap());
  })
);

// Patients list
app.get(
  '/api/patients',
  wrap(async (req, res) => {
    const db = await getDb();
    const { search = '', doctorId = '' } = req.query;
    const today = new Date().toISOString().slice(0, 10);

    const filter = {};
    if (search.trim()) {
      const regex = new RegExp(escapeRegex(search.trim()), 'i');
      filter.$or = [
        { full_name: regex },
        { patient_code: regex },
        { phone: regex },
        { chief_complaint: regex }
      ];
    }
    if (doctorId) {
      filter.assigned_doctor_id = Number(doctorId);
    }

    const [patients, users, docs, activeTokens] = await Promise.all([
      db
        .collection('patients')
        .find(filter, NO_ID)
        .sort({ is_emergency_online: -1, updated_at: -1, id: -1 })
        .toArray(),
      db.collection('users').find({}, NO_ID).toArray(),
      db
        .collection('patient_documents')
        .aggregate([{ $group: { _id: '$patient_id', count: { $sum: 1 } } }])
        .toArray(),
      db
        .collection('tokens')
        .find({ token_date: today, status: { $in: ['waiting', 'in_consultation'] } }, NO_ID)
        .sort({ id: -1 })
        .toArray()
    ]);

    const userMap = new Map(users.map((u) => [u.id, u]));
    const docCountMap = new Map(docs.map((d) => [d._id, d.count]));
    const tokenMap = new Map();
    for (const t of activeTokens) {
      if (!tokenMap.has(t.patient_id)) tokenMap.set(t.patient_id, t);
    }

    const enriched = patients.map((p) => {
      const doc = userMap.get(p.assigned_doctor_id);
      const tok = tokenMap.get(p.id);
      return formatPatient({
        ...p,
        doctor_name: doc?.name || null,
        doctor_specialty: doc?.specialty || null,
        document_count: docCountMap.get(p.id) || 0,
        active_token_number: tok?.token_number ?? null,
        active_token_status: tok?.status ?? null
      });
    });

    res.json(enriched);
  })
);

// Single patient with documents & shifts
app.get(
  '/api/patients/:id',
  wrap(async (req, res) => {
    const db = await getDb();
    const id = Number(req.params.id);
    const row = await db.collection('patients').findOne({ id }, NO_ID);
    if (!row) return res.status(404).json({ error: 'Patient not found' });

    const [doctor, documents, rawShifts, users] = await Promise.all([
      row.assigned_doctor_id
        ? db.collection('users').findOne({ id: row.assigned_doctor_id }, NO_ID)
        : null,
      db
        .collection('patient_documents')
        .find({ patient_id: id }, NO_ID)
        .sort({ created_at: -1 })
        .toArray(),
      db
        .collection('patient_shifts')
        .find({ patient_id: id }, NO_ID)
        .sort({ shifted_at: -1 })
        .toArray(),
      db.collection('users').find({}, NO_ID).toArray()
    ]);

    const userMap = new Map(users.map((u) => [u.id, u]));
    const shifts = rawShifts.map((s) => ({
      ...s,
      from_doctor_name: userMap.get(s.from_doctor_id)?.name || null,
      to_doctor_name: userMap.get(s.to_doctor_id)?.name || null
    }));

    res.json({
      ...formatPatient({
        ...row,
        doctor_name: doctor?.name || null,
        doctor_specialty: doctor?.specialty || null
      }),
      documents,
      shifts
    });
  })
);

// Create patient
app.post(
  '/api/patients',
  wrap(async (req, res) => {
    const db = await getDb();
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

    const newPatientId = await getNextId('patients');
    const patientCode = `DM-${1000 + newPatientId}`;
    const meetLink = isEmergencyOnline
      ? body.online_meet_link || `https://meet.documeet.clinic/emg-${1000 + newPatientId}`
      : '';

    const ai = await generatePatientAIInsights(body);
    const feeStatus = body.fee_status || 'unpaid';
    const amountPaid = Number(body.amount_paid || 0);
    const now = new Date().toISOString();
    const paidAt = feeStatus === 'paid' ? now : '';

    const newPatient = {
      id: newPatientId,
      patient_code: patientCode,
      full_name: body.full_name.trim(),
      photo_url: '',
      age: body.age ? Number(body.age) : null,
      age_group: body.age_group || '',
      gender: body.gender || 'Other',
      phone: body.phone || '',
      blood_group: body.blood_group || '',
      allergies: body.allergies || '',
      chief_complaint: body.chief_complaint || '',
      vitals_bp: body.vitals_bp || '',
      vitals_temp: body.vitals_temp || '',
      vitals_pulse: body.vitals_pulse || '',
      vitals_spo2: body.vitals_spo2 || '',
      vitals_weight: body.vitals_weight || '',
      is_emergency_online: isEmergencyOnline,
      online_meet_link: meetLink,
      past_medical_history: body.past_medical_history || '',
      chronic_conditions: body.chronic_conditions || '',
      surgical_history: body.surgical_history || '',
      family_history: body.family_history || '',
      current_medications: body.current_medications || '',
      lifestyle_notes: body.lifestyle_notes || '',
      assigned_doctor_id: body.assigned_doctor_id ? Number(body.assigned_doctor_id) : 1,
      diagnosis: body.diagnosis || '',
      prescription: body.prescription || '',
      doctor_notes: body.doctor_notes || '',
      ai_summary: ai.summary,
      ai_suggestions: JSON.stringify(ai.suggestions),
      consultation_fee: consultationFee,
      emergency_fee: emergencyFee,
      fee_status: feeStatus,
      amount_paid: amountPaid,
      payment_method: body.payment_method || '',
      paid_at: paidAt,
      followup_date: body.followup_date || '',
      followup_note: body.followup_note || '',
      specialist_referral: body.specialist_referral || '',
      specialist_note: body.specialist_note || '',
      followup_dismissed: 0,
      created_by_id: actor.id,
      created_at: now,
      updated_at: now
    };

    await db.collection('patients').insertOne({ ...newPatient });

    if (body.issue_token) {
      const today = new Date().toISOString().slice(0, 10);
      const maxTok = await db
        .collection('tokens')
        .find({ token_date: today }, { projection: { token_number: 1 } })
        .sort({ token_number: -1 })
        .limit(1)
        .toArray();
      const nextTokNum = (maxTok[0]?.token_number || 0) + 1;
      const newTokenId = await getNextId('tokens');

      await db.collection('tokens').insertOne({
        id: newTokenId,
        token_number: nextTokNum,
        token_date: today,
        patient_id: newPatientId,
        doctor_id: body.assigned_doctor_id ? Number(body.assigned_doctor_id) : 1,
        status: 'waiting',
        priority: isEmergencyOnline ? 'emergency' : 'normal',
        is_online: isEmergencyOnline,
        notes: body.chief_complaint || '',
        created_at: now
      });
    }

    res.status(201).json(formatPatient(newPatient));
  })
);

// Update patient
app.put(
  '/api/patients/:id',
  wrap(async (req, res) => {
    const db = await getDb();
    const id = Number(req.params.id);
    const existing = await db.collection('patients').findOne({ id }, NO_ID);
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

    await db.collection('patients').updateOne(
      { id },
      {
        $set: {
          full_name: merged.full_name,
          age: merged.age ? Number(merged.age) : null,
          age_group: merged.age_group || '',
          gender: merged.gender || 'Other',
          phone: merged.phone || '',
          blood_group: merged.blood_group || '',
          allergies: merged.allergies || '',
          chief_complaint: merged.chief_complaint || '',
          vitals_bp: merged.vitals_bp || '',
          vitals_temp: merged.vitals_temp || '',
          vitals_pulse: merged.vitals_pulse || '',
          vitals_spo2: merged.vitals_spo2 || '',
          vitals_weight: merged.vitals_weight || '',
          is_emergency_online: isEmergencyOnline,
          online_meet_link: meetLink,
          past_medical_history: merged.past_medical_history || '',
          chronic_conditions: merged.chronic_conditions || '',
          surgical_history: merged.surgical_history || '',
          family_history: merged.family_history || '',
          current_medications: merged.current_medications || '',
          lifestyle_notes: merged.lifestyle_notes || '',
          assigned_doctor_id: merged.assigned_doctor_id ? Number(merged.assigned_doctor_id) : existing.assigned_doctor_id,
          diagnosis: merged.diagnosis || '',
          prescription: merged.prescription || '',
          doctor_notes: merged.doctor_notes || '',
          ai_summary: aiSummary,
          ai_suggestions: aiSuggestions,
          consultation_fee: Number(merged.consultation_fee ?? existing.consultation_fee),
          emergency_fee: emergencyFee,
          fee_status: feeStatus,
          amount_paid: Number(merged.amount_paid ?? existing.amount_paid),
          payment_method: merged.payment_method || '',
          paid_at: paidAt,
          followup_date: merged.followup_date || '',
          followup_note: merged.followup_note || '',
          specialist_referral: merged.specialist_referral || '',
          specialist_note: merged.specialist_note || '',
          followup_dismissed:
            body.followup_date !== undefined && body.followup_date !== existing.followup_date
              ? 0
              : body.followup_dismissed
              ? 1
              : existing.followup_dismissed,
          updated_at: new Date().toISOString()
        }
      }
    );

    const updated = await db.collection('patients').findOne({ id }, NO_ID);
    const doctor = updated.assigned_doctor_id
      ? await db.collection('users').findOne({ id: updated.assigned_doctor_id }, NO_ID)
      : null;

    res.json(
      formatPatient({
        ...updated,
        doctor_name: doctor?.name || null,
        doctor_specialty: doctor?.specialty || null
      })
    );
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

    const db = await getDb();
    const id = Number(req.params.id);
    const result = await db.collection('patients').deleteOne({ id });
    if (result.deletedCount === 0) return res.status(404).json({ error: 'Patient not found' });

    await Promise.all([
      db.collection('patient_documents').deleteMany({ patient_id: id }),
      db.collection('tokens').deleteMany({ patient_id: id }),
      db.collection('appointments').deleteMany({ patient_id: id }),
      db.collection('patient_shifts').deleteMany({ patient_id: id })
    ]);

    res.json({ deleted: true, id });
  })
);

// Refresh AI insights
app.post(
  '/api/patients/:id/ai-refresh',
  wrap(async (req, res) => {
    const db = await getDb();
    const id = Number(req.params.id);
    const patient = await db.collection('patients').findOne({ id }, NO_ID);
    if (!patient) return res.status(404).json({ error: 'Patient not found' });

    const { mode, prompt, variant } = req.body || {};
    const ai = await generatePatientAIInsights(patient, { mode, prompt, variant });
    await db.collection('patients').updateOne(
      { id },
      {
        $set: {
          ai_summary: ai.summary,
          ai_suggestions: JSON.stringify(ai.suggestions),
          updated_at: new Date().toISOString()
        }
      }
    );
    res.json({ ai_summary: ai.summary, ai_suggestions: ai.suggestions });
  })
);

// Shift patient to another doctor
app.post(
  '/api/patients/:id/shift',
  wrap(async (req, res) => {
    const db = await getDb();
    const id = Number(req.params.id);
    const { to_doctor_id, reason = '' } = req.body || {};
    const patient = await db.collection('patients').findOne({ id }, NO_ID);
    if (!patient) return res.status(404).json({ error: 'Patient not found' });
    if (!to_doctor_id) return res.status(400).json({ error: 'Target doctor is required.' });

    const targetDoctor = await db.collection('users').findOne({ id: Number(to_doctor_id), role: 'doctor' }, NO_ID);
    if (!targetDoctor) return res.status(404).json({ error: 'Target doctor not found.' });

    const shiftId = await getNextId('patient_shifts');
    const now = new Date().toISOString();
    await db.collection('patient_shifts').insertOne({
      id: shiftId,
      patient_id: id,
      from_doctor_id: patient.assigned_doctor_id,
      to_doctor_id: targetDoctor.id,
      reason,
      shifted_at: now
    });

    await db.collection('patients').updateOne(
      { id },
      { $set: { assigned_doctor_id: targetDoctor.id, updated_at: now } }
    );

    const today = new Date().toISOString().slice(0, 10);
    await db.collection('tokens').updateMany(
      { patient_id: id, token_date: today, status: { $in: ['waiting', 'in_consultation'] } },
      {
        $set: {
          doctor_id: targetDoctor.id,
          status: 'waiting',
          notes: reason ? `Shifted: ${reason}` : 'Shifted to another doctor'
        }
      }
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
    const db = await getDb();
    const id = Number(req.params.id);
    const patient = await db.collection('patients').findOne({ id }, NO_ID);
    if (!patient) return res.status(404).json({ error: 'Patient not found' });

    const today = new Date().toISOString().slice(0, 10);
    const tokUpd = await db.collection('tokens').updateMany(
      { patient_id: id, status: { $in: ['waiting', 'in_consultation'] } },
      { $set: { status: 'completed' } }
    );

    if (tokUpd.modifiedCount === 0) {
      const existingCompleted = await db
        .collection('tokens')
        .findOne({ patient_id: id, token_date: today, status: 'completed' }, NO_ID);
      if (!existingCompleted) {
        const maxTok = await db
          .collection('tokens')
          .find({ token_date: today }, { projection: { token_number: 1 } })
          .sort({ token_number: -1 })
          .limit(1)
          .toArray();
        const nextNum = (maxTok[0]?.token_number || 0) + 1;
        const tokId = await getNextId('tokens');
        await db.collection('tokens').insertOne({
          id: tokId,
          token_number: nextNum,
          token_date: today,
          patient_id: id,
          doctor_id: patient.assigned_doctor_id || 1,
          status: 'completed',
          priority: patient.is_emergency_online ? 'emergency' : 'normal',
          is_online: patient.is_emergency_online ? 1 : 0,
          notes: 'Completed consultation',
          created_at: new Date().toISOString()
        });
      }
    }

    await db.collection('appointments').updateMany(
      { patient_id: id, status: { $in: ['scheduled', 'checked_in'] } },
      { $set: { status: 'completed' } }
    );

    const alreadyInConsult = await db
      .collection('tokens')
      .findOne({ token_date: today, status: 'in_consultation' }, NO_ID);

    let nextToken = alreadyInConsult || null;
    if (!alreadyInConsult) {
      const waiting = await db
        .collection('tokens')
        .find({ token_date: today, status: 'waiting' }, NO_ID)
        .toArray();
      waiting.sort((a, b) => {
        const pa = a.priority === 'emergency' ? 0 : 1;
        const pb = b.priority === 'emergency' ? 0 : 1;
        if (pa !== pb) return pa - pb;
        if (a.token_number !== b.token_number) return a.token_number - b.token_number;
        return a.id - b.id;
      });
      nextToken = waiting[0] || null;
      if (nextToken) {
        await db.collection('tokens').updateOne({ id: nextToken.id }, { $set: { status: 'in_consultation' } });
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
    const db = await getDb();
    const id = Number(req.params.id);
    const actor = await getActor(req);
    const patient = await db.collection('patients').findOne({ id }, { projection: { id: 1 } });
    if (!patient) return res.status(404).json({ error: 'Patient not found' });
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    const { storedName } = await saveUploadedFile(req.file, 'documents');
    const docId = await getNextId('patient_documents');
    const doc = {
      id: docId,
      patient_id: id,
      file_name: storedName,
      original_name: req.file.originalname,
      mime_type: req.file.mimetype,
      file_size: req.file.size,
      category: req.body.category || 'Lab Report',
      uploaded_by: actor.name,
      created_at: new Date().toISOString()
    };

    await db.collection('patient_documents').insertOne({ ...doc });
    res.status(201).json(doc);
  })
);

app.delete(
  '/api/documents/:docId',
  wrap(async (req, res) => {
    const db = await getDb();
    const docId = Number(req.params.docId);
    const doc = await db.collection('patient_documents').findOne({ id: docId }, NO_ID);
    if (!doc) return res.status(404).json({ error: 'Document not found' });

    if (doc.file_name.startsWith('http') && process.env.BLOB_READ_WRITE_TOKEN) {
      await del(doc.file_name).catch(() => {});
    } else if (!doc.file_name.startsWith('data:') && !doc.file_name.startsWith('http')) {
      const filePath = path.join(uploadsDir, doc.file_name);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }

    await db.collection('patient_documents').deleteOne({ id: docId });
    res.json({ deleted: true });
  })
);

// Tokens / Queue System
app.get(
  '/api/tokens',
  wrap(async (req, res) => {
    const db = await getDb();
    const date = req.query.date || new Date().toISOString().slice(0, 10);
    const [tokens, patients, users] = await Promise.all([
      db.collection('tokens').find({ token_date: date }, NO_ID).toArray(),
      db.collection('patients').find({}, NO_ID).toArray(),
      db.collection('users').find({}, NO_ID).toArray()
    ]);

    const patMap = new Map(patients.map((p) => [p.id, p]));
    const userMap = new Map(users.map((u) => [u.id, u]));

    const statusOrder = (s) => (s === 'in_consultation' ? 0 : s === 'waiting' ? 1 : 2);
    tokens.sort((a, b) => {
      const sa = statusOrder(a.status);
      const sb = statusOrder(b.status);
      if (sa !== sb) return sa - sb;
      const pa = a.priority === 'emergency' ? 0 : 1;
      const pb = b.priority === 'emergency' ? 0 : 1;
      if (pa !== pb) return pa - pb;
      return a.token_number - b.token_number;
    });

    const rows = tokens.map((t) => {
      const p = patMap.get(t.patient_id);
      const d = userMap.get(t.doctor_id);
      return {
        ...t,
        patient_name: p?.full_name || '',
        patient_code: p?.patient_code || '',
        chief_complaint: p?.chief_complaint || '',
        phone: p?.phone || '',
        is_emergency_online: p?.is_emergency_online || 0,
        online_meet_link: p?.online_meet_link || '',
        fee_status: p?.fee_status || 'unpaid',
        doctor_name: d?.name || ''
      };
    });

    res.json(rows);
  })
);

app.post(
  '/api/tokens',
  wrap(async (req, res) => {
    const db = await getDb();
    const { patient_id, doctor_id, priority = 'normal', is_online = false, notes = '' } = req.body || {};
    if (!patient_id || !doctor_id) return res.status(400).json({ error: 'patient_id and doctor_id are required.' });

    const today = new Date().toISOString().slice(0, 10);
    const maxTok = await db
      .collection('tokens')
      .find({ token_date: today }, { projection: { token_number: 1 } })
      .sort({ token_number: -1 })
      .limit(1)
      .toArray();
    const nextNum = (maxTok[0]?.token_number || 0) + 1;
    const newId = await getNextId('tokens');

    const token = {
      id: newId,
      token_number: nextNum,
      token_date: today,
      patient_id: Number(patient_id),
      doctor_id: Number(doctor_id),
      status: 'waiting',
      priority,
      is_online: is_online ? 1 : 0,
      notes,
      created_at: new Date().toISOString()
    };

    await db.collection('tokens').insertOne({ ...token });
    res.status(201).json(token);
  })
);

app.patch(
  '/api/tokens/:id',
  wrap(async (req, res) => {
    const db = await getDb();
    const id = Number(req.params.id);
    const existing = await db.collection('tokens').findOne({ id }, NO_ID);
    if (!existing) return res.status(404).json({ error: 'Token not found' });

    const { status, priority, doctor_id, notes } = req.body || {};
    await db.collection('tokens').updateOne(
      { id },
      {
        $set: {
          status: status ?? existing.status,
          priority: priority ?? existing.priority,
          doctor_id: doctor_id ? Number(doctor_id) : existing.doctor_id,
          notes: notes ?? existing.notes
        }
      }
    );
    res.json(await db.collection('tokens').findOne({ id }, NO_ID));
  })
);

// Appointments
app.get(
  '/api/appointments',
  wrap(async (req, res) => {
    const db = await getDb();
    const { date = '' } = req.query;
    const filter = date ? { appointment_date: date } : {};

    const [appts, patients, users] = await Promise.all([
      db
        .collection('appointments')
        .find(filter, NO_ID)
        .sort({ appointment_date: 1, time_slot: 1 })
        .toArray(),
      db.collection('patients').find({}, NO_ID).toArray(),
      db.collection('users').find({}, NO_ID).toArray()
    ]);

    const patMap = new Map(patients.map((p) => [p.id, p]));
    const userMap = new Map(users.map((u) => [u.id, u]));

    const rows = appts.map((a) => {
      const p = patMap.get(a.patient_id);
      const d = userMap.get(a.doctor_id);
      return {
        ...a,
        patient_name: p?.full_name || '',
        patient_code: p?.patient_code || '',
        phone: p?.phone || '',
        fee_status: p?.fee_status || 'unpaid',
        doctor_name: d?.name || '',
        doctor_specialty: d?.specialty || ''
      };
    });

    res.json(rows);
  })
);

app.post(
  '/api/appointments',
  wrap(async (req, res) => {
    const db = await getDb();
    const { patient_id, doctor_id, appointment_date, time_slot, consultation_type = 'in_clinic', reason = '' } =
      req.body || {};
    if (!patient_id || !doctor_id || !appointment_date || !time_slot) {
      return res.status(400).json({ error: 'patient_id, doctor_id, appointment_date, and time_slot are required.' });
    }

    const settings = await getSettingsMap();
    if (consultation_type === 'online_emergency') {
      const emgFee = Number(settings.emergency_online_fee || 400);
      const patient = await db.collection('patients').findOne({ id: Number(patient_id) }, NO_ID);
      const meetLink = `https://meet.documeet.clinic/emg-${patient?.patient_code || patient_id}`;
      await db.collection('patients').updateOne(
        { id: Number(patient_id) },
        { $set: { is_emergency_online: 1, emergency_fee: emgFee, online_meet_link: meetLink } }
      );
    }

    const newId = await getNextId('appointments');
    const appt = {
      id: newId,
      patient_id: Number(patient_id),
      doctor_id: Number(doctor_id),
      appointment_date,
      time_slot,
      consultation_type,
      reason,
      status: 'scheduled',
      created_at: new Date().toISOString()
    };

    await db.collection('appointments').insertOne({ ...appt });
    res.status(201).json(appt);
  })
);

app.patch(
  '/api/appointments/:id',
  wrap(async (req, res) => {
    const db = await getDb();
    const id = Number(req.params.id);
    const existing = await db.collection('appointments').findOne({ id }, NO_ID);
    if (!existing) return res.status(404).json({ error: 'Appointment not found' });

    const { status, time_slot, appointment_date, doctor_id } = req.body || {};
    await db.collection('appointments').updateOne(
      { id },
      {
        $set: {
          status: status ?? existing.status,
          time_slot: time_slot ?? existing.time_slot,
          appointment_date: appointment_date ?? existing.appointment_date,
          doctor_id: doctor_id ? Number(doctor_id) : existing.doctor_id
        }
      }
    );
    res.json(await db.collection('appointments').findOne({ id }, NO_ID));
  })
);

app.post(
  '/api/appointments/:id/checkin',
  wrap(async (req, res) => {
    const db = await getDb();
    const id = Number(req.params.id);
    const appt = await db.collection('appointments').findOne({ id }, NO_ID);
    if (!appt) return res.status(404).json({ error: 'Appointment not found' });

    await db.collection('appointments').updateOne({ id }, { $set: { status: 'checked_in' } });

    const today = new Date().toISOString().slice(0, 10);
    const maxTok = await db
      .collection('tokens')
      .find({ token_date: today }, { projection: { token_number: 1 } })
      .sort({ token_number: -1 })
      .limit(1)
      .toArray();
    const nextTokenNum = (maxTok[0]?.token_number || 0) + 1;
    const tokId = await getNextId('tokens');

    const isEmg = appt.consultation_type === 'online_emergency';
    await db.collection('tokens').insertOne({
      id: tokId,
      token_number: nextTokenNum,
      token_date: today,
      patient_id: appt.patient_id,
      doctor_id: appt.doctor_id,
      status: 'waiting',
      priority: isEmg ? 'emergency' : 'normal',
      is_online: isEmg ? 1 : 0,
      notes: appt.reason || 'Checked-in from appointment',
      created_at: new Date().toISOString()
    });

    res.json({ checked_in: true, token_id: tokId, token_number: nextTokenNum });
  })
);

// Text Automations / Macros for Prescriptions
app.get(
  '/api/macros',
  wrap(async (_req, res) => {
    const db = await getDb();
    res.json(
      await db.collection('text_macros').find({}, NO_ID).sort({ category: 1, shortcut: 1 }).toArray()
    );
  })
);

app.post(
  '/api/macros',
  wrap(async (req, res) => {
    const db = await getDb();
    const { shortcut, title, category = 'Medication', content } = req.body || {};
    if (!shortcut || !title || !content) {
      return res.status(400).json({ error: 'shortcut, title, and content are required.' });
    }
    const normalizedShortcut = shortcut.startsWith('/') ? shortcut.trim() : `/${shortcut.trim()}`;
    try {
      const newId = await getNextId('text_macros');
      const macro = {
        id: newId,
        shortcut: normalizedShortcut,
        title: title.trim(),
        category,
        content: content.trim()
      };
      await db.collection('text_macros').insertOne({ ...macro });
      res.status(201).json(macro);
    } catch {
      res.status(400).json({ error: 'Macro shortcut already exists.' });
    }
  })
);

app.delete(
  '/api/macros/:id',
  wrap(async (req, res) => {
    const db = await getDb();
    await db.collection('text_macros').deleteOne({ id: Number(req.params.id) });
    res.json({ deleted: true });
  })
);

// Upload patient profile photo
app.post(
  '/api/patients/:id/photo',
  upload.single('photo'),
  wrap(async (req, res) => {
    const db = await getDb();
    const id = Number(req.params.id);
    const patient = await db.collection('patients').findOne({ id }, { projection: { id: 1 } });
    if (!patient) return res.status(404).json({ error: 'Patient not found' });
    if (!req.file) return res.status(400).json({ error: 'No photo uploaded' });

    const { url: photoUrl } = await saveUploadedFile(req.file, 'patients');
    await db
      .collection('patients')
      .updateOne({ id }, { $set: { photo_url: photoUrl, updated_at: new Date().toISOString() } });
    res.json({ photo_url: photoUrl });
  })
);

// Follow-up Alerts
app.get(
  '/api/followups',
  wrap(async (_req, res) => {
    const db = await getDb();
    const [patients, users] = await Promise.all([
      db
        .collection('patients')
        .find(
          { followup_date: { $exists: true, $nin: ['', null] } },
          {
            projection: {
              _id: 0,
              id: 1,
              patient_code: 1,
              full_name: 1,
              photo_url: 1,
              phone: 1,
              followup_date: 1,
              followup_note: 1,
              followup_dismissed: 1,
              assigned_doctor_id: 1
            }
          }
        )
        .sort({ followup_date: 1 })
        .toArray(),
      db.collection('users').find({}, NO_ID).toArray()
    ]);

    const userMap = new Map(users.map((u) => [u.id, u]));
    const rows = patients.map((p) => ({
      ...p,
      doctor_name: userMap.get(p.assigned_doctor_id)?.name || null
    }));

    res.json(rows);
  })
);

app.patch(
  '/api/patients/:id/followup-dismiss',
  wrap(async (req, res) => {
    const db = await getDb();
    const id = Number(req.params.id);
    await db.collection('patients').updateOne({ id }, { $set: { followup_dismissed: 1 } });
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
