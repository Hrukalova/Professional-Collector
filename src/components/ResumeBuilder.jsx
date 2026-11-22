import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import ResumePreview from '@/components/ResumePreview';
import { fallbackSkills } from '@/lib/resume-skill-fallback';
import { skillRequestLimit, textError, textLimits } from '@/lib/form-validation';
import { supabase } from '@/lib/supabase';

const normalize = text => text.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim();

function findCases(cases, vacancy) {
  const text = normalize(vacancy);
  return cases.map(item => {
    const uniqueTags = new Map(item.tags.map(tag => [normalize(tag), tag.trim()]));
    const tags = [];
    for (const [term, tag] of uniqueTags) {
      if (!term) continue;
      const literal = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pattern = new RegExp(`(?<![\\p{L}\\p{N}_])${literal}(?![\\p{L}\\p{N}_])`, 'u');
      if (pattern.test(text)) tags.push(tag);
    }
    return { item, tags };
  }).sort((a, b) => b.tags.length - a.tags.length);
}

const bulletText = lines => lines.map(text => `• ${text}`).join('\n');
const sentenceParser = new Intl.Segmenter('ru', { granularity: 'sentence' });
const sentences = text => Array.from(sentenceParser.segment(text), ({ segment }) => segment.trim()).filter(Boolean);

function makeDraft(selected, vacancy) {
  const normalized = normalize(vacancy);
  return selected.map(({ item, tags }) => {
    const evidence = ['actions', 'result'].flatMap(field =>
      sentences(item[field]).map((text, index) => ({ field, text, id: `${field}-${index + 1}` }))
    );
    const facts = [...new Set(evidence.map(fact => fact.text))];
    const title = item.title.trim().slice(0, 180);
    return {
      project: { id: item.id, title: item.title, facts },
      skillCase: { id: item.id, title: title || 'Кейс', tags: item.tags.map(tag => tag.trim()).filter(Boolean), facts: evidence },
      payload: {
        id: item.id, title, role: item.role.trim().slice(0, 180),
        matches: tags.filter(tag => tag.length <= 80).slice(0, 3).map(tag => {
          const term = normalize(tag);
          const index = normalized.indexOf(term);
          return { tag, excerpt: normalized.slice(Math.max(0, index - 50), index + term.length + 50) };
        }),
        facts: facts.filter(text => text.length <= 360).slice(0, 4).map((text, index) => ({ id: `f${index + 1}`, text })),
      },
    };
  });
}

function generationError(response) {
  if (response.status === 401) return new Error('Сессия истекла. Войдите снова, чтобы использовать ИИ.');
  if (response.status === 429) {
    const retry = response.headers.get('Retry-After');
    const seconds = retry && /^\d+$/.test(retry) ? Number(retry)
      : retry ? Math.ceil((Date.parse(retry) - Date.now()) / 1000) : NaN;
    const error = new Error('Достигнут лимит ИИ. Редактирование и скачивание доступны.');
    error.retryAt = Date.now() + (Number.isFinite(seconds) ? Math.max(1, seconds) : 30) * 1000;
    return error;
  }
  if (response.status === 504) return new Error('ИИ не ответил вовремя. Вы можете продолжить вручную.');
  return new Error('Не удалось получить результат ИИ. Вы можете продолжить вручную.');
}

