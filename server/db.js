import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = path.join(__dirname, 'documeet.db');

export const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys = ON;');

export function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT DEFAULT '',
      role TEXT NOT NULL CHECK(role IN ('doctor', 'health_worker')),
      is_owner INTEGER DEFAULT 0,
      specialty TEXT DEFAULT '',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS clinic_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS patients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_code TEXT UNIQUE,
      full_name TEXT NOT NULL,
      photo_url TEXT DEFAULT '',
      age INTEGER,
      gender TEXT DEFAULT 'Other',
      phone TEXT DEFAULT '',
      blood_group TEXT DEFAULT '',
      allergies TEXT DEFAULT '',
      chief_complaint TEXT DEFAULT '',
      vitals_bp TEXT DEFAULT '',
      vitals_temp TEXT DEFAULT '',
      vitals_pulse TEXT DEFAULT '',
      vitals_spo2 TEXT DEFAULT '',
      vitals_weight TEXT DEFAULT '',
      is_emergency_online INTEGER DEFAULT 0,
      online_meet_link TEXT DEFAULT '',
      past_medical_history TEXT DEFAULT '',
      chronic_conditions TEXT DEFAULT '',
      surgical_history TEXT DEFAULT '',
      family_history TEXT DEFAULT '',
      current_medications TEXT DEFAULT '',
      lifestyle_notes TEXT DEFAULT '',
      assigned_doctor_id INTEGER REFERENCES users(id),
      diagnosis TEXT DEFAULT '',
      prescription TEXT DEFAULT '',
      doctor_notes TEXT DEFAULT '',
      ai_summary TEXT DEFAULT '',
      ai_suggestions TEXT DEFAULT '[]',
      consultation_fee REAL DEFAULT 500,
      emergency_fee REAL DEFAULT 0,
      fee_status TEXT DEFAULT 'unpaid' CHECK(fee_status IN ('paid', 'unpaid', 'partial')),
      amount_paid REAL DEFAULT 0,
      payment_method TEXT DEFAULT '',
      paid_at TEXT DEFAULT '',
      followup_date TEXT DEFAULT '',
      followup_note TEXT DEFAULT '',
      followup_dismissed INTEGER DEFAULT 0,
      created_by_id INTEGER,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS patient_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER DEFAULT 0,
      category TEXT DEFAULT 'Lab Report',
      uploaded_by TEXT DEFAULT '',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_number INTEGER NOT NULL,
      token_date TEXT NOT NULL,
      patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      doctor_id INTEGER NOT NULL REFERENCES users(id),
      status TEXT DEFAULT 'waiting' CHECK(status IN ('waiting', 'in_consultation', 'completed', 'shifted', 'cancelled')),
      priority TEXT DEFAULT 'normal' CHECK(priority IN ('normal', 'emergency')),
      is_online INTEGER DEFAULT 0,
      notes TEXT DEFAULT '',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      doctor_id INTEGER NOT NULL REFERENCES users(id),
      appointment_date TEXT NOT NULL,
      time_slot TEXT NOT NULL,
      consultation_type TEXT DEFAULT 'in_clinic' CHECK(consultation_type IN ('in_clinic', 'online_emergency')),
      reason TEXT DEFAULT '',
      status TEXT DEFAULT 'scheduled' CHECK(status IN ('scheduled', 'checked_in', 'completed', 'cancelled')),
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS text_macros (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      shortcut TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      content TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS patient_shifts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      from_doctor_id INTEGER REFERENCES users(id),
      to_doctor_id INTEGER NOT NULL REFERENCES users(id),
      reason TEXT DEFAULT '',
      shifted_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Ensure password_hash & profile columns exist on pre-existing DBs
  const userCols = db.prepare('PRAGMA table_info(users)').all();
  const extraUserCols = [
    ['password_hash', "TEXT DEFAULT ''"],
    ['first_name', "TEXT DEFAULT ''"],
    ['middle_name', "TEXT DEFAULT ''"],
    ['last_name', "TEXT DEFAULT ''"],
    ['dob', "TEXT DEFAULT ''"],
    ['gender', "TEXT DEFAULT 'Male'"],
    ['phone', "TEXT DEFAULT ''"],
    ['whatsapp', "TEXT DEFAULT ''"],
    ['photo_url', "TEXT DEFAULT ''"],
    ['degree', "TEXT DEFAULT 'MBBS, MD'"],
    ['registration_number', "TEXT DEFAULT 'MMC-2016-0989'"],
    ['work_experience', "TEXT DEFAULT '10'"],
    ['research_experience', "TEXT DEFAULT '4'"],
    ['work_experience_details', "TEXT DEFAULT ''"],
    ['signature_data', "TEXT DEFAULT ''"]
  ];
  for (const [col, def] of extraUserCols) {
    if (!userCols.some((c) => c.name === col)) {
      db.exec(`ALTER TABLE users ADD COLUMN ${col} ${def}`);
    }
  }
  const patCols = db.prepare('PRAGMA table_info(patients)').all();
  if (!patCols.some((c) => c.name === 'photo_url')) {
    db.exec("ALTER TABLE patients ADD COLUMN photo_url TEXT DEFAULT ''");
  }

  seedInitialData();

  // Ensure primary owner doctor is named Dr. Pankaj Suralkar
  db.prepare("UPDATE users SET name = 'Dr. Pankaj Suralkar' WHERE id = 1 AND is_owner = 1 AND name = 'Dr. Aarav Mehta'").run();

  // Backfill any seeded user missing a password hash with default demo password
  const emptyPwUsers = db.prepare("SELECT id FROM users WHERE password_hash IS NULL OR password_hash = ''").all();
  if (emptyPwUsers.length > 0) {
    const defaultHash = hashPassword('password123');
    const upd = db.prepare('UPDATE users SET password_hash = ? WHERE id = ?');
    for (const u of emptyPwUsers) upd.run(defaultHash, u.id);
  }
}

