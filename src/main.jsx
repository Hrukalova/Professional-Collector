import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import './style.css';
import '@fontsource-variable/manrope';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import WelcomeScreen from '@/components/WelcomeScreen';
import AuthForm from '@/components/AuthForm';
import UpdatePasswordForm from '@/components/UpdatePasswordForm';
import ThemeToggle from '@/components/ThemeToggle';
import ResumeBuilder from '@/components/ResumeBuilder';
import ResumeHistory from '@/components/ResumeHistory';
import FormErrors from '@/components/FormErrors';
import { focusFormError, normalizeUrl, textError, textLimits, urlError } from '@/lib/form-validation';
import { recoveryUserId, supabase, updatePasswordPath } from '@/lib/supabase';
import { loadWorkspace, saveCase, deleteCase, saveProfile, saveResume } from '@/lib/cloud-storage';
import { readVacancy, writeVacancy } from '@/lib/vacancy-storage';
import { BackgroundProvider } from '@/components/AuroraBackground';
import { motion, useReducedMotion } from 'framer-motion';

const MotionCard = motion.create(Card);
const Profile = lazy(() => import('@/components/Profile'));

const blank = () => ({ title: '', problem: '', role: '', actions: '', result: '', tags: '', evidenceText: '', evidenceUrl: '' });

