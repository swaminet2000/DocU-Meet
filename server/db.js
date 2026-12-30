import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoClient } from 'mongodb';
import { createLocalDb } from './localDb.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadEnvFiles() {
  const candidates = [
    path.resolve(__dirname, '../.env'),
    path.resolve(__dirname, '../.env.local'),
    path.resolve(__dirname, '.env'),
    path.resolve(__dirname, '.env.local')
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (key && !(key in process.env)) {
        process.env[key] = val;
      }
    }
  }
}

loadEnvFiles();

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, key] = stored.split(':');
  const keyBuf = Buffer.from(key, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  return keyBuf.length === derivedBuf.length && crypto.timingSafeEqual(keyBuf, derivedBuf);
}

const getMongoUri = () => process.env.MONGODB_URI || process.env.MONGO_URL || '';

export async function getDb() {
  const uri = getMongoUri();
  if (!uri) {
    if (!globalThis.__documeetLocalDb) {
      console.warn(
        process.env.VERCEL
          ? 'MONGODB_URI not set — using ephemeral /tmp JSON store on Vercel.'
          : 'MONGODB_URI not set — using local JSON store (server/local-db.json).'
      );
      globalThis.__documeetLocalDb = createLocalDb();
    }
    return globalThis.__documeetLocalDb;
  }

  if (!globalThis.__documeetMongoClientPromise) {
    const client = new MongoClient(uri, { maxPoolSize: 10 });
    globalThis.__documeetMongoClientPromise = client.connect().catch((err) => {
      globalThis.__documeetMongoClientPromise = null;
      throw err;
    });
  }

  const client = await globalThis.__documeetMongoClientPromise;
  const dbName = process.env.MONGODB_DB || 'documeet';
  return client.db(dbName);
}

export async function getNextId(name) {
  const db = await getDb();
  const res = await db.collection('counters').findOneAndUpdate(
    { _id: name },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' }
  );
  return Number(res.seq);
}

async function setCounterAtLeast(name, value) {
  const db = await getDb();
  await db.collection('counters').updateOne(
    { _id: name },
    { $max: { seq: value } },
    { upsert: true }
  );
}

export async function initDb() {
  const db = await getDb();

  await Promise.all([
    db.collection('users').createIndex({ id: 1 }, { unique: true }),
    db.collection('users').createIndex({ email: 1 }, { unique: true }),
    db.collection('clinic_settings').createIndex({ key: 1 }, { unique: true }),
    db.collection('patients').createIndex({ id: 1 }, { unique: true }),
    db.collection('patients').createIndex({ patient_code: 1 }, { unique: true }),
    db.collection('patient_documents').createIndex({ id: 1 }, { unique: true }),
    db.collection('tokens').createIndex({ id: 1 }, { unique: true }),
    db.collection('appointments').createIndex({ id: 1 }, { unique: true }),
    db.collection('text_macros').createIndex({ id: 1 }, { unique: true }),
    db.collection('text_macros').createIndex({ shortcut: 1 }, { unique: true }),
    db.collection('patient_shifts').createIndex({ id: 1 }, { unique: true })
  ]);

  await seedInitialData(db);
}