function seedInitialData() {
  const userCount = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  if (userCount === 0) {
    const defaultHash = hashPassword('password123');
    const insertUser = db.prepare(
      'INSERT INTO users (name, email, password_hash, role, is_owner, specialty) VALUES (?, ?, ?, ?, ?, ?)'
    );
    insertUser.run('Dr. Pankaj Suralkar', 'pankaj@documeet.clinic', defaultHash, 'doctor', 1, 'General Physician & Clinic Owner');
    insertUser.run('Dr. Priya Nair', 'priya@documeet.clinic', defaultHash, 'doctor', 0, 'Internal Medicine & Pediatrics');
    insertUser.run('Dr. Rohan Kulkarni', 'rohan@documeet.clinic', defaultHash, 'doctor', 0, 'Orthopedics & Emergency');
    insertUser.run('Ananya Sharma', 'ananya@documeet.clinic', defaultHash, 'health_worker', 0, 'Senior Health Worker');
  }

  const settingCount = db.prepare('SELECT COUNT(*) as c FROM clinic_settings').get().c;
  if (settingCount === 0) {
    const insertSetting = db.prepare('INSERT INTO clinic_settings (key, value) VALUES (?, ?)');
    insertSetting.run('hw_can_delete_patient', 'false');
    insertSetting.run('default_consultation_fee', '500');
    insertSetting.run('emergency_online_fee', '400');
    insertSetting.run('currency_symbol', '₹');
    insertSetting.run('clinic_name', 'DocU Meet Clinic');
  }

  const macroCount = db.prepare('SELECT COUNT(*) as c FROM text_macros').get().c;
  if (macroCount === 0) {
    const insertMacro = db.prepare(
      'INSERT INTO text_macros (shortcut, title, category, content) VALUES (?, ?, ?, ?)'
    );
    insertMacro.run('/fever', 'Antipyretic Standard', 'Medication', 'Tab. Paracetamol 650mg — 1 tab SOS / TDS after food for 3 days (if temp > 100°F)');
    insertMacro.run('/amox', 'Amoxicillin Course', 'Medication', 'Cap. Amoxicillin + Clavulanate 625mg — 1 tab BD after meals for 5 days');
    insertMacro.run('/gastro', 'PPI + Antacid', 'Medication', 'Tab. Pantoprazole 40mg — 1 tab OD before breakfast for 7 days');
    insertMacro.run('/cough', 'Cough & Cold Relief', 'Medication', 'Syp. Ambroxol + Levosalbutamol — 10ml TDS for 5 days + Steam inhalation BD');
    insertMacro.run('/bp', 'Hypertension Check', 'Investigation', 'Advise: 7-day home BP chart (morning/evening), ECG, Lipid Profile, Serum Creatinine');
    insertMacro.run('/cbc', 'Routine Fever Panel', 'Investigation', 'Investigations: CBC with ESR, CRP, Urine Routine, Malaria/Dengue NS1 if fever > 3 days');
    insertMacro.run('/hydrate', 'Hydration & Rest', 'Advice', 'Advice: Drink 3L fluids/ORS daily, light home-cooked diet, avoid cold beverages, adequate rest');
    insertMacro.run('/fu7', 'Follow-up 7 Days', 'Follow-up', 'Follow-up after 7 days with investigation reports. Visit immediately if red-flag symptoms appear.');
  }

  const patientCount = db.prepare('SELECT COUNT(*) as c FROM patients').get().c;
  if (patientCount === 0) {
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

    const insertPatient = db.prepare(`
      INSERT INTO patients (
        patient_code, full_name, age, gender, phone, blood_group, allergies,
        chief_complaint, vitals_bp, vitals_temp, vitals_pulse, vitals_spo2, vitals_weight,
        is_emergency_online, online_meet_link, past_medical_history, chronic_conditions,
        current_medications, assigned_doctor_id, diagnosis, prescription,
        ai_summary, ai_suggestions, consultation_fee, emergency_fee, fee_status, amount_paid,
        followup_date, followup_note, created_by_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertPatient.run(
      'DM-1001', 'Rajesh Verma', 48, 'Male', '+91 98765 43210', 'B+', 'Penicillin',
      'Persistent headache, dizziness, and elevated BP readings for 3 days',
      '158/96', '98.4°F', '88 bpm', '98%', '78 kg',
      0, '', 'Diagnosed with mild hypertension 2 years ago; irregular medication', 'Hypertension',
      'Amlodipine 5mg OD', 1, 'Uncontrolled Essential Hypertension', '1. Tab. Amlodipine 5mg OD\n2. Low-salt diet, daily BP log',
      '48M with known hypertension (irregular meds) presenting with 3-day headache, dizziness, and BP 158/96 mmHg. Penicillin allergy noted.',
      JSON.stringify([
        'Elevated BP (158/96) with headache/dizziness — rule out hypertensive urgency & check fundoscopy/ECG.',
        'Note documented Penicillin allergy before prescribing any beta-lactam.',
        'Order baseline Renal Function Test (RFT), Electrolytes, and Lipid Profile.'
      ]),
      500, 0, 'paid', 500,
      today, 'Review BP chart and RFT/ECG reports', 4
    );

    insertPatient.run(
      'DM-1002', 'Meera Krishnan', 32, 'Female', '+91 98112 77889', 'O+', 'None known',
      'High-grade fever (102.4°F) with chills, dry cough, and body ache since 2 days',
      '112/74', '102.4°F', '106 bpm', '97%', '59 kg',
      1, 'https://meet.documeet.clinic/emg-1002', 'No prior hospitalizations', 'None',
      'Paracetamol 500mg taken 4 hours ago', 1, '', '',
      '32F emergency online consult with 2-day high fever (102.4°F), tachycardia (106 bpm), chills, and dry cough.',
      JSON.stringify([
        'High fever + tachycardia (106 bpm): assess hydration status and respiratory rate on video.',
        'Consider viral URI / influenza vs early bacterial LRTI; advise CBC + CRP if fever persists >72h.',
        'Red flags to counsel: breathlessness, SpO2 < 94%, persistent vomiting.'
      ]),
      500, 400, 'unpaid', 0,
      '', '', 4
    );

    insertPatient.run(
      'DM-1003', 'Kabir Deshmukh', 61, 'Male', '+91 97654 11223', 'A+', 'Sulfa drugs',
      'Right knee pain and swelling after minor stair slip yesterday',
      '130/82', '98.6°F', '76 bpm', '99%', '82 kg',
      0, '', 'Type 2 Diabetes Mellitus (controlled on Metformin)', 'Type 2 Diabetes',
      'Metformin 500mg BD', 3, '', '',
      '61M with Type 2 DM presenting with acute right knee pain and swelling post minor trauma. Sulfa allergy noted.',
      JSON.stringify([
        'Examine for joint effusion, ligamentous stability, and weight-bearing tolerance.',
        'Order X-Ray Right Knee (AP/Lateral) to rule out hairline fracture.',
        'Avoid NSAIDs if renal function unknown; prefer topical analgesics / Paracetamol.'
      ]),
      500, 0, 'partial', 250,
      yesterday, 'Overdue follow-up: check X-ray and swelling reduction', 4
    );

    // Seed tokens for today
    const insertToken = db.prepare(
      'INSERT INTO tokens (token_number, token_date, patient_id, doctor_id, status, priority, is_online, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    insertToken.run(1, today, 2, 1, 'waiting', 'emergency', 1, 'Emergency Online Consultation');
    insertToken.run(2, today, 1, 1, 'in_consultation', 'normal', 0, 'Follow-up BP check');
    insertToken.run(3, today, 3, 3, 'waiting', 'normal', 0, 'Ortho evaluation');

    // Seed appointments for today
    const insertAppt = db.prepare(
      'INSERT INTO appointments (patient_id, doctor_id, appointment_date, time_slot, consultation_type, reason, status) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    insertAppt.run(1, 1, today, '10:30 AM', 'in_clinic', 'BP Follow-up & Report Review', 'checked_in');
    insertAppt.run(2, 1, today, '11:00 AM', 'online_emergency', 'High fever emergency video consult', 'checked_in');
    insertAppt.run(3, 3, today, '12:00 PM', 'in_clinic', 'Right knee swelling post slip', 'scheduled');
  }
}