function Workspace({ ownerId, initial, theme, setTheme, preferenceError }) {
  const reduced = useReducedMotion();
  const [cases, setCases] = useState(initial.cases);
  const [vacancy, setVacancy] = useState(() => readVacancy(ownerId));
  const [profile, setProfile] = useState(initial.profile);
  const [resumes, setResumes] = useState(initial.resumes);
  const [resumeSelection, setResumeSelection] = useState({
    searchedVacancy: null, selectedIds: [], showPreview: false,
  });
  const [resumeDraft, setResumeDraft] = useState(null);
  const [menuOpen, setMenuOpen] = useState(true);
  const [storageError, setStorageError] = useState('');
  const [page, setPage] = useState('library');
  const [busy, setBusy] = useState(false);
  useEffect(() => { document.documentElement.dataset.page = page; }, [page]);
  const [editingId, setEditingId] = useState(null);
  const newCaseId = useRef(null);
  const [form, setForm] = useState(blank);
  const [errors, setErrors] = useState({});
  const [caseSubmitted, setCaseSubmitted] = useState(false);
  const [caseSaveFailed, setCaseSaveFailed] = useState(false);
  const [formDirty, setFormDirty] = useState(false);
  const [destination, setDestination] = useState(null);
  const saveDestination = useRef(null);
  const leaveDialog = useRef(null);
  const [notice, setNotice] = useState('');
  const [role, setRole] = useState('');
  const [tag, setTag] = useState('');

  useEffect(() => {
    try { writeVacancy(ownerId, vacancy); }
    catch { setStorageError('Не удалось сохранить черновик вакансии в браузере.'); }
  }, [ownerId, vacancy]);
  useEffect(() => {
    if (destination) leaveDialog.current?.showModal();
    else leaveDialog.current?.close();
  }, [destination]);
  useEffect(() => {
    if (!formDirty) return;
    function preventLoss(event) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', preventLoss);
    return () => window.removeEventListener('beforeunload', preventLoss);
  }, [formDirty]);

  function go(next) {
    setFormDirty(false);
    setNotice('');
    setCaseSaveFailed(false);
    saveDestination.current = null;
    if (next === 'sign-out') {
      setBusy(true);
      setStorageError('');
      void supabase.auth.signOut({ scope: 'local' }).then(({ error }) => {
        if (error) setStorageError('Не удалось выйти. Попробуйте ещё раз.');
      }).catch(() => setStorageError('Не удалось выйти. Попробуйте ещё раз.')).finally(() => setBusy(false));
      return;
    }
    setPage(next);
  }
  function navigate(next) {
    if (next === page || busy) return;
    if (formDirty && ['profile', 'case'].includes(page)) { setDestination(next); return; }
    go(next);
  }
  function openCase(item) {
    if (busy) return;
    setEditingId(item?.id ?? null);
    newCaseId.current = item ? null : crypto.randomUUID();
    setForm(item ? { ...item, tags: item.tags.join(', '), evidenceText: item.evidence[0]?.text ?? '', evidenceUrl: item.evidence[0]?.url ?? '' } : blank());
    setErrors({}); setCaseSubmitted(false); go('case');
  }
  function validateCaseField(name, value) {
    if (name === 'evidenceUrl') return urlError(value) ? 'Введите полную ссылку с http:// или https://.' : '';
    const required = { title: 'Введите название кейса.', role: 'Укажите свою роль.' };
    const limit = required[name] ? textLimits.short : textLimits.long;
    return textError(value, { required: required[name], limit });
  }
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const nextErrors = Object.fromEntries(Object.keys(blank()).map(name => [name, validateCaseField(name, form[name])]).filter(([, error]) => error));
    if (Object.keys(nextErrors).length) {
      flushSync(() => {
        setCaseSubmitted(true);
        setErrors(nextErrors);
      });
      focusFormError(event.currentTarget, nextErrors);
      return;
    }
    setCaseSubmitted(true);
    setErrors(nextErrors);
    const now = new Date().toISOString();
    const evidenceUrl = normalizeUrl(form.evidenceUrl);
    const item = {
      id: editingId ?? newCaseId.current, ownerId,
      title: form.title.trim(), role: form.role.trim(), problem: form.problem.trim(), actions: form.actions.trim(), result: form.result.trim(),
      tags: [...new Set(form.tags.split(',').map(t => t.trim()).filter(Boolean))],
      evidence: [
        ...(form.evidenceText.trim() || evidenceUrl ? [{ text: form.evidenceText.trim(), url: evidenceUrl }] : []),
        ...(form.evidence?.slice(1) ?? []),
      ],
      isDemo: form.isDemo ?? false, createdAt: form.createdAt ?? now, updatedAt: now,
    };
    setBusy(true);
    setStorageError('');
    try {
      const saved = await saveCase(ownerId, item, !!editingId);
      setCases(previous => editingId ? previous.map(entry => entry.id === saved.id ? saved : entry) : [saved, ...previous]);
    } catch {
      setCaseSaveFailed(true);
      return;
    } finally {
      setBusy(false);
    }
    go(saveDestination.current || 'library');
    saveDestination.current = null;
    setNotice('Кейс сохранён.');
  }
  function field(name, label, multiline = false, placeholder = '') {
    const showLength = multiline && form[name].length >= textLimits.long * .85;
    function setError(value) {
      setErrors(previous => {
        const { [name]: ignored, ...next } = previous;
        const error = validateCaseField(name, value);
        return error ? { ...next, [name]: error } : next;
      });
    }
    const props = {
      id: name, name, value: form[name], placeholder, 'aria-invalid': Boolean(errors[name]),
      disabled: busy,
      'aria-describedby': [errors[name] && `${name}-error`, showLength && `${name}-count`].filter(Boolean).join(' ') || undefined,
      required: name === 'title' || name === 'role',
      onChange: event => {
        const value = event.target.value;
        setForm(prev => ({ ...prev, [name]: value }));
        setFormDirty(true);
        if (errors[name] || caseSubmitted) setError(value);
      },
      onBlur: event => {
        const value = event.target.value;
        if (value.trim()) setError(value);
        if (name === 'evidenceUrl' && normalizeUrl(value)) {
          setForm(prev => ({ ...prev, evidenceUrl: normalizeUrl(value) }));
        }
      },
    };
    return <div className="field">
      <Label htmlFor={name}>{label}</Label>
      {multiline ? <Textarea {...props} rows={3} /> : <Input {...props} />}
      {errors[name] && <span className="field-error" id={`${name}-error`}>{errors[name]}</span>}
      {showLength && <p className="field-hint" id={`${name}-count`}>{form[name].length} / {textLimits.long}</p>}
    </div>;
  }
  const filtered = cases.filter(c => (!role || c.role === role) && (!tag || c.tags.includes(tag)));
  async function removeCase() {
    if (!window.confirm('Удалить кейс из библиотеки? Уже скачанные резюме останутся в истории.')) return;
    if (busy) return;
    setBusy(true);
    setStorageError('');
    try {
      await deleteCase(ownerId, editingId);
      setCases(previous => previous.filter(item => item.id !== editingId));
    } catch {
      setStorageError('Не удалось удалить кейс. Попробуйте ещё раз.');
      return;
    } finally {
      setBusy(false);
    }
    const selected = resumeSelection.selectedIds.includes(editingId);
    if (selected) setResumeSelection(previous => ({ ...previous, selectedIds: previous.selectedIds.filter(id => id !== editingId), showPreview: false }));
    go('library');
    setNotice(selected ? 'Кейс удалён из библиотеки и выбора для текущего резюме.' : 'Кейс удалён.');
  }