export default function ResumeBuilder({
  cases, vacancy, onVacancyChange, profile, onOpenProfile, selection, onSelectionChange, draft, onDraftChange, onSaveResume,
}) {
  const preview = useRef(null);
  const activeRequest = useRef(null);
  const [loading, setLoading] = useState(false);
  const [clock, setClock] = useState(Date.now);
  const [vacancyTouched, setVacancyTouched] = useState(false);
  const { searchedVacancy, selectedIds, showPreview } = selection;
  const searched = searchedVacancy !== null && searchedVacancy === vacancy;
  const ranked = searched ? findCases(cases, searchedVacancy) : [];
  const found = ranked.filter(({ tags }) => tags.length > 0);
  const visibleCases = found.length ? found : ranked;
  const selected = visibleCases.filter(({ item }) => selectedIds.includes(item.id));
  const draftKey = JSON.stringify([vacancy, selected.map(({ item }) => [item.id, item.title, item.role, item.actions, item.result, item.tags])]);
  const currentDraft = showPreview && draft?.key === draftKey ? draft : null;
  const hasContact = profile.contacts.phone || profile.contacts.email || profile.contacts.links.length;
  const incomplete = !profile.firstName || !profile.lastName || !hasContact;
  const vacancyError = vacancyTouched ? textError(vacancy, { limit: textLimits.vacancy }) : '';
  const retryAfter = Math.max(0, Math.ceil(((currentDraft?.retryAt || 0) - clock) / 1000));

  useEffect(() => () => activeRequest.current?.abort(), []);
  useEffect(() => {
    if (!currentDraft?.retryAt || currentDraft.retryAt <= Date.now()) return;
    setClock(Date.now());
    const timer = setInterval(() => {
      const now = Date.now();
      setClock(now);
      if (now >= currentDraft.retryAt) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [currentDraft?.retryAt]);

  async function generate(only = null) {
    if (!selected.length || activeRequest.current) return;
    if (only && currentDraft?.retryAt > Date.now()) return;
    onSelectionChange({ ...selection, showPreview: true });
    if (!only) preview.current?.focus();
    if (!only && draft?.key === draftKey && draft.skillVersion === 3 && !draft.pending) return;

    const entries = makeDraft(selected, vacancy);
    const fallback = {
      key: draftKey, skillVersion: 3,
      projects: entries.map(({ project: { id, title, facts } }) => ({ id, title, text: bulletText(facts.slice(0, 3)) })),
      skills: '', skillEvidence: [], contentOverrides: currentDraft?.contentOverrides,
    };
    const payload = entries.map(entry => entry.payload).filter(item => item.facts.length && item.title && item.role);
    const skillCases = entries.map(entry => entry.skillCase);
    if (!skillCases.some(item => item.facts.length)) {
      onDraftChange({ ...fallback, issues: { skills: { message: 'В выбранных кейсах мало сведений для оценки навыков. Добавьте их вручную или измените выбор.' } } });
      return;
    }
    const controller = new AbortController();
    activeRequest.current = controller;
    setLoading(true);
    const base = currentDraft || fallback;
    const issues = { ...base.issues };
    const proposals = { ...base.proposals };
    let retryAt = base.retryAt;
    onDraftChange({ ...base, pending: true });
    const projects = new Map();
    let skills = fallbackSkills(skillCases);
    function collectProjects() {
      const assessments = new Map();
      for (const skill of skills) {
        for (const fact of skill.evidence) {
          if (fact.assessmentOnly) {
            const texts = assessments.get(fact.caseId) ?? new Set();
            texts.add(fact.text);
            assessments.set(fact.caseId, texts);
          }
        }
      }
      return entries.map(({ project: { id, title, facts } }) => ({
          id, title,
          text: bulletText((projects.get(id)?.length ? projects.get(id) : facts)
            .filter(text => !assessments.get(id)?.has(text)).slice(0, 3)),
        }));
    }
    async function requestDraft(body) {
      const encoded = JSON.stringify(body);
      if (new TextEncoder().encode(encoded).byteLength > skillRequestLimit || (body.mode === 'skills' && body.cases.length > 100)) {
        throw new Error('Выбранные кейсы не помещаются в запрос. Сократите текст или выберите меньше кейсов.');
      }
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Сессия истекла. Войдите снова, чтобы использовать ИИ.');
      const response = await fetch('/api/resume-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: encoded,
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
      });
      if (!response.ok) {
        if (body.mode === 'skills' && response.status === 413) {
          throw new Error('Все выбранные кейсы не помещаются в один запрос на оценку навыков. Сократите объём текста или выберите меньше кейсов.');
        }
        throw generationError(response);
      }
      try { return await response.json(); }
      catch { throw new Error('Ответ сервиса не прошёл проверку. Черновик доступен для правок.'); }
    }
    function report(key, error) {
      retryAt = error.retryAt || retryAt;
      const message = error.name === 'TimeoutError' ? 'ИИ не ответил вовремя. Вы можете продолжить вручную.'
        : error instanceof TypeError ? 'Не удалось связаться с сервером. Черновик доступен для правок.' : error.message;
      issues[key] = { message, retry: true };
    }
    const next = { ...base, pending: false, issues, proposals };
    function apply(key, changes) {
      if (base.edited?.[key]) proposals[key] = changes;
      else Object.assign(next, changes);
    }
    try {
      if (!only || only === 'skills') {
        delete issues.skills;
        try {
          const result = await requestDraft({ mode: 'skills', cases: skillCases, vacancy: vacancy.trim().slice(0, 800) });
          if (!Array.isArray(result?.skills)) throw new Error('Ответ о навыках не прошёл проверку.');
          const validSkills = result.skills.filter(skill => typeof skill?.name === 'string'
            && ['базовый', 'уверенный', 'продвинутый', 'экспертный'].includes(skill.level)
            && Array.isArray(skill.evidence) && skill.evidence.length > 0
            && skill.evidence.every(fact => skillCases.some(item => item.id === fact?.caseId
              && item.facts.some(source => source.id === fact.factId))));
          if (validSkills.length) skills = validSkills;
          if (!validSkills.length || validSkills.every(skill => skill.source === 'fallback')) issues.skills = { message: skills.length ? 'ИИ не предложил подтверждённые навыки. Добавлены варианты из действий в кейсах.'
            : 'В выбранных кейсах мало сведений для оценки навыков. Добавьте их вручную или измените выбор.', retry: true };
          apply('skills', { skills: bulletText(skills.map(({ name, level }) => `${name} — ${level}`)), skillEvidence: skills });
        } catch (error) {
          if (controller.signal.aborted) return;
          report('skills', error);
          if (!only && !base.edited?.skills) Object.assign(next, {
            skills: bulletText(skills.map(({ name, level }) => `${name} — ${level}`)), skillEvidence: skills,
          });
        }
      }
      if ((!only || only === 'projects') && !controller.signal.aborted) {
        delete issues.projects;
        if (retryAt > Date.now()) {
          issues.projects = { message: 'Генерация проектов отложена из-за лимита. Доступны исходные факты.', retry: true };
        } else {
          try {
            for (let start = 0; start < payload.length; start += 3) {
              const group = payload.slice(start, start + 3);
              const batch = await requestDraft({ mode: 'projects', cases: group });
              if (!Array.isArray(batch?.drafts)) throw new Error('Ответ о проектах не прошёл проверку.');
              for (const item of batch.drafts) {
                const original = group.find(entry => entry.id === item?.caseId);
                if (original && Array.isArray(item.bullets) && item.bullets.every(text => original.facts.some(fact => fact.text === text))) {
                  projects.set(item.caseId, item.bullets);
                }
              }
            }
            if (payload.some(item => !projects.get(item.id)?.length)) {
              issues.projects = { message: 'Часть ответа ИИ пуста или не подтверждена. Показаны проверенные пункты и исходные факты.', retry: true };
            }
            apply('projects', { projects: collectProjects() });
          } catch (error) {
            if (controller.signal.aborted) return;
            report('projects', error);
            if (!only && !base.edited?.projects) next.projects = collectProjects();
          }
        }
      }
      if (!controller.signal.aborted) onDraftChange({ ...next, retryAt });
    } finally {
      if (!controller.signal.aborted) setLoading(false);
      activeRequest.current = null;
    }
  }

  function search(event) {
    event.preventDefault();
    setVacancyTouched(true);
    if (!vacancy.trim() || textError(vacancy, { limit: textLimits.vacancy })) return;
    onSelectionChange({ searchedVacancy: vacancy, selectedIds, showPreview: false });
  }

  function toggleCase(id, checked) {
    onSelectionChange({
      ...selection,
      selectedIds: checked ? [...selectedIds, id] : selectedIds.filter(selectedId => selectedId !== id),
      showPreview: false,
    });
  }

  return <>
    <header><div><h1>Создание резюме</h1><p>Найдите кейсы под вакансию и выберите проекты для резюме.</p></div></header>
    <div className="resume-layout">
      <section className="panel resume-controls" aria-label="Подбор кейсов">
        {incomplete && <div className="warning resume-profile-warning">
          <p>Добавьте имя, фамилию и способ связи, чтобы заполнить шапку резюме.</p>
          <Button variant="outline" type="button" onClick={onOpenProfile}>Перейти в профиль</Button>
        </div>}
        <form onSubmit={search}>
          <div className="field">
            <Label htmlFor="vacancy">Текст вакансии</Label>
            <Textarea id="vacancy" rows={8} value={vacancy} disabled={loading}
              onBlur={() => setVacancyTouched(true)} aria-invalid={!!vacancyError}
              aria-describedby={vacancyError ? 'vacancy-error' : vacancy.length > textLimits.vacancy * .85 ? 'vacancy-count' : undefined}
              onChange={event => onVacancyChange(event.target.value)}
              placeholder="Вставьте задачи и требования из вакансии…" />
            {vacancyError && <p className="field-error" id="vacancy-error">{vacancyError}</p>}
            {vacancy.length > textLimits.vacancy * .85 && <p className="field-hint" id="vacancy-count">{vacancy.length} / {textLimits.vacancy}</p>}
          </div>
          <Button variant="outline" className="primary" type="submit" disabled={!vacancy.trim() || loading}>
            Найти подходящие кейсы
          </Button>
        </form>
        {searched && <section className="resume-results" aria-label="Результаты подбора">
          <h2>{found.length ? 'Подходящие кейсы' : 'Выбор кейсов'}</h2>
          <p role="status">{found.length ? `Найдено: ${found.length}`
            : cases.length ? 'Совпадений по тегам нет. Можно выбрать кейсы вручную.' : 'В библиотеке пока нет кейсов.'}</p>
          <div className="resume-case-list">
            {visibleCases.map(({ item, tags }) => <label className="resume-case-option" key={item.id}>
              <input type="checkbox" checked={selectedIds.includes(item.id)} disabled={loading}
                onChange={event => toggleCase(item.id, event.target.checked)} />
              <span className="resume-case-copy">
                <strong>{item.title}</strong>
                <span className="resume-case-role">{item.role}</span>
                {!!tags.length && <span className="tags" aria-label="Совпавшие теги">{tags.map(tag => <span key={tag}>{tag}</span>)}</span>}
              </span>
            </label>)}
          </div>
        </section>}
        {!!selected.length && <div className="resume-actions">
          <span>Выбрано: {selected.length}</span>
          <Button variant="outline" className="primary" type="button" disabled={loading}
            onClick={() => void generate()}>Предварительный просмотр</Button>
        </div>}
      </section>

      <section className="panel resume-preview" aria-labelledby="resume-preview-heading" ref={preview} tabIndex={-1}>
        <h2 id="resume-preview-heading">Предпросмотр резюме</h2>
        {currentDraft
          ? <ResumePreview profile={profile} draft={currentDraft} vacancy={vacancy} loading={loading} retryAfter={retryAfter}
              onSaveResume={onSaveResume}
              onEdit={changes => onDraftChange({
                ...currentDraft, ...changes,
                edited: { ...currentDraft.edited, ...(changes.projects ? { projects: true } : {}),
                  ...(typeof changes.skills === 'string' ? { skills: true } : {}) },
              })}
              onApply={key => {
                const { [key]: proposal, ...remaining } = currentDraft.proposals;
                onDraftChange({ ...currentDraft, ...proposal, proposals: remaining });
              }}
              onRetry={key => void generate(key)} />
          : <div className="resume-preview-paper" role="group" aria-label="Лист A4"><p>Лист A4</p></div>}
      </section>
    </div>
  </>;
}