async function seedInitialData(db) {
  const now = new Date().toISOString();

  const userCount = await db.collection('users').countDocuments();
  if (userCount === 0) {
    const defaultHash = hashPassword('password123');
    const baseProfile = {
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
      created_at: now
    };
    await db.collection('users').insertMany([
      { ...baseProfile, id: 1, name: 'Dr. Pankaj Suralkar', email: 'pankaj@documeet.clinic', password_hash: defaultHash, role: 'doctor', is_owner: 1, specialty: 'General Physician & Clinic Owner' },
      { ...baseProfile, id: 2, name: 'Dr. Priya Nair', email: 'priya@documeet.clinic', password_hash: defaultHash, role: 'doctor', is_owner: 0, specialty: 'Internal Medicine & Pediatrics' },
      { ...baseProfile, id: 3, name: 'Dr. Rohan Kulkarni', email: 'rohan@documeet.clinic', password_hash: defaultHash, role: 'doctor', is_owner: 0, specialty: 'Orthopedics & Emergency' },
      { ...baseProfile, id: 4, name: 'Ananya Sharma', email: 'ananya@documeet.clinic', password_hash: defaultHash, role: 'health_worker', is_owner: 0, specialty: 'Senior Health Worker' }
    ]);
    await setCounterAtLeast('users', 4);
  }

  const settingCount = await db.collection('clinic_settings').countDocuments();
  if (settingCount === 0) {
    await db.collection('clinic_settings').insertMany([
      { key: 'hw_can_delete_patient', value: 'false' },
      { key: 'default_consultation_fee', value: '500' },
      { key: 'emergency_online_fee', value: '400' },
      { key: 'currency_symbol', value: '₹' },
      { key: 'clinic_name', value: 'DocU Meet Clinic' }
    ]);
  }

  const macroCount = await db.collection('text_macros').countDocuments();
  if (macroCount === 0) {
    await db.collection('text_macros').insertMany([
      { id: 1, shortcut: '/fever', title: 'Antipyretic Standard', category: 'Medication', content: 'Tab. Paracetamol 650mg — 1 tab SOS / TDS after food for 3 days (if temp > 100°F)' },
      { id: 2, shortcut: '/amox', title: 'Amoxicillin Course', category: 'Medication', content: 'Cap. Amoxicillin + Clavulanate 625mg — 1 tab BD after meals for 5 days' },
      { id: 3, shortcut: '/gastro', title: 'PPI + Antacid', category: 'Medication', content: 'Tab. Pantoprazole 40mg — 1 tab OD before breakfast for 7 days' },
      { id: 4, shortcut: '/cough', title: 'Cough & Cold Relief', category: 'Medication', content: 'Syp. Ambroxol + Levosalbutamol — 10ml TDS for 5 days + Steam inhalation BD' },
      { id: 5, shortcut: '/bp', title: 'Hypertension Check', category: 'Investigation', content: 'Advise: 7-day home BP chart (morning/evening), ECG, Lipid Profile, Serum Creatinine' },
      { id: 6, shortcut: '/cbc', title: 'Routine Fever Panel', category: 'Investigation', content: 'Investigations: CBC with ESR, CRP, Urine Routine, Malaria/Dengue NS1 if fever > 3 days' },
      { id: 7, shortcut: '/hydrate', title: 'Hydration & Rest', category: 'Advice', content: 'Advice: Drink 3L fluids/ORS daily, light home-cooked diet, avoid cold beverages, adequate rest' },
      { id: 8, shortcut: '/fu7', title: 'Follow-up 7 Days', category: 'Follow-up', content: 'Follow-up after 7 days with investigation reports. Visit immediately if red-flag symptoms appear.' }
    ]);
    await setCounterAtLeast('text_macros', 8);
  }

  const patientCount = await db.collection('patients').countDocuments();
  if (patientCount === 0) {
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

    await db.collection('patients').insertMany([
      {
        id: 1,
        patient_code: 'DM-1001',
        full_name: 'Rajesh Verma',
        photo_url: '',
        age: 48,
        gender: 'Male',
        phone: '+91 98765 43210',
        blood_group: 'B+',
        allergies: 'Penicillin',
        chief_complaint: 'Persistent headache, dizziness, and elevated BP readings for 3 days',
        vitals_bp: '158/96',
        vitals_temp: '98.4°F',
        vitals_pulse: '88 bpm',
        vitals_spo2: '98%',
        vitals_weight: '78 kg',
        is_emergency_online: 0,
        online_meet_link: '',
        past_medical_history: 'Diagnosed with mild hypertension 2 years ago; irregular medication',
        chronic_conditions: 'Hypertension',
        surgical_history: '',
        family_history: '',
        current_medications: 'Amlodipine 5mg OD',
        lifestyle_notes: '',
        assigned_doctor_id: 1,
        diagnosis: 'Uncontrolled Essential Hypertension',
        prescription: '1. Tab. Amlodipine 5mg OD\n2. Low-salt diet, daily BP log',
        doctor_notes: '',
        ai_summary: '48M with known hypertension (irregular meds) presenting with 3-day headache, dizziness, and BP 158/96 mmHg. Penicillin allergy noted.',
        ai_suggestions: JSON.stringify([
          'Elevated BP (158/96) with headache/dizziness — rule out hypertensive urgency & check fundoscopy/ECG.',
          'Note documented Penicillin allergy before prescribing any beta-lactam.',
          'Order baseline Renal Function Test (RFT), Electrolytes, and Lipid Profile.'
        ]),
        consultation_fee: 500,
        emergency_fee: 0,
        fee_status: 'paid',
        amount_paid: 500,
        payment_method: '',
        paid_at: now,
        followup_date: today,
        followup_note: 'Review BP chart and RFT/ECG reports',
        followup_dismissed: 0,
        created_by_id: 4,
        created_at: now,
        updated_at: now
      },
      {
        id: 2,
        patient_code: 'DM-1002',
        full_name: 'Meera Krishnan',
        photo_url: '',
        age: 32,
        gender: 'Female',
        phone: '+91 98112 77889',
        blood_group: 'O+',
        allergies: 'None known',
        chief_complaint: 'High-grade fever (102.4°F) with chills, dry cough, and body ache since 2 days',
        vitals_bp: '112/74',
        vitals_temp: '102.4°F',
        vitals_pulse: '106 bpm',
        vitals_spo2: '97%',
        vitals_weight: '59 kg',
        is_emergency_online: 1,
        online_meet_link: 'https://meet.documeet.clinic/emg-1002',
        past_medical_history: 'No prior hospitalizations',
        chronic_conditions: 'None',
        surgical_history: '',
        family_history: '',
        current_medications: 'Paracetamol 500mg taken 4 hours ago',
        lifestyle_notes: '',
        assigned_doctor_id: 1,
        diagnosis: '',
        prescription: '',
        doctor_notes: '',
        ai_summary: '32F emergency online consult with 2-day high fever (102.4°F), tachycardia (106 bpm), chills, and dry cough.',
        ai_suggestions: JSON.stringify([
          'High fever + tachycardia (106 bpm): assess hydration status and respiratory rate on video.',
          'Consider viral URI / influenza vs early bacterial LRTI; advise CBC + CRP if fever persists >72h.',
          'Red flags to counsel: breathlessness, SpO2 < 94%, persistent vomiting.'
        ]),
        consultation_fee: 500,
        emergency_fee: 400,
        fee_status: 'unpaid',
        amount_paid: 0,
        payment_method: '',
        paid_at: '',
        followup_date: '',
        followup_note: '',
        followup_dismissed: 0,
        created_by_id: 4,
        created_at: now,
        updated_at: now
      },
      {
        id: 3,
        patient_code: 'DM-1003',
        full_name: 'Kabir Deshmukh',
        photo_url: '',
        age: 61,
        gender: 'Male',
        phone: '+91 97654 11223',
        blood_group: 'A+',
        allergies: 'Sulfa drugs',
        chief_complaint: 'Right knee pain and swelling after minor stair slip yesterday',
        vitals_bp: '130/82',
        vitals_temp: '98.6°F',
        vitals_pulse: '76 bpm',
        vitals_spo2: '99%',
        vitals_weight: '82 kg',
        is_emergency_online: 0,
        online_meet_link: '',
        past_medical_history: 'Type 2 Diabetes Mellitus (controlled on Metformin)',
        chronic_conditions: 'Type 2 Diabetes',
        surgical_history: '',
        family_history: '',
        current_medications: 'Metformin 500mg BD',
        lifestyle_notes: '',
        assigned_doctor_id: 3,
        diagnosis: '',
        prescription: '',
        doctor_notes: '',
        ai_summary: '61M with Type 2 DM presenting with acute right knee pain and swelling post minor trauma. Sulfa allergy noted.',
        ai_suggestions: JSON.stringify([
          'Examine for joint effusion, ligamentous stability, and weight-bearing tolerance.',
          'Order X-Ray Right Knee (AP/Lateral) to rule out hairline fracture.',
          'Avoid NSAIDs if renal function unknown; prefer topical analgesics / Paracetamol.'
        ]),
        consultation_fee: 500,
        emergency_fee: 0,
        fee_status: 'partial',
        amount_paid: 250,
        payment_method: '',
        paid_at: '',
        followup_date: yesterday,
        followup_note: 'Overdue follow-up: check X-ray and swelling reduction',
        followup_dismissed: 0,
        created_by_id: 4,
        created_at: now,
        updated_at: now
      }
    ]);
    await setCounterAtLeast('patients', 3);

    await db.collection('tokens').insertMany([
      { id: 1, token_number: 1, token_date: today, patient_id: 2, doctor_id: 1, status: 'waiting', priority: 'emergency', is_online: 1, notes: 'Emergency Online Consultation', created_at: now },
      { id: 2, token_number: 2, token_date: today, patient_id: 1, doctor_id: 1, status: 'in_consultation', priority: 'normal', is_online: 0, notes: 'Follow-up BP check', created_at: now },
      { id: 3, token_number: 3, token_date: today, patient_id: 3, doctor_id: 3, status: 'waiting', priority: 'normal', is_online: 0, notes: 'Ortho evaluation', created_at: now }
    ]);
    await setCounterAtLeast('tokens', 3);

    await db.collection('appointments').insertMany([
      { id: 1, patient_id: 1, doctor_id: 1, appointment_date: today, time_slot: '10:30 AM', consultation_type: 'in_clinic', reason: 'BP Follow-up & Report Review', status: 'checked_in', created_at: now },
      { id: 2, patient_id: 2, doctor_id: 1, appointment_date: today, time_slot: '11:00 AM', consultation_type: 'online_emergency', reason: 'High fever emergency video consult', status: 'checked_in', created_at: now },
      { id: 3, patient_id: 3, doctor_id: 3, appointment_date: today, time_slot: '12:00 PM', consultation_type: 'in_clinic', reason: 'Right knee swelling post slip', status: 'scheduled', created_at: now }
    ]);
    await setCounterAtLeast('appointments', 3);
  }
}