return <div className={`app${menuOpen ? '' : ' app-menu-closed'}`}>
    <dialog className="panel leave-dialog" ref={leaveDialog} aria-labelledby="leave-title"
      onCancel={event => { event.preventDefault(); setDestination(null); }}>
      <h2 id="leave-title">Сохранить изменения?</h2>
      <p>В открытой форме есть несохранённые правки.</p>
      <div className="form-actions">
        <Button variant="outline" className="primary" onClick={() => {
          saveDestination.current = destination;
          setDestination(null);
          requestAnimationFrame(() => document.getElementById(`${page}-form`)?.requestSubmit());
        }}>Сохранить</Button>
        <Button variant="outline" onClick={() => { saveDestination.current = null; go(destination); setDestination(null); }}>Выйти без сохранения</Button>
        <Button variant="outline" autoFocus onClick={() => { saveDestination.current = null; setDestination(null); }}>Остаться</Button>
      </div>
    </dialog>
    <div className="workspace-bar">
      <Button variant="outline" className="workspace-icon" type="button"
        aria-label={menuOpen ? 'Свернуть меню' : 'Открыть меню'} aria-expanded={menuOpen}
        aria-controls="workspace-menu" onClick={() => setMenuOpen(open => !open)}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </Button>
      <Button variant="outline" className="workspace-icon" type="button" aria-label="Профиль"
        aria-current={page === 'profile' ? 'page' : undefined} onClick={() => navigate('profile')}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <circle cx="12" cy="8" r="3.3" /><path d="M5 20v-1a7 7 0 0 1 14 0v1" />
        </svg>
      </Button>
    </div>
    <aside id="workspace-menu" hidden={!menuOpen}><a className="brand" href="#" onClick={e => { e.preventDefault(); navigate('library'); }}>Professional<br /><strong>Collector<span>.</span></strong></a><p className="aside-caption">Ваш опыт — в одном месте</p>
      <nav aria-label="Основная навигация">{[['library', 'Библиотека'], ['resume', 'Создание резюме'], ['history', 'Мои резюме']].map(([id, label]) => <Button variant="outline" key={id} className={(page === id || (id === 'library' && page === 'case')) ? 'nav-active' : ''} aria-current={(page === id || (id === 'library' && page === 'case')) ? 'page' : undefined} onClick={() => navigate(id)}>{label}</Button>)}</nav>
      <div className="sidebar-bottom"><ThemeToggle theme={theme} onChange={setTheme} /><div className="guest"><b>Ваш аккаунт</b><p>Кейсы, профиль и резюме сохраняются в облаке.</p></div><Button className="sign-out" variant="outline" type="button" disabled={busy} onClick={() => navigate('sign-out')}>Выйти</Button></div>
    </aside>
    <main>{preferenceError && <div className="warning" role="alert">{preferenceError}</div>}{storageError && <div className="warning" role="alert">{storageError}</div>}{notice && <div className="notice" role="status">{notice}</div>}
      {page === 'library' && <><header><div><p className="eyebrow">Личная библиотека</p><h1>Ваши кейсы</h1><p>Собирайте проекты, опыт и результаты для будущих возможностей.</p></div><Button variant="outline" className="primary" onClick={() => openCase(null)}>+ Создать кейс</Button></header>
        <div className="filters"><div className="filter-field"><Label htmlFor="role-filter">Роль</Label><select id="role-filter" value={role} onChange={e => setRole(e.target.value)}><option value="">Все роли</option>{[...new Set(cases.map(c => c.role))].map(r => <option key={r}>{r}</option>)}</select></div><div className="filter-field"><Label htmlFor="tag-filter">Тег</Label><select id="tag-filter" value={tag} onChange={e => setTag(e.target.value)}><option value="">Все теги</option>{[...new Set(cases.flatMap(c => c.tags))].map(t => <option key={t}>{t}</option>)}</select></div><span>{filtered.length} из {cases.length}</span>{(role || tag) && <Button variant="outline" onClick={() => { setRole(''); setTag(''); }}>Сбросить</Button>}</div>
        <div className="cards">{filtered.map(c => <MotionCard className="card" key={c.id} whileHover={reduced ? {} : { y: -4, scale: 1.01 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}><div className="card-top"><span className="role">{c.role}</span>{c.isDemo && <small>Пример</small>}</div><h2>{c.title}</h2><p>{c.result || 'Результат пока не добавлен.'}</p><div className="tags">{c.tags.map(t => <span key={t}>{t}</span>)}</div><Button variant="outline" className="open-case" onClick={() => openCase(c)}>Открыть кейс <span aria-hidden="true">↗</span></Button></MotionCard>)}</div>
        {!filtered.length && <div className="empty"><h2>{cases.length ? 'Ничего не найдено' : 'Здесь начнётся ваша коллекция'}</h2><p>{cases.length ? 'Измените фильтры, чтобы увидеть другие кейсы.' : 'Добавьте первый проект — учебный, личный или рабочий.'}</p>{!cases.length && <Button variant="outline" className="primary" onClick={() => openCase(null)}>Создать кейс</Button>}</div>}
      </>}
      {page === 'case' && <><Button variant="outline" className="back" onClick={() => navigate('library')}>← В библиотеку</Button><header><div><p className="eyebrow">История вашего опыта</p><h1>{editingId ? 'Ваш кейс' : 'Новый кейс'}</h1><p>Расскажите, что вы сделали и к какому результату пришли.</p></div></header><form id="case-form" className="case-form" onSubmit={save} noValidate>{caseSubmitted && <FormErrors errors={errors} />}<p className="field-hint">Поля со звёздочкой обязательны.</p><div className="two-columns">{field('title', 'Название кейса *')}{field('role', 'Моя роль *')}</div>{field('problem', 'Проблема', true, 'Какую задачу нужно было решить?')}{field('actions', 'Мои действия', true, 'Что именно вы сделали?')}{field('result', 'Результат', true, 'Что изменилось? Добавьте цифры, если они есть.')}{field('tags', 'Теги через запятую', false, 'Например: React, Аналитика, Figma')}<div className="evidence"><h2>Доказательства</h2><p>Добавьте описание и ссылку на работу или результат.</p>{field('evidenceText', 'Описание доказательства', true)}{field('evidenceUrl', 'Ссылка', false, 'https://…')}</div>{caseSaveFailed && !busy && <p className="warning" role="alert">Не удалось сохранить кейс. Введённые данные остались в форме.</p>}<div className="form-actions"><Button variant="outline" className="primary" type="submit" disabled={busy}>{busy ? 'Сохраняем…' : caseSaveFailed ? 'Повторить' : 'Сохранить кейс'}</Button><Button variant="outline" type="button" onClick={() => navigate('library')}>Отмена</Button>{editingId && <Button variant="outline" className="danger" type="button" disabled={busy} onClick={removeCase}>Удалить кейс</Button>}</div></form></>}
      {page === 'resume' && <ResumeBuilder cases={cases} vacancy={vacancy} onVacancyChange={setVacancy}
        profile={profile} onOpenProfile={() => navigate('profile')} selection={resumeSelection}
        onSelectionChange={setResumeSelection} draft={resumeDraft} onDraftChange={setResumeDraft} onSaveResume={async entry => { const saved = await saveResume(ownerId, entry); setResumes(previous => [saved, ...previous]); }} />}
      {page === 'profile' && <Suspense fallback={<p role="status">Открываем профиль…</p>}>
        <Profile profile={profile} onDirty={setFormDirty} onSave={async draft => {
          setBusy(true);
          let saved;
          try { saved = await saveProfile(ownerId, draft); } finally { setBusy(false); }
          setProfile(saved);
          if (saveDestination.current) {
            go(saveDestination.current);
            saveDestination.current = null;
            setNotice('Профиль сохранён.');
          }
        }} />
      </Suspense>}
      {page === 'history' && <ResumeHistory entries={resumes} onStart={() => navigate('resume')} />}
    </main>
  </div>;
}

