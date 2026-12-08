import { readFile } from 'node:fs/promises';
import { strFromU8, unzipSync } from 'fflate';
import { test, expect, signIn } from './supabase-fixture.js';

async function findCasesForVacancy(page, vacancy) {
  await page.getByRole('button', { name: 'Создание резюме', exact: true }).click();
  await page.getByLabel('Текст вакансии').fill(vacancy);
  await page.getByRole('button', { name: 'Найти подходящие кейсы' }).click();
  return page.getByRole('region', { name: 'Результаты подбора' });
}

async function openProjectPreview(page, projectBullets) {
  await page.route('**/api/resume-draft', route => {
    const request = route.request().postDataJSON();
    return route.fulfill({
      json: request.mode === 'skills' ? { skills: [] } : {
        drafts: [{ caseId: 'demo-2', bullets: projectBullets }],
      },
    });
  });
  await page.goto('/');
  await signIn(page);
  const results = await findCasesForVacancy(page, 'Требуется React');
  await results.getByRole('checkbox', { name: /Лендинг/ }).check();
  await page.getByRole('button', { name: 'Предварительный просмотр' }).click();
  const preview = page.getByRole('region', { name: 'Предпросмотр резюме' });
  await expect(preview.getByRole('button', { name: 'Скачать .docx' })).toBeEnabled();
  return preview;
}

test('Подбор нормализует многословный тег, исключает дубли и сохраняет порядок при равном рейтинге', async ({ page, cloud }) => {
  const titles = ['Языковой сервис', 'Аналитическая панель'];
  Object.assign(cloud.cases[0], { title: titles[0], tags: ['Дизайн   системы'] });
  Object.assign(cloud.cases[1], { title: titles[1], tags: ['React', ' REACT ', 'react'] });
  await page.goto('/');
  await signIn(page);
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(titles);

  const results = await findCasesForVacancy(page, 'Нужны ДИЗАЙН\n   СИСТЕМЫ и React.');
  await expect(results.getByRole('status')).toHaveText('Найдено: 2');
  const options = results.getByRole('checkbox');
  await expect(options.nth(0)).toHaveAccessibleName(/Языковой сервис/);
  await expect(options.nth(1)).toHaveAccessibleName(/Аналитическая панель/);
  await expect(results.getByLabel('Совпавшие теги').locator('span'))
    .toHaveText([/^Дизайн\s+системы$/u, /^react$/iu]);
});

test('Предпросмотр отбрасывает неподтверждённый текст и оставляет исходные факты', async ({ page, cloud }) => {
  const source = cloud.cases[1];
  const unsupported = 'Провёл запуск в десяти странах.';
  const preview = await openProjectPreview(page, [source.result, unsupported]);

  await expect(preview.getByRole('status').filter({ hasText: 'Проекты.' }))
    .toContainText('Часть ответа ИИ пуста или не подтверждена.');
  await expect(preview.getByRole('textbox', { name: /Проект: Лендинг/ }))
    .toHaveValue(`• ${source.actions}\n• ${source.result}`);
});

test('DOCX содержит ручную правку и скачивается при отказе записи в историю', async ({ page, cloud }) => {
  const original = cloud.cases[1].result;
  const preview = await openProjectPreview(page, [original]);
  const project = preview.getByRole('textbox', { name: /Проект: Лендинг/ });
  await expect(project).toHaveValue(`• ${original}`);
  const edited = 'Вручную уточнил результат: React & CSS <прототип>.';
  await project.fill(edited);

  cloud.failNextWrite = 'resumes';
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    preview.getByRole('button', { name: 'Скачать .docx' }).click(),
  ]);
  const archive = unzipSync(await readFile(await download.path()));
  const documentXml = strFromU8(archive['word/document.xml']);
  const documentText = await page.evaluate(xml => {
    const document = new DOMParser().parseFromString(xml, 'application/xml');
    return Array.from(document.getElementsByTagNameNS(document.documentElement.lookupNamespaceURI('w'), 't'),
      node => node.textContent);
  }, documentXml);
  expect(documentText).toContain(edited);
  expect(documentText).not.toContain(original);

  await expect(preview.getByRole('alert')).toHaveText('Скачивание началось. Не удалось сохранить запись в «Мои резюме».');
  expect(cloud.resumes).toHaveLength(0);
  await page.getByRole('button', { name: 'Мои резюме', exact: true }).click();
  await expect(page.getByText('После первого скачивания резюме появится здесь.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Сохранённые резюме' })).toHaveCount(0);
});
