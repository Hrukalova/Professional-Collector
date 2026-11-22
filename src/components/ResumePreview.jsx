import React, { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { makeResumeEntry, resumeContent, resumeHeadings, validateResumeExport } from '@/lib/resume-history';

function EditBlock({ label, value, onChange, disabled, placeholder }) {
  return <textarea aria-label={label} value={value} disabled={disabled} placeholder={placeholder}
    rows={Math.max(1, value.split('\n').length)} onChange={event => onChange(event.target.value)} />;
}

function ProfileRecords({ title, records, heading, edit }) {
  if (!records.length) return null;
  return <section>
    {heading}
    {records.map((record, index) => <div className="resume-record" key={record.id}>
      <strong>{edit(index, 'heading', `${title} ${index + 1}: название`)}</strong>
      <div className="resume-period">{edit(index, 'period', `${title} ${index + 1}: период`, 'Период')}</div>
      {edit(index, 'description', `${title} ${index + 1}: описание`, 'Описание')}
    </div>)}
  </section>;
}

export default function ResumePreview({ profile, draft, vacancy, loading, retryAfter, onEdit, onRetry, onApply, onSaveResume }) {
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const paper = useRef(null);
  const content = resumeContent(profile, draft);
  function override(changes) { onEdit({ contentOverrides: { ...draft.contentOverrides, ...changes } }); }
  const block = (label, value, onChange, placeholder) => <EditBlock label={label} value={value}
    disabled={loading} onChange={onChange} placeholder={placeholder} />;
  const heading = key => <h3>{block(`Заголовок: ${resumeHeadings[key]}`, content.headings[key],
  value => override({ headings: { ...content.headings, [key]: value } }))}</h3>;
  function recordFields(key, title) {
    return <ProfileRecords title={title} records={content[key]} heading={heading(key)}
      edit={(index, field, label, placeholder) => block(label, content[key][index][field], value => override({
        [key]: content[key].map((record, position) => position === index ? { ...record, [field]: value } : record),
      }), placeholder)} />;
  }

  async function exportResume() {
    try { validateResumeExport(content); }
    catch (error) { setExportError(error.message); return; }
    setExporting(true);
    setExportError('');
    try {
      const entry = makeResumeEntry(vacancy, content);
      const { createResumeDocx, downloadResumeDocx } = await import('@/lib/resume-docx');
      const blob = await createResumeDocx(entry.generatedText);
      downloadResumeDocx(blob, entry.docxName);
      try {
        await onSaveResume(entry);
      } catch {
        setExportError('Скачивание началось. Не удалось сохранить запись в «Мои резюме».');
      }
    } catch {
      setExportError('Не удалось скачать документ. Попробуйте ещё раз.');
    } finally {
      setExporting(false);
    }
  }
  return <>
    {loading && <p className="resume-preview-status" role="status">Подготавливаем проекты и навыки…</p>}
    {retryAfter > 0 && <p className="field-hint">Повтор генерации через {retryAfter} сек.</p>}
    {['skills', 'projects'].map(key => {
      const issue = draft.issues?.[key];
      const proposal = draft.proposals?.[key];
      if (!issue && !proposal) return null;
      return <div className="warning" key={key}>
        {issue && <p role="status"><strong>{resumeHeadings[key]}. </strong>{issue.message}</p>}
        {proposal && <p role="status">Новый вариант раздела «{resumeHeadings[key]}» готов. Ваши правки сохранены в текущем тексте.</p>}
        {proposal && <details className="generation-proposal">
          <summary>Посмотреть новый вариант</summary>
          <p>{key === 'skills' ? proposal.skills || 'Нет подтверждённых навыков.'
            : proposal.projects.map(project => [project.title, project.text].filter(Boolean).join('\n')).join('\n\n')}</p>
        </details>}
        <div className="form-actions">
          {issue?.retry && <Button variant="outline" type="button" disabled={loading || retryAfter > 0} onClick={() => onRetry(key)}>
            {key === 'skills' ? 'Повторить только для навыков' : 'Повторить только для проектов'}
          </Button>}
          {issue && <Button variant="outline" type="button" disabled={loading} onClick={() => {
            paper.current?.querySelector(key === 'skills' ? '[aria-label="Навыки"]' : '[aria-label^="Проект: "]')?.focus();
          }}>Продолжить вручную</Button>}
          {proposal && <Button variant="outline" type="button" disabled={loading} onClick={() => onApply(key)}>Применить новый вариант</Button>}
        </div>
      </div>;
    })}
    <p className="field-hint">Правки на листе относятся только к этому резюме.</p>
    <div className="resume-preview-paper resume-document" role="group" aria-label="Лист A4" ref={paper}>
      <div className="resume-document-heading">
        <div className="resume-name">{block('Имя в резюме', content.name, name => override({ name }))}</div>
        <div className="resume-contact-lines">{block('Контакты в резюме', content.contacts.join('\n'),
          value => override({ contacts: value.split('\n') }), 'Контакты')}</div>
      </div>
      <div className="resume-document-columns">
        <div>
          {recordFields('work', 'Опыт работы')}
          {recordFields('education', 'Образование')}
          <section>
            {heading('projects')}
            {draft.projects.map(project => <div className="resume-record" key={project.id}>
              <strong>{block(`Название проекта: ${project.title}`, project.title, title => onEdit({
                projects: draft.projects.map(item => item.id === project.id ? { ...item, title } : item),
              }))}</strong>
              {block(`Проект: ${project.title}`, project.text, text => onEdit({
                projects: draft.projects.map(item => item.id === project.id ? { ...item, text } : item),
              }))}
            </div>)}
          </section>
        </div>
        <section>
          {heading('skills')}
          {block('Навыки', draft.skills, skills => onEdit({ skills }), 'Добавьте навык и уровень')}
        </section>
      </div>
    </div>
    {draft.skillEvidence?.length > 0 && <details className="resume-download">
      <summary>На чём основаны уровни навыков</summary>
      <ul className="skill-evidence-list">
        {draft.skillEvidence.map(skill => <li key={skill.name}>
          <strong>{skill.name} — {skill.level}</strong>
          <div>{skill.source === 'declared' ? 'Уровень указан в кейсе'
            : skill.source === 'fallback' ? 'Вариант по действию из кейса' : 'Оценка по кейсам'}
            {skill.conflict && ' · В кейсах указаны разные уровни'}</div>
          <ul>{skill.evidence.map(fact => <li key={`${fact.caseId}:${fact.factId}`}>{fact.title} · {fact.text}</li>)}</ul>
        </li>)}
      </ul>
    </details>}
    <div className="resume-download">
      <Button variant="outline" type="button" disabled={loading || exporting} onClick={() => void exportResume()}>
        {exporting ? 'Готовим документ…' : 'Скачать .docx'}
      </Button>
      {exportError && <span role="alert">{exportError}</span>}
    </div>
  </>;
}
