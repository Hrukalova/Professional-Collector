import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { supabase } from '@/lib/supabase';

export default function UpdatePasswordForm({ recoveryReady }) {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [updated, setUpdated] = useState(false);
  const [finished, setFinished] = useState(false);
  const passwordError = submitted && password.length < 8 ? 'Введите не менее 8 символов.' : '';
  const confirmationError = submitted && (!confirmation || password !== confirmation) ? 'Повторите новый пароль.' : '';

  async function save(event) {
    event.preventDefault();
    if (busy || (!updated && !recoveryReady)) return;
    setSubmitted(true);
    setFailure('');
    if (!updated && (password.length < 8 || password !== confirmation)) return;
    setBusy(true);
    let passwordChanged = updated;
    try {
      if (!updated) {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        passwordChanged = true;
        setUpdated(true);
        setPassword('');
        setConfirmation('');
      }
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) throw error;
      setFinished(true);
    } catch (error) {
      if (passwordChanged) setFailure('Пароль изменён. Не удалось завершить сеанс восстановления. Повторите выход.');
      else if (error?.code === 'same_password') setFailure('Выберите пароль, который отличается от текущего.');
      else if (error?.code === 'weak_password') setFailure('Выберите более сложный пароль.');
      else if (error?.status === 429) setFailure('Слишком много попыток. Попробуйте позже.');
      else setFailure('Не удалось изменить пароль. Попробуйте снова или запросите новую ссылку.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel auth-panel" aria-labelledby="update-password-heading">
    <h2 id="update-password-heading" className="auth-heading">Создайте новый пароль</h2>
    {finished ? <>
      <p className="notice" role="status">Пароль изменён. Войдите с новым паролем.</p>
      <a className="auth-return" href="/">Вернуться ко входу</a>
    </> : !recoveryReady && !updated ? <>
      <p className="warning" role="alert">Ссылка для сброса недействительна, уже использована или истекла. Запросите новую через «Забыли пароль?».</p>
      <a className="auth-return" href="/">Вернуться на главную</a>
    </> : <form onSubmit={save} noValidate>
      {!updated && <>
        <div className="field">
          <Label htmlFor="new-password">Новый пароль</Label>
          <Input id="new-password" type="password" autoComplete="new-password" required value={password} disabled={busy}
            onChange={event => setPassword(event.target.value)} aria-invalid={!!passwordError}
            aria-describedby="new-password-hint" />
          <p className={passwordError ? 'field-error' : 'field-hint'} id="new-password-hint">{passwordError || 'Не менее 8 символов.'}</p>
        </div>
        <div className="field">
          <Label htmlFor="confirm-password">Повторите пароль</Label>
          <Input id="confirm-password" type="password" autoComplete="new-password" required value={confirmation} disabled={busy}
            onChange={event => setConfirmation(event.target.value)} aria-invalid={!!confirmationError}
            aria-describedby={confirmationError ? 'confirm-password-error' : undefined} />
          {confirmationError && <p className="field-error" id="confirm-password-error">{confirmationError}</p>}
        </div>
      </>}
      {failure && <p className="warning" role="alert">{failure}</p>}
      <Button variant="outline" className="primary" type="submit" disabled={busy}>
        {busy ? 'Подождите…' : updated ? 'Повторить выход' : 'Сохранить пароль'}
      </Button>
    </form>}
  </section>;
}
