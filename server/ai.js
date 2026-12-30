/**
 * Clinical AI Summary & Suggestion Engine for DocU Meet.
 * Uses rule-based clinical triage + optional Gemini API if GEMINI_API_KEY is set in env.
 */
export async function generatePatientAIInsights(patient, options = {}) {
  const { mode = 'default', prompt: doctorPrompt = '', variant = 0 } = options;
  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey) {
    try {
      const modeInstruction =
        mode === 'alternative'
          ? `The doctor is asking for BETTER ALTERNATIVE clinical solutions (attempt #${variant + 1}). Provide a fresh perspective, alternative treatment/management pathways, non-pharmacological options, or alternative differential diagnoses.`
          : mode === 'deeper'
          ? `The doctor needs MORE CLINICAL HELP. Provide deeper diagnostic workup steps, specific red-flag criteria, and practical patient counseling points.`
          : '';

      const customInstruction = doctorPrompt?.trim()
        ? `\nDoctor's specific question: "${doctorPrompt.trim()}". Address this directly in the summary and suggestions.`
        : '';

      const prompt = `You are a clinical decision-support assistant for a doctor in DocU Meet clinic.
Based ONLY on the patient's quick information below, return valid JSON with two keys:
- "summary": a concise 1-2 sentence clinical summary of the patient.
- "suggestions": an array of 3-4 short, actionable clinical suggestions (differential considerations, vital red flags, recommended checks/labs, allergy precautions).
${modeInstruction}${customInstruction}

Patient Quick Info:
Name: ${patient.full_name}, Age: ${patient.age || 'N/A'}, Gender: ${patient.gender || 'N/A'}
Chief Complaint: ${patient.chief_complaint || 'Not specified'}
Vitals: BP=${patient.vitals_bp || 'N/A'}, Temp=${patient.vitals_temp || 'N/A'}, Pulse=${patient.vitals_pulse || 'N/A'}, SpO2=${patient.vitals_spo2 || 'N/A'}, Weight=${patient.vitals_weight || 'N/A'}
Allergies: ${patient.allergies || 'None'}
Chronic Conditions: ${patient.chronic_conditions || 'None'}
Current Medications: ${patient.current_medications || 'None'}
Emergency Online: ${patient.is_emergency_online ? 'Yes' : 'No'}`;

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json' }
          })
        }
      );
      if (res.ok) {
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) {
          const parsed = JSON.parse(text);
          if (parsed.summary && Array.isArray(parsed.suggestions)) {
            return parsed;
          }
        }
      }
    } catch {
      // Fall back to deterministic clinical engine
    }
  }

  return buildRuleBasedInsights(patient, { mode, prompt: doctorPrompt, variant });
}

