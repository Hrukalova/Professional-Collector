const vacancyKey = ownerId => `professional-collector:vacancy:v1:${ownerId}`;

export function readVacancy(ownerId) {
  try { return localStorage.getItem(vacancyKey(ownerId)) || ''; } catch { return ''; }
}

export function writeVacancy(ownerId, vacancy) {
  localStorage.setItem(vacancyKey(ownerId), vacancy);
}
