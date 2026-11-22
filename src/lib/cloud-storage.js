import { supabase } from './supabase.js';
import { emptyProfile } from './profile-storage.js';
import { validateResumeExport } from './resume-history.js';

function unwrap({ data, error }) {
  if (error) throw error;
  return data;
}

const fromCase = ({ owner_id: ownerId, is_demo: isDemo, created_at: createdAt, updated_at: updatedAt, ...fields }) => ({
  ...fields, ownerId, isDemo, createdAt, updatedAt,
});
const toCase = (ownerId, item) => ({
  owner_id: ownerId, id: item.id, title: item.title, role: item.role, problem: item.problem,
  actions: item.actions, result: item.result, tags: item.tags, evidence: item.evidence,
  is_demo: !!item.isDemo, created_at: item.createdAt ?? '1970-01-01T00:00:00Z',
  updated_at: item.updatedAt ?? item.createdAt ?? '1970-01-01T00:00:00Z',
});
const fromProfile = row => row ? {
  version: 1, firstName: row.first_name, lastName: row.last_name, contacts: row.contacts,
  education: row.education, workExperience: row.work_experience,
} : emptyProfile();
const toProfile = (ownerId, item) => ({
  owner_id: ownerId, first_name: item.firstName, last_name: item.lastName, contacts: item.contacts,
  education: item.education, work_experience: item.workExperience, updated_at: new Date().toISOString(),
});
const fromResume = row => ({
  id: row.id, date: row.created_at, vacancyText: row.vacancy_text,
  selectedCaseIds: row.selected_case_ids, generatedText: row.generated_text, docxName: row.docx_name,
});
const toResume = (ownerId, item) => ({
  owner_id: ownerId, id: item.id, created_at: item.date, vacancy_text: item.vacancyText,
  selected_case_ids: item.selectedCaseIds, generated_text: item.generatedText, docx_name: item.docxName,
});

async function list(table, ownerId) {
  const rows = [];
  const size = 200;
  for (let offset = 0; ; offset += size) {
    const batch = unwrap(await supabase.from(table).select().eq('owner_id', ownerId)
      .order('created_at', { ascending: false }).order('id').range(offset, offset + size - 1));
    rows.push(...batch);
    if (batch.length < size) return rows;
  }
}

export async function loadWorkspace(ownerId) {
  const [cases, profileResult, resumes] = await Promise.all([
    list('cases', ownerId),
    supabase.from('profiles').select().eq('owner_id', ownerId).maybeSingle(),
    list('resumes', ownerId),
  ]);
  const row = unwrap(profileResult);
  return { cases: cases.map(fromCase), profile: fromProfile(row), resumes: resumes.map(fromResume) };
}

export async function saveCase(ownerId, item, existing) {
  const row = toCase(ownerId, item);
  const table = supabase.from('cases');
  const query = existing ? table.update(row).eq('owner_id', ownerId).eq('id', item.id)
    : table.upsert(row, { onConflict: 'owner_id,id' });
  return fromCase(unwrap(await query.select().single()));
}

export async function deleteCase(ownerId, id) {
  unwrap(await supabase.from('cases').delete().eq('owner_id', ownerId).eq('id', id));
}

export async function saveProfile(ownerId, item) {
  return fromProfile(unwrap(await supabase.from('profiles').upsert(toProfile(ownerId, item), { onConflict: 'owner_id' }).select().single()));
}

export async function saveResume(ownerId, item) {
  validateResumeExport(item.generatedText);
  return fromResume(unwrap(await supabase.from('resumes').insert(toResume(ownerId, item)).select().single()));
}
