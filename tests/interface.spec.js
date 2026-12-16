import { test, expect, signIn } from './supabase-fixture.js';
import { verifySkills } from '../server/resume-skills.js';
import { emailError, normalizeUrl, safeXmlText } from '../src/lib/form-validation.js';

test('Welcome, обе темы, hover, переход и сохранение темы', async ({ page, cloud }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Ваш опыт.');
  await page.screenshot({ path: 'test-results/welcome-light.png', fullPage: true });
  for (const width of [1366, 1440]) {
    await page.setViewportSize({ width, height: width === 1366 ? 768 : 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const figure = page.locator('.figure-space').first();
    await figure.hover();
    await expect.poll(() => figure.evaluate(el => getComputedStyle(el).transform)).not.toBe('none');
  }
  await page.getByRole('switch', { name: 'Темная тема' }).click();
  await expect(page.locator('html')).toHaveClass('dark');
  await expect(page.getByRole('button', { name: 'Войти', exact: true })).toHaveCSS('background-color', 'rgb(165, 102, 139)');
  await page.screenshot({ path: 'test-results/welcome-dark.png', fullPage: true });
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'Ваши кейсы' })).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveClass('dark');
  await expect(page.getByRole('heading', { name: 'Ваши кейсы' })).toBeVisible();
  await page.screenshot({ path: 'test-results/library-dark.png', fullPage: true });
  await page.getByRole('button', { name: 'Выйти', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Войти', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('Кружок переключателя темы остаётся внутри кнопки в обоих состояниях', async ({ page, cloud }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const toggle = page.getByRole('switch', { name: 'Темная тема' });
  const gaps = () => toggle.evaluate(button => {
    const track = button.getBoundingClientRect();
    const thumb = button.querySelector('[data-slot=switch-thumb]').getBoundingClientRect();
    return {
      left: Math.round(thumb.left - track.left),
      right: Math.round(track.right - thumb.right),
      top: Math.round(thumb.top - track.top),
      bottom: Math.round(track.bottom - thumb.bottom),
    };
  });

  await expect(toggle).not.toBeChecked();
  await expect.poll(gaps).toEqual({ left: 6, right: 22, top: 14, bottom: 14 });
  // Reach the switch using the same focus order as a keyboard user.
  await page.getByRole('link', { name: 'Как это работает' }).focus();
  await page.keyboard.press('Tab');
  await expect(toggle).toBeFocused();
  await page.keyboard.press('Space');
  await expect(toggle).toBeChecked();
  await expect.poll(gaps).toEqual({ left: 22, right: 6, top: 14, bottom: 14 });
  await page.keyboard.press('Space');
  await expect(toggle).not.toBeChecked();
  await expect.poll(gaps).toEqual({ left: 6, right: 22, top: 14, bottom: 14 });
});

test('Кейсы: валидация, создание, тема в форме, сохранение, фильтр, правка и удаление', async ({ page, cloud }) => {
  await page.goto('/');
  await signIn(page);
  await page.getByRole('button', { name: '+ Создать кейс', exact: true }).click();
  await page.getByRole('button', { name: 'Сохранить кейс' }).click();
  await expect(page.locator('#title-error')).toHaveText('Введите название кейса.');
  await expect(page.locator('#form-errors')).toBeFocused();
  await page.getByLabel('Название кейса *').fill('Проверочный проект');
  await page.getByLabel('Моя роль *').fill('Разработчик');
  await page.getByLabel('Результат', { exact: true }).fill('Проверено сохранение');
  await page.getByLabel('Теги через запятую').fill('React, Проверка');
  await expect(page.getByLabel('Теги через запятую')).toHaveValue('React, Проверка');
  await page.getByLabel('Ссылка', { exact: true }).fill('javascript:alert(1)');
  await page.getByRole('button', { name: 'Сохранить кейс' }).click();
  await expect(page.locator('#evidenceUrl-error')).toHaveText('Введите полную ссылку с http:// или https://.');
  await expect(page.getByLabel('Ссылка', { exact: true })).toBeFocused();
  await page.getByLabel('Ссылка', { exact: true }).fill('https://example.com');
  await page.getByRole('switch', { name: 'Темная тема' }).click();
  await expect(page.getByLabel('Название кейса *')).toHaveValue('Проверочный проект');
  await expect(page.getByLabel('Теги через запятую')).toHaveValue('React, Проверка');
  await page.screenshot({ path: 'test-results/case-dark.png', fullPage: true });
  await page.getByRole('button', { name: 'Сохранить кейс' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Проверочный проект' })).toBeVisible();
  await page.getByLabel('Тег', { exact: true }).selectOption('Проверка');
  await expect(page.locator('.card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Открыть кейс' }).click();
  await page.getByLabel('Название кейса *').fill('Обновленный проект');
  await page.getByRole('button', { name: 'Сохранить кейс' }).click();
  await expect(page.getByRole('heading', { name: 'Обновленный проект' })).toBeVisible();
  await page.getByRole('button', { name: 'Открыть кейс' }).click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Удалить кейс' }).click();
  await expect(page.getByRole('heading', { name: 'Обновленный проект' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Создание резюме', exact: true }).click();
  await page.getByLabel('Текст вакансии').fill('Нужен React разработчик');
  await page.reload();
  await page.getByRole('button', { name: 'Создание резюме', exact: true }).click();
  await expect(page.getByLabel('Текст вакансии')).toHaveValue('Нужен React разработчик');
  await expect(page.getByRole('button', { name: 'Найти подходящие кейсы' })).toBeEnabled();
});

test('Создание резюме скачивает отредактированный DOCX и восстанавливает его из истории', async ({ page, cloud }, testInfo) => {
  const apiCalls = [];
  await page.route('**/api/resume-draft', async route => {
    const request = route.request().postDataJSON();
    apiCalls.push(request);
    if (request.mode === 'skills') {
      await route.fulfill({ json: { skills: [{
        name: 'Форма обратной связи', level: 'базовый', source: 'inferred',
        evidence: [{ caseId: 'demo-2', factId: 'actions-1', title: 'Лендинг для учебного проекта', text: 'Добавил форму обратной связи.' }],
      }] } });
      return;
    }
    await route.fulfill({ json: {
      drafts: [{ caseId: 'demo-2', bullets: ['Подготовил работающий прототип к защите проекта.'] }],
    } });
  });
  await page.goto('/');
  await signIn(page);
  await page.getByRole('button', { name: 'Создание резюме', exact: true }).click();
  const vacancy = page.getByLabel('Текст вакансии');
  const search = page.getByRole('button', { name: 'Найти подходящие кейсы' });
  const preview = page.getByRole('button', { name: 'Предварительный просмотр' });
  await expect(search).toBeDisabled();
  await vacancy.fill('Нужен ReactNative');
  await search.click();
  await expect(page.getByText(/Совпадений по тегам нет/)).toBeVisible();
  await vacancy.fill('Нужны FIGMA, React, CSS, повторно CSS');
  await search.click();
  const results = page.getByRole('region', { name: 'Результаты подбора' });
  await expect(results.getByRole('checkbox')).toHaveCount(2);
  await expect(results.getByRole('checkbox').first()).toHaveAccessibleName(/Лендинг/);
  await expect(preview).toHaveCount(0);
  await results.getByRole('checkbox').first().check();
  await expect(preview).toBeVisible();
  await page.getByRole('button', { name: 'Перейти в профиль' }).click();
  await page.getByLabel('Имя *', { exact: true }).fill('Анна');
  await page.getByLabel('Фамилия *').fill('Тестова');
  await page.getByLabel('Email').fill('test@example.com');
  await page.getByRole('button', { name: 'Добавить образование' }).click();
  await page.getByLabel('Учебное заведение', { exact: true }).fill('Тестовый вуз');
  await page.getByRole('button', { name: 'Добавить место работы' }).click();
  await page.getByLabel('Компания *').fill('Тестовая компания');
  await page.getByLabel('Должность *').fill('Аналитик');
  await page.getByRole('button', { name: 'Сохранить профиль' }).click();
  await expect(page.getByRole('status')).toHaveText('Профиль сохранён.');
  await page.getByRole('button', { name: 'Создание резюме', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Перейти в профиль' })).toHaveCount(0);
  await expect(results.getByRole('checkbox').first()).toBeChecked();
  const controls = page.getByRole('region', { name: 'Подбор кейсов' });
  const beforeCollapse = await controls.boundingBox();
  await page.getByRole('button', { name: 'Свернуть меню' }).click();
  await expect(page.getByRole('navigation', { name: 'Основная навигация' })).toBeHidden();
  expect((await controls.boundingBox()).width).toBeGreaterThan(beforeCollapse.width);
  await expect(page.getByRole('button', { name: 'Профиль', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Открыть меню' }).click();
  await preview.click();
  const sheet = page.getByRole('region', { name: 'Предпросмотр резюме' });
  await expect(sheet).toBeFocused();
  await expect(sheet.getByRole('textbox', { name: 'Имя в резюме' })).toHaveValue('Анна Тестова');
  await expect(sheet.getByRole('textbox', { name: 'Контакты в резюме' })).toHaveValue('test@example.com');
  await expect(sheet.getByRole('textbox', { name: 'Образование 1: название' })).toHaveValue('Тестовый вуз');
  await expect(sheet.getByRole('textbox', { name: 'Опыт работы 1: название' })).toHaveValue(/Тестовая компания/);
  await sheet.getByRole('textbox', { name: 'Имя в резюме' }).fill('Анна Для Резюме');
  await sheet.getByRole('textbox', { name: 'Заголовок: Проекты' }).fill('Мои проекты');
  const project = sheet.getByRole('textbox', { name: /Проект: Лендинг/ });
  const skills = sheet.getByRole('textbox', { name: 'Навыки', exact: true });
  await expect(project).toHaveValue('• Подготовил работающий прототип к защите проекта.');
  await expect(skills).toHaveValue('• Форма обратной связи — базовый');
  await sheet.getByText('На чём основаны уровни навыков').click();
  await expect(sheet.getByText('Оценка по кейсам')).toBeVisible();
  await project.fill('Отредактированный проект');
  await skills.fill('Отредактированный навык');
  await preview.click();
  await expect(project).toHaveValue('Отредактированный проект');
  await expect(skills).toHaveValue('Отредактированный навык');
  const [firstDownload] = await Promise.all([
    page.waitForEvent('download'),
    sheet.getByRole('button', { name: 'Скачать .docx' }).click(),
  ]);
  expect(firstDownload.suggestedFilename()).toMatch(/React.*\.docx$/);
  await firstDownload.saveAs(testInfo.outputPath('resume.docx'));
  const controlsBounds = await page.getByRole('region', { name: 'Подбор кейсов' }).boundingBox();
  const sheetBounds = await sheet.boundingBox();
  expect(sheetBounds.x).toBeGreaterThan(controlsBounds.x + controlsBounds.width);
  expect(apiCalls.map(call => call.mode)).toEqual(['skills', 'projects']);
  expect(apiCalls[0].cases.map(item => item.id)).toEqual(['demo-2']);
  expect(apiCalls[0].cases[0].tags).toContain('React');
  expect(apiCalls[0].cases[0].facts.map(fact => fact.field)).toEqual(['actions', 'result']);
  expect(JSON.stringify(apiCalls[0])).not.toContain('test@example.com');
  await page.reload();
  await page.getByRole('button', { name: 'Профиль', exact: true }).click();
  await expect(page.getByLabel('Имя *', { exact: true })).toHaveValue('Анна');
  await expect(page.getByLabel('Учебное заведение', { exact: true })).toHaveValue('Тестовый вуз');
  await expect(page.getByLabel('Компания *')).toHaveValue('Тестовая компания');
  await page.getByLabel('Email').fill('new@example.com');
  await page.getByRole('button', { name: 'Сохранить профиль' }).click();
  await page.getByRole('button', { name: 'Мои резюме', exact: true }).click();
  await page.getByRole('button', { name: /Нужны FIGMA/ }).click();
  await page.getByText('Текст вакансии', { exact: true }).click();
  await expect(page.getByText('Нужны FIGMA, React, CSS, повторно CSS', { exact: true }).last()).toBeVisible();
  const [secondDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Скачать снова' }).click(),
  ]);
  expect(secondDownload.suggestedFilename()).toBe(firstDownload.suggestedFilename());
  await secondDownload.saveAs(testInfo.outputPath('resume-again.docx'));
  const history = cloud.resumes;
  expect(history).toHaveLength(1);
  expect(history[0]).toMatchObject({
    selected_case_ids: ['demo-2'],
    generated_text: {
      name: 'Анна Для Резюме',
      headings: { projects: 'Мои проекты' },
      contacts: ['test@example.com'],
      projects: [{ id: 'demo-2', text: 'Отредактированный проект' }],
      skills: 'Отредактированный навык',
    },
  });
  expect(apiCalls).toHaveLength(2);
});

test('Прямо указанный уровень из позднего кейса важнее оценки модели', () => {
  const cases = Array.from({ length: 4 }, (_, index) => ({
    id: `case-${index}`,
    title: `Проект ${index}`,
    tags: index === 0 ? ['Python', 'Docker'] : [],
    facts: [{
      id: 'actions-1',
      text: index === 3 ? 'Владею Питоном на продвинутом уровне.' : 'Использовал Python для подготовки отчёта.',
    }],
  }));
  const evidence = [{ caseId: 'case-0', factId: 'actions-1' }];
  const skills = verifySkills({ skills: [
    { name: 'Python', level: 'базовый', evidence },
    { name: 'Docker', level: 'продвинутый', evidence },
  ] }, cases);
  expect(skills).toMatchObject([{
    name: 'Python', level: 'продвинутый', source: 'declared',
    evidence: [{ caseId: 'case-3', assessmentOnly: true }],
  }]);
});

test('Поля профиля отмечают ошибки, нормализуют контакты и защищают несохранённые правки', async ({ page, cloud }) => {
  await page.goto('/');
  await signIn(page);
  await page.getByRole('button', { name: 'Профиль', exact: true }).click();
  const email = page.getByLabel('Email', { exact: true });
  await email.fill('broken@');
  await expect(email).toHaveAttribute('aria-invalid', 'false');
  const phone = page.getByLabel('Телефон', { exact: true });
  await phone.focus();
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await email.fill('name+resume@example.com');
  await expect(email).toHaveAttribute('aria-invalid', 'false');
  await phone.fill('+44 (20) 7946 0958');
  const links = page.getByLabel('Ссылки, по одной на строку');
  await links.fill('example.com/portfolio\njavascript:blocked');
  await page.getByLabel('Имя *', { exact: true }).fill('  Анна  ');
  await expect(page.locator('#profile-links-error')).toContainText('строках: 2');
  await links.fill('example.com/portfolio');
  await page.getByLabel('Фамилия *', { exact: true }).fill('Тестова');
  await expect(links).toHaveValue('https://example.com/portfolio');
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Остаться' }).click();
  await expect(email).toHaveValue('name+resume@example.com');
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ваши кейсы' })).toBeVisible();
  const [profile] = cloud.profiles;
  expect(profile).toMatchObject({ first_name: 'Анна', contacts: {
    phone: '+442079460958', email: 'name+resume@example.com', links: ['https://example.com/portfolio'],
  } });
});

test('Пустые навыки не блокируют проекты, повтор учитывает лимит и предлагает применить правки', async ({ page, cloud }) => {
  let attempts = 0;
  let projects = 0;
  await page.route('**/api/resume-draft', async route => {
    const request = route.request().postDataJSON();
    if (request.mode === 'projects') {
      projects += 1;
      return route.fulfill({ json: { drafts: request.cases.map(item => ({ caseId: item.id, bullets: [item.facts[0].text] })) } });
    }
    attempts += 1;
    if (attempts === 1) return route.fulfill({ json: { skills: [] } });
    if (attempts === 2) return route.fulfill({ status: 429, headers: { 'Retry-After': '3' }, json: {} });
    const [item] = request.cases;
    const [fact] = item.facts;
    return route.fulfill({ json: { skills: [{
      name: 'Подготовка прототипов', level: 'уверенный', source: 'inferred',
      evidence: [{ title: item.title, caseId: item.id, factId: fact.id, text: fact.text }],
    }] } });
  });
  await page.goto('/');
  await signIn(page);
  await page.getByRole('button', { name: 'Создание резюме', exact: true }).click();
  await page.getByLabel('Текст вакансии').fill('Нужен React');
  await page.getByRole('button', { name: 'Найти подходящие кейсы' }).click();
  await page.getByRole('region', { name: 'Результаты подбора' }).getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Предварительный просмотр' }).click();
  const skills = page.getByRole('textbox', { name: 'Навыки', exact: true });
  await expect(skills).toHaveValue(/Вёрстка веб-страниц/);
  await skills.fill('Навык пользователя');
  const retry = page.getByRole('button', { name: 'Повторить только для навыков' });
  await retry.click();
  await expect(page.getByText(/Достигнут лимит ИИ/)).toBeVisible();
  await expect(retry).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Скачать .docx' })).toBeEnabled();
  await expect(retry).toBeEnabled({ timeout: 6000 });
  await retry.click();
  const apply = page.getByRole('button', { name: 'Применить новый вариант' });
  await expect(apply).toBeVisible();
  await expect(skills).toHaveValue('Навык пользователя');
  await apply.click();
  await expect(skills).toHaveValue('• Подготовка прототипов — уверенный');
  expect(projects).toBe(1);
});

test('Проверка форматов и XML сохраняет допустимый пользовательский текст', () => {
  expect(emailError('name+resume@example.com')).toBe('');
  expect(emailError('name@-example.com')).not.toBe('');
  expect(normalizeUrl('example.com/profile')).toBe('https://example.com/profile');
  expect(normalizeUrl('javascript:blocked')).toBeNull();
  expect(safeXmlText('React < Vue & текст\u0000\n😀')).toBe('React < Vue & текст\n😀');
});

test('Навыки принимают переформулированное название с цитатой и восстанавливаются из действий при пустом ответе', () => {
  const cases = [{ id: 'demo', title: 'Лендинг', tags: ['React'], facts: [
    { id: 'action', text: 'Сверстал страницу и добавил форму обратной связи.' },
  ] }];
  expect(verifySkills({ skills: [] }, cases)).toMatchObject([{ name: 'Вёрстка веб-страниц', level: 'базовый' }]);
  expect(verifySkills({ skills: [{
    name: 'Разработка веб-форм', level: 'базовый',
    evidence: [{ caseId: 'demo', factId: 'action', quote: 'добавил форму обратной связи' }],
  }] }, cases)).toMatchObject([{ name: 'Разработка веб-форм' }]);
});

test('Игнорирует прежние записи браузера при входе', async ({ page, cloud }) => {
  const legacy = {
    'professional-collector:v1': JSON.stringify({
      version: 1, vacancy: 'Прежняя вакансия',
      cases: [{ id: 'legacy', title: 'Мой старый кейс', role: 'Разработчик', problem: '', actions: '', result: '', tags: [], evidence: [] }],
    }),
    'professional-collector:profile:v1': JSON.stringify({
      version: 1, firstName: 'Старое имя', lastName: 'Старая фамилия',
      contacts: { phone: '', email: '', city: '', links: [] }, education: [], workExperience: [],
    }),
    'professional-collector:resume-history:v1': 'Прежняя история',
  };
  await page.addInitScript(entries => {
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, legacy);
  await page.goto('/');
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'Мой старый кейс' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Перенести данные из этого браузера?' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Профиль', exact: true }).click();
  await expect(page.getByLabel('Имя *', { exact: true })).toHaveValue('');
  await page.getByRole('button', { name: 'Создание резюме', exact: true }).click();
  await expect(page.getByLabel('Текст вакансии')).toHaveValue('');
  expect(cloud.cases.some(item => item.id === 'legacy')).toBe(false);
  expect(cloud.profiles).toHaveLength(0);
  expect(cloud.resumes).toHaveLength(0);
  expect(await page.evaluate(keys => Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)])),
    Object.keys(legacy))).toEqual(legacy);
});

test('Повторяет сохранение кейса и профиля после отказа базы, сохраняя черновики', async ({ page, cloud }) => {
  await page.goto('/');
  await signIn(page);
  await page.getByRole('button', { name: '+ Создать кейс' }).click();
  await page.getByLabel('Название кейса *').fill('Кейс для повтора');
  await page.getByLabel('Моя роль *').fill('UX-дизайнер');
  cloud.failNextWrite = 'cases';
  await page.getByRole('button', { name: 'Сохранить кейс' }).click();
  await expect(page.getByRole('alert')).toContainText('Не удалось сохранить кейс');
  await expect(page.getByLabel('Название кейса *')).toHaveValue('Кейс для повтора');
  await expect(page.getByLabel('Моя роль *')).toHaveValue('UX-дизайнер');
  await page.getByRole('button', { name: 'Повторить', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Кейс для повтора' })).toBeVisible();
  expect(cloud.cases.filter(item => item.title === 'Кейс для повтора')).toHaveLength(1);

  await page.getByRole('button', { name: 'Профиль', exact: true }).click();
  await page.getByLabel('Имя *', { exact: true }).fill('Анна');
  await page.getByLabel('Фамилия *', { exact: true }).fill('Тестова');
  cloud.failNextWrite = 'profiles';
  await page.getByRole('button', { name: 'Сохранить профиль' }).click();
  await expect(page.getByRole('alert')).toContainText('Не удалось сохранить профиль');
  await expect(page.getByLabel('Имя *', { exact: true })).toHaveValue('Анна');
  await expect(page.getByLabel('Фамилия *', { exact: true })).toHaveValue('Тестова');
  await page.getByRole('button', { name: 'Повторить', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Профиль сохранён.');
  expect(cloud.profiles).toHaveLength(1);
});

test('Регистрация просит подтвердить адрес и после неверного пароля остаётся экран входа', async ({ page, cloud }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Регистрация' }).click();
  await page.getByLabel('Email', { exact: true }).fill('tester@example.com');
  await page.getByLabel('Пароль', { exact: true }).fill('short');
  await page.getByRole('button', { name: 'Создать аккаунт' }).click();
  await expect(page.locator('#auth-password-error')).toContainText('8 символов');
  await page.getByLabel('Пароль', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Создать аккаунт' }).click();
  await expect(page.getByRole('status')).toContainText('Подтвердите адрес');
  expect(cloud.signUps).toEqual(['tester@example.com']);
  await page.getByRole('button', { name: 'Вход', exact: true }).click();
  await page.getByLabel('Пароль', { exact: true }).fill('wrong-password');
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Неверный email или пароль');
  await expect(page.getByRole('heading', { name: 'Ваши кейсы' })).toHaveCount(0);
  await signIn(page);
  await page.getByRole('button', { name: 'Выйти', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Войти', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ваши кейсы' })).toHaveCount(0);
});
test('Ошибка отправки письма отделена от сетевого сбоя', async ({ page, cloud }) => {
  await page.route('**/auth/v1/signup?*', route => route.fulfill({
    status: 500,
    headers: { 'access-control-allow-origin': '*' },
    json: { error_code: 'unexpected_failure', msg: 'Error sending confirmation email' },
  }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Регистрация' }).click();
  await page.getByLabel('Email', { exact: true }).fill('tester@example.com');
  await page.getByLabel('Пароль', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Создать аккаунт' }).click();
  await expect(page.getByRole('alert')).toContainText('Supabase не смог отправить письмо подтверждения');
  await expect(page.getByRole('alert')).toContainText('HTTP 500');
});

test('Уменьшение движения отключает hover-трансформации', async ({ page, cloud }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const figure = page.locator('.figure-space').first();
  await figure.hover();
  await expect.poll(() => figure.evaluate(el => getComputedStyle(el).transform)).toBe('none');
  await page.getByLabel('Email', { exact: true }).fill('tester@example.com');
  await page.getByLabel('Пароль', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Войти', exact: true }).focus();
  await expect(page.getByRole('button', { name: 'Войти', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Ваши кейсы' })).toBeVisible();
});

test('Aurora движется, останавливается и сохраняет паузу; карточки используют backdrop blur', async ({ page, cloud }) => {
  await page.goto('/');
  const blob = page.locator('.blob-a');
  const before = await blob.evaluate(el => getComputedStyle(el).transform);
  await expect.poll(() => blob.evaluate(el => getComputedStyle(el).transform)).not.toBe(before);
  await page.getByRole('button', { name: 'Остановить анимацию фона' }).click();
  await expect(page.locator('.aurora')).toHaveAttribute('data-paused', 'true');
  await expect(blob).toHaveCSS('animation-play-state', 'paused');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Остановить анимацию фона' })).toHaveAttribute('aria-pressed', 'true');
  await signIn(page);
  await page.mouse.move(0, 0);
  await expect(page.locator('.card').first()).toHaveCSS('backdrop-filter', 'blur(20px) saturate(1.15)');
  await expect(page.locator('.card').first()).toHaveCSS('background-color', 'rgba(255, 255, 255, 0.4)');
  const card = page.locator('.card').first();
  await card.hover();
  await expect.poll(() => card.evaluate(el => getComputedStyle(el).transform)).not.toBe('none');
  await page.screenshot({ path: 'test-results/library-light.png', fullPage: true });
});
