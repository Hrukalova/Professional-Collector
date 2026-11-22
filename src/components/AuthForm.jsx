import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { emailError } from '@/lib/form-validation';
import { supabase, updatePasswordPath } from '@/lib/supabase';

function authMessage(error, mode) {
  const messages = {
    invalid_credentials: 'Неверный email или пароль.',
    email_not_confirmed: 'Подтвердите email по ссылке из письма и войдите снова.',
    weak_password: 'Пароль слишком простой. Выберите более сложный пароль.',
    signup_disabled: 'Регистрация сейчас недоступна.',
    email_address_not_authorized: 'Supabase ограничивает отправку писем. Используйте email команды проекта или настройте SMTP.',
    email_provider_disabled: 'В проекте Supabase отключён вход по email.',
    email_address_invalid: 'Supabase отклонил этот адрес. Проверьте email.',
    over_email_send_rate_limit: 'Достигнут лимит писем Supabase. Подождите перед следующей попыткой.',
    over_request_rate_limit: 'Слишком много попыток. Попробуйте позже.',
    captcha_failed: 'Supabase требует проверку CAPTCHA. Обратитесь к администратору проекта.',
  };
  const rawMessage = error?.message ?? '';
  if (messages[error?.code]) return messages[error.code];
  if (!error?.code && /invalid login credentials/i.test(rawMessage)) return messages.invalid_credentials;
  if (mode !== 'login' && /(?:error sending|failed to send).*email/i.test(rawMessage)) {
    const purpose = mode === 'reset' ? 'для сброса пароля' : 'подтверждения';
    return `Supabase не смог отправить письмо ${purpose}. Проверьте настройки SMTP и журнал Auth.`;
  }
  if (error?.status === 429) return messages.over_request_rate_limit;
  if ((error?.name === 'AuthRetryableFetchError' && !error.status)
    || /failed to fetch|networkerror|load failed/i.test(rawMessage)) {
    return 'Браузер не смог подключиться к Supabase. Проверьте подключение и попробуйте открыть приложение в другом браузере.';
  }
  if (mode === 'register' && error?.status >= 500) {
    return 'Supabase вернул ошибку при регистрации. Проверьте последнюю запись в журнале Auth.';
  }
  return 'Не удалось завершить запрос. Попробуйте ещё раз.';
}

function describeFailure(error, mode) {
  const code = typeof error?.code === 'string' && /^[a-z][a-z0-9_]{0,79}$/.test(error.code) ? error.code : '';
  const status = Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599 ? `HTTP ${error.status}` : '';
  return { message: authMessage(error, mode), detail: [code, status].filter(Boolean).join(' · ') };
}

export default function AuthForm() {
  const [mode, setMode] = useState('login');
  const register = mode === 'register';
  const reset = mode === 'reset';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(null);
  const [notice, setNotice] = useState('');
  const invalidEmail = submitted && (!email.trim() ? 'Введите email.' : emailError(email));
  const invalidPassword = submitted && (!password ? 'Введите пароль.'
    : register && password.length < 8 ? 'Введите не менее 8 символов.' : '');

  function switchMode(next) {
    setMode(next);
    setPassword('');
    setSubmitted(false);
    setFailure(null);
    setNotice('');
  }

  async function submit(event) {
    event.preventDefault();
    if (busy || !supabase) return;
    setSubmitted(true);
    setFailure(null);
    setNotice('');
    if (!email.trim() || emailError(email) || (!reset && !password) || (register && password.length < 8)) return;
    setBusy(true);
    const credentials = { email: email.trim(), password };
    try {
      if (reset) {
        const { error } = await supabase.auth.resetPasswordForEmail(credentials.email, {
          redirectTo: new URL(updatePasswordPath, window.location.origin).href,
        });
        if (error && error.code !== 'user_not_found') setFailure(describeFailure(error, mode));
        else setNotice('Если аккаунт существует, на этот адрес придёт ссылка для сброса пароля. Проверьте входящие и спам.');
        return;
      }
      const { data, error } = register ? await supabase.auth.signUp({
        ...credentials, options: { emailRedirectTo: new URL(import.meta.env.BASE_URL, window.location.origin).href },
      }) : await supabase.auth.signInWithPassword(credentials);
      if (error) { setFailure(describeFailure(error, mode)); return; }
      if (!data.session && register) {
        setPassword('');
        setSubmitted(false);
        setNotice('Если этот адрес можно зарегистрировать, на него придёт письмо. Подтвердите адрес и войдите.');
      }
    } catch (error) {
      setFailure(describeFailure(error, mode));
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel auth-panel" aria-label="Авторизация">
    {reset ? <h2 className="auth-heading">Сброс пароля</h2> : <div className="auth-switch" aria-label="Способ авторизации">
      <Button variant="outline" type="button" aria-pressed={!register} disabled={busy} onClick={() => switchMode('login')}>Вход</Button>
      <Button variant="outline" type="button" aria-pressed={register} disabled={busy} onClick={() => switchMode('register')}>Регистрация</Button>
    </div>}
    {!supabase && <p className="warning" role="alert">Подключение к Supabase не настроено. Проверьте URL проекта и публичный ключ в .env.local.</p>}
    <form noValidate onSubmit={submit}>
      <div className="field">
        <Label htmlFor="auth-email">Email</Label>
        <Input id="auth-email" type="email" autoComplete="email" placeholder="name@example.com" value={email}
          required disabled={busy} aria-invalid={!!invalidEmail} aria-describedby={invalidEmail ? 'auth-email-error' : undefined}
          onChange={event => setEmail(event.target.value)} />
        {invalidEmail && <p id="auth-email-error" className="field-error">{invalidEmail}</p>}
      </div>
      {!reset && <div className="field">
        <Label htmlFor="auth-password">Пароль</Label>
        <Input id="auth-password" type="password" autoComplete={register ? 'new-password' : 'current-password'}
          value={password} required disabled={busy} aria-invalid={!!invalidPassword}
          aria-describedby={invalidPassword ? 'auth-password-error' : register ? 'auth-password-hint' : undefined}
          onChange={event => setPassword(event.target.value)} />
        {invalidPassword ? <p id="auth-password-error" className="field-error">{invalidPassword}</p>
          : register && <p id="auth-password-hint" className="field-hint">Не менее 8 символов.</p>}
      </div>}
      {failure && <p className="warning" role="alert">
        {failure.message}
        {failure.detail && <><br /><small>{failure.detail}</small></>}
      </p>}
      {notice && <p className="notice" role="status">{notice}</p>}
      <Button variant="outline" className="primary" type="submit" disabled={busy || !supabase}>
        {busy ? 'Подождите…' : reset ? 'Отправить ссылку' : register ? 'Создать аккаунт' : 'Войти'}
      </Button>
    </form>
    {!register && <Button variant="outline" className="auth-secondary" type="button" disabled={busy}
      onClick={() => switchMode(reset ? 'login' : 'reset')}>
      {reset ? 'Вернуться ко входу' : 'Забыли пароль?'}
    </Button>}
  </section>;
}