function AccountWorkspace({ ownerId, ...props }) {
  const [initial, setInitial] = useState(null);
  const [failure, setFailure] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void loadWorkspace(ownerId).then(data => { if (active) setInitial(data); })
      .catch(() => { if (active) setFailure(true); });
    return () => { active = false; };
  }, [ownerId, attempt]);
  if (initial) return <Workspace ownerId={ownerId} initial={initial} {...props} />;
  return <main className="auth-state">
    {failure ? <section className="panel">
      <h1>Не удалось открыть аккаунт</h1>
      <p role="alert">Проверьте соединение и доступ к таблицам profiles, cases и resumes.</p>
      <div className="form-actions">
        <Button variant="outline" onClick={() => { setFailure(false); setAttempt(value => value + 1); }}>Повторить</Button>
        <Button variant="outline" onClick={() => void supabase.auth.signOut({ scope: 'local' })}>Выйти</Button>
      </div>
    </section> : <p role="status">Загружаем данные аккаунта…</p>}
  </main>;
}

function App() {
  const [recoveryPage] = useState(() => window.location.pathname === updatePasswordPath);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [session, setSession] = useState(supabase ? undefined : null);
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('professional-collector:theme') === 'dark' ? 'dark' : 'light'; }
    catch { return 'light'; }
  });
  const [preferenceError, setPreferenceError] = useState('');
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.style.colorScheme = theme;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'dark' ? '#0E103D' : '#EEF7FF');
    try { localStorage.setItem('professional-collector:theme', theme); setPreferenceError(''); }
    catch { setPreferenceError('Не удалось сохранить тему. Выбор действует до перезагрузки страницы.'); }
  }, [theme]);
  useEffect(() => {
    if (!supabase) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (recoveryPage) setRecoveryReady(Boolean(recoveryUserId && next?.user.id === recoveryUserId));
    });
    return () => subscription.unsubscribe();
  }, [recoveryPage]);
  useEffect(() => {
    if (recoveryPage || !session?.user) document.documentElement.dataset.page = 'welcome';
  }, [recoveryPage, session?.user]);

  if (session === undefined) return <main className="auth-state"><p role="status">Проверяем сессию…</p></main>;
  if (recoveryPage || !session?.user) return <WelcomeScreen theme={theme} onThemeChange={setTheme} storageError={preferenceError}>
    {recoveryPage ? <UpdatePasswordForm recoveryReady={recoveryReady} /> : <AuthForm />}
  </WelcomeScreen>;
  return <AccountWorkspace key={session.user.id} ownerId={session.user.id} theme={theme} setTheme={setTheme} preferenceError={preferenceError} />;
}

createRoot(document.getElementById('root')).render(<BackgroundProvider><App /></BackgroundProvider>);
