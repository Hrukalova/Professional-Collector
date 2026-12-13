# Professional Collector

Библиотека рабочих и учебных кейсов, из которых можно собрать резюме под конкретную вакансию. Приложение подбирает кейсы по тегам. Ты выбираешь нужные, проверяешь предложенные проекты и навыки и скачиваешь резюме в Word. Скачанные версии доступны в разделе «Мои резюме».

## Локальный запуск

1. Установи зависимости командой `npm ci`.
2. Скопируй `.env.example` в `.env.local`. Укажи URL и публичный ключ проекта Supabase, в котором созданы таблицы `profiles`, `cases` и `resumes` с RLS. Для генерации добавь `GROQ_API_KEY`.
3. Запусти `npm run dev` и открой [http://127.0.0.1:5173](http://127.0.0.1:5173). Войди тестовым аккаунтом Supabase.

Схема данных и настройки восстановления пароля описаны в [ARCHITECTURE.md](ARCHITECTURE.md).

## Локальные тесты

Установи Microsoft Edge и зависимости (`npm ci`). В PowerShell запусти Vite с тестовыми параметрами Supabase.

```powershell
$env:VITE_SUPABASE_URL = 'http://127.0.0.1:5189'
$env:VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test_fixture'
npm run dev -- --strictPort
```

Оставь Vite на порту 5173 и в другом терминале выполни `npm test`. Браузерные фикстуры перехватывают запросы Supabase и генерации. Серверные тесты подменяют `fetch` для Supabase, Redis и Groq. Для прогона достаточно тестовых значений.

## CI/CD и публикация

Workflow [CI/CD](.github/workflows/ci-cd.yml) запускается для pull request в `main` и push в `main`. Задание **Tests and build** использует Windows Server 2025, Node.js 24 и установленный Microsoft Edge. Оно выполняет `npm ci`, запускает Vite с тестовыми переменными, выполняет `npm test` и `npm run build`, затем проверяет `dist` на попадание тестовых серверных значений.

Задание **Deploy production to Vercel** запускается после успешных проверок при push в `main`. Оно использует GitHub Environment `production` и выполняет `vercel pull --yes --environment=production`, `vercel build --prod` и `vercel deploy --prebuilt --prod`. Перед загрузкой workflow сверяет коммит с текущей вершиной `main`. Vercel обслуживает фронтенд и Edge-функцию `/api/resume-draft` на одном HTTPS-домене. Прямой переход на `/update-password` обслуживается через `index.html`.

### Настройка Vercel и Supabase

1. Выбери существующий Vercel-проект. Для нового проекта без привязки к Git выполни `npx vercel@68.9.0 project add professional-collector` в нужном Vercel-аккаунте или team scope. В проекте открой **Settings → Build and Deployment** и проверь корень репозитория, пресет **Vite** и Node.js **24.x**. При ручных переопределениях команды и каталога укажи `npm run build` и `dist`. [Команда создания проекта](https://vercel.com/docs/cli/project) · [Настройки проекта](https://vercel.com/docs/project-configuration/project-settings)
2. Если репозиторий уже подключён, открой **Project → Settings → Git → Connected Git Repository → Disconnect** до первого push с workflow. В `vercel.json` дополнительно задано `git.deploymentEnabled: false`. [Настройки Git](https://vercel.com/docs/project-configuration/git-settings)
3. В **Project → Settings → Environment Variables** добавь следующие значения для окружения **Production**. Для ключа Supabase используй publishable key из **Connect**. [Типы переменных Vercel](https://vercel.com/changelog/environment-variables-now-use-config-and-secret-types)

   | Имя | Тип в Vercel | Назначение |
   | --- | --- | --- |
   | `VITE_SUPABASE_URL` | Config | HTTPS URL проекта Supabase для браузера и прокси |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | Config | Публичный ключ клиента Supabase |
   | `GROQ_API_KEY` | Secret | Ключ Groq для Edge-функции |
   | `UPSTASH_REDIS_REST_URL` | Config | HTTPS REST URL Redis для Edge-функции |
   | `UPSTASH_REDIS_REST_TOKEN` | Secret | REST-токен Redis для Edge-функции |

4. В **Project → Settings → Domains** выбери постоянный HTTPS-домен. Для публичной демонстрации проверь, что **Settings → Deployment Protection** разрешает доступ к production-домену, например при **Standard Protection**. В **Supabase → Authentication → URL Configuration** задай корень домена как **Site URL**. В **Redirect URLs** добавь точный корень с завершающим `/` для подтверждения регистрации и точный URL с `/update-password` для восстановления. Проверь, что в выбранном проекте Supabase включён вход по email и настроены таблицы с RLS, описанные в [ARCHITECTURE.md](ARCHITECTURE.md). Доставку писем проверяем на отдельном этапе. [Vercel Deployment Protection](https://vercel.com/docs/deployment-protection) · [Supabase Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)

### Настройка GitHub и проверка первого выпуска

1. В Vercel открой **Account Settings → Tokens** и создай токен для scope нужного проекта. **Project ID** доступен в **Project → Settings → General**. **Team ID** доступен в **Team → Settings → General**. Для любого scope можно получить точную пару `orgId` и `projectId` из игнорируемого файла `.vercel/project.json` после `npx vercel@68.9.0 link --project professional-collector`. [Токены Vercel](https://vercel.com/docs/cli#authentication) · [Project ID](https://vercel.com/docs/project-configuration/general-settings#project-id)
2. В GitHub открой **Repository → Settings → Environments → New environment** и создай `production`. В **Deployment branches and tags** выбери **Selected branches and tags** и добавь правило для ветки `main`. В **Environment secrets** добавь `VERCEL_TOKEN`. В **Environment variables** добавь `VERCEL_ORG_ID` и `VERCEL_PROJECT_ID`. Значения для Supabase, Groq и Upstash задаются в Vercel. [.env-файлы](.gitignore) и каталог `.vercel/` игнорируются. [GitHub Deployment Environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
3. В **GitHub → Settings → Branches** добавь для `main` правило **Require status checks to pass before merging** и выбери **Tests and build**, когда проверка появится после первого прогона. Проверь, что файлы двух новых наборов тестов входят в изменение, которое попадёт в `main`.
4. После первого push в `main` открой **GitHub → Actions → CI/CD** и проверь задания проверки, выпуска и **Production smoke** для нужного коммита. В **Vercel → Project → Deployments** проверь статус **Ready**, окружение **Production** и назначенный домен.

### Smoke-тест production

Создай отдельный тестовый аккаунт с подтверждённым email и один кейс **PC Smoke Case** с тегом `pc-smoke`, ролью «Разработчик» и непустыми действиями и результатом. Например, «Сверстал страницу и добавил форму обратной связи.» и «Подготовил прототип к защите проекта.». Другие кейсы этого аккаунта не должны иметь тег `pc-smoke`.

В GitHub Environment `production` добавь Secrets `SMOKE_TEST_EMAIL`, `SMOKE_TEST_PASSWORD` и Variable `SMOKE_BASE_URL` с постоянным HTTPS-адресом сайта. Сохрани существующие `VERCEL_TOKEN`, `VERCEL_ORG_ID` и `VERCEL_PROJECT_ID`.

Для ручных проверок создай в корне игнорируемый файл `.env.acceptance.local` и заполни значения в редакторе. Для RLS используй только публичный ключ Supabase и два выделенных аккаунта без заполненных профилей. Учётные данные RLS нужны только при локальном запуске.

```dotenv
SMOKE_BASE_URL=https://professional-collector.vercel.app
SMOKE_TEST_EMAIL=
SMOKE_TEST_PASSWORD=
RLS_SUPABASE_URL=
RLS_SUPABASE_PUBLIC_KEY=
RLS_TEST_A_EMAIL=
RLS_TEST_A_PASSWORD=
RLS_TEST_B_EMAIL=
RLS_TEST_B_PASSWORD=
```

Запусти из корня проекта на Node.js 24:

```powershell
npm ci
node --env-file=.env.acceptance.local ./node_modules/@playwright/test/cli.js test --config playwright.smoke.config.js
node --env-file=.env.acceptance.local scripts/check-rls.js
```

Тест использует установленный Edge, реальный вход, один предпросмотр с двумя запросами ИИ, один DOCX и проверку истории после перезагрузки. Он удаляет созданную им запись с правами тестового аккаунта. При прерывании процесса или ошибке очистки проверь историю этого аккаунта и удали только оставшиеся записи с префиксом `PC smoke`. Не запускай тест одновременно вручную и в CI. После `429` дождись истечения лимита. Автоматических повторов и публикации артефактов теста нет.

### Ручная приёмка и схема БД

- В отдельных профилях браузера войди двумя тестовыми аккаунтами. Создай уникальный кейс и скачай резюме в первом аккаунте. Проверь после перезагрузки профиль, кейс и историю первого аккаунта, затем убедись, что второй аккаунт видит только свои данные. Отдельно в тестовом Supabase проверь запрет прямых операций с чужими строками и доступа без сессии.
- Скрипт RLS создаёт свои вымышленные строки в `profiles`, `cases` и `resumes` для двух аккаунтов. Он проверяет запрет чтения, изменения и удаления в обе стороны и перечитывает строки как владелец. Скрипт использует INSERT и остановится при уже существующем профиле. Очистка фильтруется по владельцу и уникальному маркеру текущего запуска. При прерывании проверь выделенные аккаунты на оставшиеся записи с префиксом `PC RLS`.
- Запроси письмо с production-домена, открой ссылку на `/update-password`, смени пароль и проверь вход новым и отказ старому. Повторно открой использованную ссылку, проверь прямой переход без recovery-сессии и убедись, что локальные redirect URL сохранены.
- [supabase/schema.sql](supabase/schema.sql) описывает исходную схему для пустой БД. Для существующего проекта сначала сравни таблицы, grants и политики. Файл не является миграцией поверх уже созданных таблиц.