function buildRuleBasedInsights(p, options = {}) {
  const { mode = 'default', prompt: doctorPrompt = '', variant = 0 } = options;
  const ageStr = p.age ? `${p.age}${p.gender ? p.gender[0].toUpperCase() : ''}` : (p.gender || 'Patient');
  const complaint = (p.chief_complaint || 'general consultation').trim();
  const allergies = (p.allergies || '').trim();
  const chronic = (p.chronic_conditions || '').trim();

  const summaryParts = [`${ageStr} presenting with ${complaint}.`];
  const vitalNotes = [];
  if (p.vitals_bp) vitalNotes.push(`BP ${p.vitals_bp}`);
  if (p.vitals_temp) vitalNotes.push(`Temp ${p.vitals_temp}`);
  if (p.vitals_pulse) vitalNotes.push(`Pulse ${p.vitals_pulse}`);
  if (p.vitals_spo2) vitalNotes.push(`SpO2 ${p.vitals_spo2}`);
  if (vitalNotes.length > 0) {
    summaryParts.push(`Vitals: ${vitalNotes.join(', ')}.`);
  }
  if (chronic && chronic.toLowerCase() !== 'none') {
    summaryParts.push(`Known history: ${chronic}.`);
  }
  if (allergies && allergies.toLowerCase() !== 'none' && allergies.toLowerCase() !== 'none known') {
    summaryParts.push(`Allergy alert: ${allergies}.`);
  }

  const suggestions = [];
  const lowerComplaint = complaint.toLowerCase();

  // Vital sign checks
  if (p.vitals_bp) {
    const bpMatch = p.vitals_bp.match(/(\d+)\s*\/\s*(\d+)/);
    if (bpMatch) {
      const sys = Number(bpMatch[1]);
      const dia = Number(bpMatch[2]);
      if (sys >= 140 || dia >= 90) {
        suggestions.push(`Elevated BP (${p.vitals_bp}): recheck after 5 min rest; evaluate for end-organ symptoms or medication adherence.`);
      } else if (sys < 90 || dia < 60) {
        suggestions.push(`Low BP (${p.vitals_bp}): assess hydration, orthostatic symptoms, and acute sepsis/bleeding risk.`);
      }
    }
  }

  if (p.vitals_temp) {
    const tempVal = parseFloat(p.vitals_temp);
    if (!Number.isNaN(tempVal) && (tempVal >= 100.4 || (tempVal >= 38 && tempVal < 45))) {
      suggestions.push(`Febrile presentation (${p.vitals_temp}): check duration, localizing signs, and consider CBC/CRP if >72 hours.`);
    }
  }

  if (p.vitals_spo2) {
    const spo2Val = parseFloat(p.vitals_spo2);
    if (!Number.isNaN(spo2Val) && spo2Val < 95) {
      suggestions.push(`Low SpO2 (${p.vitals_spo2}): prioritize respiratory exam, chest auscultation, and oxygen/ER escalation if <92%.`);
    }
  }

  // Complaint-based clinical suggestions
  if (/fever|chills|cough|cold|throat|flu/.test(lowerComplaint)) {
    suggestions.push('Differentiate viral URI vs bacterial/dengue/malaria etiology; screen for red flags (dyspnea, persistent vomiting).');
  } else if (/chest|breath|palpitation|cardiac/.test(lowerComplaint)) {
    suggestions.push('Cardiopulmonary red flag: obtain 12-lead ECG, troponin/D-dimer as indicated, and assess exertional triggers.');
  } else if (/headache|dizz|vertigo|migraine/.test(lowerComplaint)) {
    suggestions.push('Perform focused neurological exam; rule out hypertensive spike, dehydration, or central causes.');
  } else if (/pain|knee|back|joint|swelling|injury|slip/.test(lowerComplaint)) {
    suggestions.push('Assess range of motion, tenderness, and neurovascular status; consider X-ray if trauma or weight-bearing pain.');
  } else if (/stomach|abdom|nausea|vomit|diarrh|acidity/.test(lowerComplaint)) {
    suggestions.push('Check abdominal tenderness/guarding, hydration status, and dietary/medication triggers.');
  }

  if (allergies && allergies.toLowerCase() !== 'none' && allergies.toLowerCase() !== 'none known') {
    suggestions.push(`Allergy precaution: avoid ${allergies} and cross-reactive drug classes when prescribing.`);
  }

  if (p.is_emergency_online) {
    suggestions.push('Emergency Online Consult: verify patient location/emergency contact and share clear ER red-flag instructions.');
  }

  if (suggestions.length === 0) {
    suggestions.push('Review complete vitals, medication reconciliation, and relevant lab/imaging history before finalizing Rx.');
    suggestions.push('Set a follow-up reminder if symptoms do not improve within 48–72 hours.');
  }

  if (mode === 'alternative') {
    const altSets = [
      [
        `Alternative approach: consider conservative symptom-relief first (hydration, rest, targeted topical/non-NSAID support) if red flags are absent.`,
        `Cross-check for drug-free or step-down options before escalating dosage, keeping ${allergies || 'patient tolerance'} in mind.`,
        `If first-line response is suboptimal in 48h, switch class or add targeted diagnostic confirmation before empiric therapy.`
      ],
      [
        `Second-line strategy: evaluate combination vs monotherapy based on symptom severity and ${chronic || 'baseline comorbidities'}.`,
        `Consider targeted lab/imaging confirmation (${/pain|joint|hand|back/.test(lowerComplaint) ? 'X-ray / inflammatory markers' : 'CBC / basic metabolic panel'}) to narrow the differential.`,
        `Schedule an early 48–72h review or tele-check-in to assess response and adjust the plan safely.`
      ],
      [
        `Specialist-aligned alternative: rule out referred or atypical causes of "${complaint}" before committing to long-term medication.`,
        `Pair short-course symptomatic relief with preventive lifestyle/ergonomic guidance to reduce recurrence.`,
        `Document clear return precautions so the patient knows when to seek urgent evaluation.`
      ]
    ];
    const picked = altSets[variant % altSets.length];
    return {
      summary: `Alternative clinical plan for ${ageStr} (${complaint}): ${picked[0]}`,
      suggestions: [...picked, ...(allergies && allergies.toLowerCase() !== 'none' ? [`Allergy guard: strictly avoid ${allergies}.`] : [])].slice(0, 4)
    };
  }

  if (mode === 'deeper' || doctorPrompt?.trim()) {
    const extra = [];
    if (doctorPrompt?.trim()) {
      extra.push(`Regarding "${doctorPrompt.trim()}": correlate with ${complaint}${vitalNotes.length ? ` (${vitalNotes.join(', ')})` : ''} and verify against ${allergies || 'no reported allergies'}.`);
    }
    extra.push(`Workup checklist: confirm symptom onset/progression, prior self-medication, and baseline organ function if prescribing systemic therapy.`);
    extra.push(`Red-flag counseling: advise immediate review for worsening pain, high fever, breathlessness, or new neurological/systemic signs.`);
    extra.push(`Follow-up plan: reassess within 48–72 hours or earlier if symptoms escalate.`);
    return {
      summary: summaryParts.join(' '),
      suggestions: extra.slice(0, 4)
    };
  }

  return {
    summary: summaryParts.join(' '),
    suggestions: suggestions.slice(0, 4)
  };
}
