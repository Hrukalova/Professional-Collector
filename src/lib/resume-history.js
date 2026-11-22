const text = value => typeof value === 'string';
export const resumeHeadings = { work: 'Опыт работы', education: 'Образование', projects: 'Проекты', skills: 'Навыки' };

export function resumeContent(profile, draft) {
  function records(items, fields) {
    return items.map(item => ({
      id: item.id,
      heading: fields.map(field => item[field]).filter(Boolean).join(' · '),
      period: item.period,
      description: item.description,
    })).filter(item => item.heading || item.period.trim() || item.description.trim());
  }
  const { city, phone, email, links } = profile.contacts;
  return {
    version: 1,
    name: [profile.firstName, profile.lastName].filter(Boolean).join(' ') || 'Имя и фамилия',
    contacts: [city, phone, email, ...links].filter(Boolean),
    work: records(profile.workExperience, ['company', 'city', 'position']),
    education: records(profile.education, ['institution', 'city', 'level']),
    projects: draft.projects.map(({ id, title, text }) => ({ id, title, text })),
    skills: draft.skills,
    ...draft.contentOverrides,
    headings: { ...resumeHeadings, ...draft.contentOverrides?.headings },
  };
}

export function vacancyTitle(vacancyText) {
  const firstLine = vacancyText.split(/\r?\n/).find(line => line.trim())?.trim();
  return firstLine ? (firstLine.length > 100 ? `${firstLine.slice(0, 99)}…` : firstLine) : 'Без названия вакансии';
}

export function makeResumeEntry(vacancyText, content) {
  const date = new Date().toISOString();
  const title = vacancyTitle(vacancyText).replace(/[<>:"/\\|?*\p{Cc}]/gu, ' ').replace(/\s+/g, ' ').trim();
  return {
    id: crypto.randomUUID(),
    date,
    vacancyText,
    selectedCaseIds: content.projects.map(project => project.id),
    generatedText: content,
    docxName: `Резюме — ${title || date.slice(0, 10)}.docx`,
  };
}

function validContent(content) {
  const rows = entries => Array.isArray(entries) && entries.every(item =>
    [item?.id, item?.heading, item?.period, item?.description].every(text)
  );
  return content?.version === 1 && text(content.name) && text(content.skills)
    && (content.headings === undefined || Object.keys(resumeHeadings).every(key => text(content.headings?.[key])))
    && Array.isArray(content.contacts) && content.contacts.every(text)
    && rows(content.work) && rows(content.education)
    && Array.isArray(content.projects) && content.projects.every(item => [item?.id, item?.title, item?.text].every(text));
}

export function validateResumeExport(content) {
  if (!validContent(content)) throw new Error('Не удалось прочитать поля резюме. Откройте предпросмотр заново.');
  const bytes = new TextEncoder().encode(JSON.stringify(content)).byteLength;
  if (bytes > 500_000) throw new Error('Резюме слишком большое для скачивания. Сократите длинные разделы.');
}
