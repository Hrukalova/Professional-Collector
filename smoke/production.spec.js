import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import { test, expect } from '@playwright/test';

test('Production: вход, генерация, DOCX и история после обновления', async ({ page }) => {
  const { SMOKE_BASE_URL, SMOKE_TEST_EMAIL, SMOKE_TEST_PASSWORD } = process.env;
  if (!SMOKE_BASE_URL || !SMOKE_TEST_EMAIL || !SMOKE_TEST_PASSWORD) {
    throw new Error('Set SMOKE_BASE_URL, SMOKE_TEST_EMAIL and SMOKE_TEST_PASSWORD.');
  }
  const site = new URL(SMOKE_BASE_URL);
  if (site.protocol !== 'https:' || site.username || site.password || site.href !== site.origin + '/') {
    throw new Error('SMOKE_BASE_URL must be the production HTTPS origin.');
  }
  const vacancy = `PC smoke ${randomUUID()} — pc-smoke`;
  let write;
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.protocol !== 'https:' || !url.hostname.endsWith('.supabase.co')
      || url.pathname !== '/rest/v1/resumes' || request.method() !== 'POST') return;
    const row = request.postDataJSON();
    if (row?.vacancy_text === vacancy && row.id && row.owner_id) write = { request, row, url };
  });

  try {
    await page.goto(site.origin);
    if (new URL(page.url()).origin !== site.origin) throw new Error('Unexpected redirect before sign-in.');
    try {
      await page.getByLabel('Email', { exact: true }).fill(SMOKE_TEST_EMAIL);
      await page.getByLabel('Пароль', { exact: true }).fill(SMOKE_TEST_PASSWORD);
      await page.getByRole('button', { name: 'Войти', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Ваши кейсы' })).toBeVisible();
    } catch {
      throw new Error('Smoke account sign-in failed.');
    }

    await page.getByRole('button', { name: 'Создание резюме', exact: true }).click();
    await page.getByLabel('Текст вакансии').fill(vacancy);
    await page.getByRole('button', { name: 'Найти подходящие кейсы' }).click();
    await expect(page.getByText('Найдено: 1', { exact: true })).toBeVisible();
    await page.getByRole('checkbox', { name: /PC Smoke Case/ }).check();
    const responses = ['skills', 'projects'].map(mode => page.waitForResponse(response =>
      response.url() === site.origin + '/api/resume-draft'
      && response.request().method() === 'POST'
      && response.request().postDataJSON()?.mode === mode, { timeout: 25_000 }));
    const [skills, projects] = await Promise.all([
      ...responses, page.getByRole('button', { name: 'Предварительный просмотр' }).click(),
    ]);
    for (const [section, response] of [['Skills', skills], ['Projects', projects]]) {
      const requestId = response.headers()['x-vercel-id'];
      const suffix = /^[a-z0-9:.-]{1,128}$/i.test(requestId ?? '') ? ` (Vercel ID: ${requestId})` : '';
      const stage = response.headers()['x-resume-proxy-stage'];
      const diagnostic = /^redis\/(missing_client_ip|upstream_http|invalid_quota_result|request_or_response_failed)(\/[1-5][0-9]{2})?$/.test(stage ?? '')
        ? ` [${stage}]` : '';
      expect(response.status(), `${section} proxy status${suffix}${diagnostic}`).toBe(200);
    }
    const [download, saved] = await Promise.all([
      page.waitForEvent('download'),
      page.waitForResponse(response => response.request() === write?.request, { timeout: 15_000 }),
      page.getByRole('button', { name: 'Скачать .docx' }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.docx$/i);
    const doc = unzipSync(await readFile(await download.path()));
    expect(doc['word/document.xml']?.length).toBeGreaterThan(0);

    expect(saved.ok(), 'History write succeeded').toBe(true);
    await page.reload();
    await page.getByRole('button', { name: 'Мои резюме', exact: true }).click();
    await expect(page.getByRole('button', { name: vacancy, exact: false })).toBeVisible();
  } finally {
    if (write) {
      const { request, row, url } = write;
      url.search = new URLSearchParams({ id: `eq.${row.id}`, owner_id: `eq.${row.owner_id}` });
      try {
        const saved = await request.response();
        const headers = await request.allHeaders();
        const result = await fetch(url, {
          method: 'DELETE', redirect: 'error', signal: AbortSignal.timeout(8_000),
          headers: { apikey: headers.apikey, authorization: headers.authorization, Prefer: 'return=representation' },
        });
        if (!result.ok || (saved?.ok() && !(await result.json()).some(item => item.id === row.id))) throw new Error();
      } catch {
        throw new Error('Smoke history cleanup failed. Remove the PC smoke entry from the test account.');
      }
    }
  }
});
