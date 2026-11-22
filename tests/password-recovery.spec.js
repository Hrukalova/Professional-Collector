import { test, expect, signIn } from './supabase-fixture.js';

test('Запрашивает письмо с точным адресом возврата', async ({ page, cloud }) => {
  await page.goto('/');
  const button = page.getByRole('button', { name: 'Забыли пароль?' });
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Сброс пароля' })).toBeVisible();
  await page.getByLabel('Email').fill('not-an-email');
  await page.getByRole('button', { name: 'Отправить ссылку' }).click();
  await expect(page.locator('#auth-email-error')).toBeVisible();
  expect(cloud.recoveryRequests).toHaveLength(0);
  await page.getByLabel('Email').fill('tester@example.com');
  await page.getByRole('button', { name: 'Отправить ссылку' }).click();
  await expect(page.getByRole('status')).toContainText('Если аккаунт существует');
  expect(cloud.recoveryRequests).toEqual([{ email: 'tester@example.com', redirectTo: 'http://127.0.0.1:5173/update-password' }]);
});

test('Проверяет новый пароль и завершает сеанс восстановления', async ({ page, cloud }) => {
  const fragment = new URLSearchParams({ type: 'recovery', access_token: 'recovery.fixture',
    refresh_token: 'test-refresh', expires_in: '3600', token_type: 'bearer' });
  await page.goto(`/update-password#${fragment}`);
  await page.getByLabel('Новый пароль', { exact: true }).fill('new-test-password');
  await page.getByLabel('Повторите пароль').fill('wrong-confirmation');
  await page.getByRole('button', { name: 'Сохранить пароль' }).click();
  await expect(page.locator('#confirm-password-error')).toBeVisible();
  expect(cloud.password).toBe('test-password');
  await page.getByLabel('Повторите пароль').fill('new-test-password');
  await page.getByRole('button', { name: 'Сохранить пароль' }).click();
  await expect(page.getByRole('status')).toContainText('Пароль изменён');
  expect(cloud.password).toBe('new-test-password');
  await page.getByRole('link', { name: 'Вернуться ко входу' }).click();
  await page.getByLabel('Email').fill('tester@example.com');
  await page.getByLabel('Пароль', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Неверный email или пароль');
  await page.getByLabel('Пароль', { exact: true }).fill('new-test-password');
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ваши кейсы' })).toBeVisible();
});

test('Прямая или просроченная ссылка не открывает смену пароля обычной сессии', async ({ page, cloud }) => {
  await page.goto('/');
  await signIn(page);
  for (const path of ['/update-password', '/update-password#error=access_denied&error_code=otp_expired']) {
    await page.goto(path);
    await expect(page.getByRole('alert')).toContainText('Ссылка для сброса недействительна');
    await expect(page.getByRole('button', { name: 'Сохранить пароль' })).toHaveCount(0);
  }
  expect(cloud.password).toBe('test-password');
});
