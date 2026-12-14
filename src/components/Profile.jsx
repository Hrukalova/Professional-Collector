import React, { useState } from 'react';
import { flushSync } from 'react-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { getCountries, parsePhoneNumberFromString } from 'libphonenumber-js/min';
import { emailError, focusFormError, normalizeUrl, textError, textLimits } from '@/lib/form-validation';
import FormErrors from '@/components/FormErrors';

import { educationFields, workFields } from '@/lib/profile-storage';

const regionNames = new Intl.DisplayNames(['ru'], { type: 'region' });
const countries = getCountries().map(code => ({ code, name: regionNames.of(code) })).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
const parsePhone = (value, country) => parsePhoneNumberFromString(value.trim(), { defaultCountry: country || undefined, extract: false });

function ProfileField({ id, label, value, onChange, required, type = 'text', multiline = false, error, hint, placeholder, autoComplete }) {
  const Field = multiline ? Textarea : Input;
  return <div className="field">
    <Label htmlFor={id}>{label}{required ? ' *' : ''}</Label>
    <Field id={id} value={value} required={required} placeholder={placeholder} autoComplete={autoComplete}
      aria-invalid={!!error} aria-describedby={[hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined}
      onChange={event => onChange(event.target.value)}
      {...(multiline ? { rows: 3 } : { type })} />
    {hint && <p className="field-hint" id={`${id}-hint`}>{hint}</p>}
    {error && <p className="field-error" id={`${id}-error`}>{error}</p>}
  </div>;
}

function ProfileEntries({ title, singular, fields, entries, onChange, errors }) {
  function add() {
    const entry = Object.fromEntries(fields.map(([key]) => [key, '']));
    onChange([...entries, { ...entry, id: crypto.randomUUID() }]);
  }
  return <section className="profile-section">
    <h2>{title}</h2>
    {entries.map((entry, index) => <fieldset className="profile-record" key={entry.id}>
      <legend>{singular} {index + 1}</legend>
      <div className="two-columns">
        {fields.map(([key, label, required]) => <ProfileField key={key} id={`${entry.id}-${key}`} label={label}
          value={entry[key]} required={required} multiline={key === 'description'} error={errors[`${entry.id}-${key}`]}
          placeholder={key === 'period' ? 'Май 2024 — настоящее время' : undefined}
          onChange={value => onChange(entries.map(item => item.id === entry.id ? { ...item, [key]: value } : item))} />)}
      </div>
      <Button variant="outline" type="button" aria-label={`Удалить: ${singular.toLowerCase()} ${index + 1}`}
        onClick={() => onChange(entries.filter(item => item.id !== entry.id))}>Удалить</Button>
    </fieldset>)}
    <Button variant="outline" type="button" onClick={add}>Добавить {singular === 'Место работы' ? 'место работы' : 'образование'}</Button>
  </section>;
}

export default function Profile({ profile, onSave, onDirty }) {
  const [draft, setDraft] = useState(() => ({ ...profile, linksText: profile.contacts.links.join('\n') }));
  const [feedback, setFeedback] = useState(null);
  const [saving, setSaving] = useState(false);
  const [country, setCountry] = useState(() => parsePhone(profile.contacts.phone)?.country ?? '');
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const errors = {};
  const addError = (id, error) => { if (error) errors[id] = error; };
  addError('profile-first-name', textError(draft.firstName, { required: 'Введите имя.' }));
  addError('profile-last-name', textError(draft.lastName, { required: 'Введите фамилию.' }));
  addError('profile-city', textError(draft.contacts.city));
  const email = draft.contacts.email.trim();
  addError('profile-email', emailError(email));
  const phoneText = draft.contacts.phone.trim();
  const phone = phoneText.length <= 60 ? parsePhone(phoneText, country) : undefined;
  if (phoneText && !phone?.isValid()) addError('profile-phone', 'Проверьте номер или укажите код страны.');
  const lines = draft.linksText.split(/\r?\n/);
  const links = lines.map(normalizeUrl);
  const badLines = links.flatMap((link, index) => link === null ? [index + 1] : []);
  if (badLines.length) addError('profile-links', `Проверьте ссылки в строках: ${badLines.join(', ')}. Используйте http:// или https://.`);
  for (const [entries, fields] of [[draft.education, educationFields], [draft.workExperience, workFields]]) {
    entries.forEach((entry, index) => fields.forEach(([key, label, required]) => {
      addError(`${entry.id}-${key}`, textError(entry[key], {
        required: required ? `Место работы ${index + 1}: заполните поле «${label}».` : undefined,
        limit: key === 'description' ? textLimits.long : textLimits.short,
      }));
    }));
  }
  const visibleErrors = Object.fromEntries(Object.entries(errors).filter(([id]) => submitted || touched[id]));
  function update(patch) {
    setDraft(previous => ({ ...previous, ...patch }));
    setFeedback(null);
    onDirty(true);
  }

  async function save(event) {
    event.preventDefault();
    if (saving) return;
    const { firstName, lastName, contacts, education, workExperience } = draft;
    if (Object.keys(errors).length) {
      flushSync(() => setSubmitted(true));
      focusFormError(event.currentTarget, errors);
      return;
    }
    setSubmitted(true);
    const trimEntries = entries => entries.map(entry => Object.fromEntries(
      Object.entries(entry).map(([key, value]) => [key, value.trim()])
    ));
    const saved = {
      version: 1, firstName: firstName.trim(), lastName: lastName.trim(),
      contacts: { phone: phone ? `${phone.number}${phone.ext ? ` ext. ${phone.ext}` : ''}` : '', email, city: contacts.city.trim(), links: links.filter(Boolean) },
      education: trimEntries(education.filter(item => educationFields.some(([key]) => item[key].trim()))),
      workExperience: trimEntries(workExperience),
    };
    setSaving(true);
    setFeedback(null);
    try {
      await onSave(saved);
      setDraft({ ...saved, linksText: saved.contacts.links.join('\n') });
      onDirty(false);
      setFeedback({ message: 'Профиль сохранён.' });
    } catch {
      setFeedback({ error: 'Не удалось сохранить профиль. Введённые данные пока остаются в форме.' });
    } finally {
      setSaving(false);
    }
  }

  return <>
    <header><div><h1>Профиль</h1><p>Добавьте данные для шапки резюме, образование и опыт работы.</p></div></header>
    <form id="profile-form" className="panel profile-form" onSubmit={save} noValidate onBlur={event => {
      const { id, value } = event.target;
      if (id && value?.trim()) setTouched(previous => ({ ...previous, [id]: true }));
      if (id === 'profile-phone' && phone?.isValid() && value !== phone.formatInternational()) {
        setDraft(previous => ({ ...previous, contacts: { ...previous.contacts, phone: phone.formatInternational() } }));
      }
      if (id === 'profile-links' && !badLines.length && lines.some((line, index) => line.trim() !== links[index])) {
        update({ linksText: links.join('\n') });
      }
    }}>
      {submitted && <FormErrors errors={visibleErrors} />}
      <p className="field-hint">Поля со звёздочкой обязательны.</p>
      <fieldset disabled={saving} className="profile-fields">
      <section className="profile-section">
        <h2>Личные данные</h2>
        <div className="two-columns">
          <ProfileField id="profile-first-name" label="Имя" value={draft.firstName} required autoComplete="given-name" error={visibleErrors['profile-first-name']}
            onChange={firstName => update({ firstName })} />
          <ProfileField id="profile-last-name" label="Фамилия" value={draft.lastName} required autoComplete="family-name" error={visibleErrors['profile-last-name']}
            onChange={lastName => update({ lastName })} />
        </div>
      </section>
      <section className="profile-section">
        <h2>Контакты</h2>
        <div className="field">
          <Label htmlFor="profile-country">Страна для местного номера</Label>
          <select id="profile-country" value={country} onChange={event => setCountry(event.target.value)}>
            <option value="">Использовать международный номер с +</option>
            {countries.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
          </select>
        </div>
        <div className="two-columns">
          {[['phone', 'Телефон', 'tel'], ['email', 'Email', 'email'], ['city', 'Город', 'text']].map(([key, label, type]) =>
            <ProfileField id={`profile-${key}`} key={key} label={label} type={type} value={draft.contacts[key]}
              error={visibleErrors[`profile-${key}`]} autoComplete={key === 'phone' ? 'tel' : key === 'email' ? 'email' : 'address-level2'}
              placeholder={key === 'phone' ? '+7 701 234 56 78' : key === 'email' ? 'name@example.com' : undefined}
              onChange={value => update({ contacts: { ...draft.contacts, [key]: value } })} />)}
          <ProfileField id="profile-links" label="Ссылки, по одной на строку" value={draft.linksText}
            multiline hint="Например, ссылка на портфолио или GitHub." placeholder="https://example.com/portfolio"
            error={visibleErrors['profile-links']} onChange={linksText => update({ linksText })} />
        </div>
      </section>
      <ProfileEntries title="Образование" singular="Учебное заведение" fields={educationFields}
        entries={draft.education} errors={visibleErrors} onChange={education => update({ education })} />
      <ProfileEntries title="Опыт работы" singular="Место работы" fields={workFields}
        entries={draft.workExperience} errors={visibleErrors} onChange={workExperience => update({ workExperience })} />
      </fieldset>
      {feedback?.error && <div className="warning" role="alert">{feedback.error}</div>}
      {feedback?.message && <div className="notice" role="status">{feedback.message}</div>}
      <Button variant="outline" className="primary" type="submit" disabled={saving}>
        {saving ? 'Сохраняем…' : feedback?.error ? 'Повторить' : 'Сохранить профиль'}
      </Button>
    </form>
  </>;
}
