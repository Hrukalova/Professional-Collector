import { test, expect } from '@playwright/test';
import { createResumeDraftHandler } from '../server/resume-draft.js';

const supabaseUrl = 'https://supabase.example.test';
const identityUrl = `${supabaseUrl}/auth/v1/user`;
const redisUrl = 'https://redis.example.test';
const groqUrl = 'https://api.groq.com/openai/v1/chat/completions';

const cases = [
  {
    id: 'catalog',
    title: 'Каталог',
    role: 'Разработчик',
    matches: [],
    facts: [
      { id: 'added-filter', text: 'Добавил фильтры в каталог.' },
      { id: 'measured-speed', text: 'Измерил время загрузки страниц.' },
    ],
  },
  {
    id: 'reports',
    title: 'Отчёты',
    role: 'Аналитик',
    matches: [],
    facts: [{ id: 'checked-reports', text: 'Проверил отчёты за квартал.' }],
  },
];

function projectRequest(authorization = 'Bearer fixture-session', forwarding = { 'x-vercel-forwarded-for': '192.0.2.10' }) {
  const headers = { 'Content-Type': 'application/json', ...forwarding };
  if (authorization) headers.Authorization = authorization;
  return new Request('https://app.example.test/api/resume-draft', {
    method: 'POST',
    headers,
    body: JSON.stringify({ mode: 'projects', cases }),
  });
}

function mockProxy({
  identity = Response.json({ id: 'fixture-user' }),
  quota = Response.json({ result: 0 }),
  groq,
  redisToken = 'fixture-redis',
} = {}) {
  const calls = [];
  const failures = [];
  const quotas = [];
  const responses = new Map([[identityUrl, identity], [redisUrl, quota], [groqUrl, groq]]);
  const handle = createResumeDraftHandler({
    groqKey: 'fixture-groq',
    redisUrl,
    redisToken,
    supabaseUrl,
    supabaseKey: 'fixture-supabase',
    reportFailure: entry => failures.push(entry),
    async fetcher(url, options) {
      const address = String(url);
      calls.push(address);
      if (address === redisUrl) quotas.push(JSON.parse(options.body));
      const response = responses.get(address);
      if (!response) throw new Error(`Unexpected upstream request to ${address}`);
      return response;
    },
  });
  return { handle, calls, failures, quotas };
}

function groqProjects(projects) {
  return Response.json({
    choices: [{ message: { content: JSON.stringify({ cases: projects }) } }],
  });
}

test('Прокси возвращает 401 без токена и не вызывает внешние сервисы', async () => {
  const { handle, calls } = mockProxy();
  const response = await handle(projectRequest(null));

  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ error: 'authentication_required' });
  expect(calls).toEqual([]);
});

test('Прокси возвращает 401, если Supabase отклонил сессию', async () => {
  const { handle, calls } = mockProxy({ identity: new Response(null, { status: 401 }) });
  const response = await handle(projectRequest('Bearer expired-fixture-session'));

  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ error: 'authentication_required' });
  expect(calls).toEqual([identityUrl]);
});

test('Прокси возвращает 503 и не вызывает Groq при отказе Redis', async () => {
  const { handle, calls, failures } = mockProxy({ quota: new Response(null, { status: 503 }) });
  const response = await handle(projectRequest());

  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: 'unavailable' });
  expect(calls).toEqual([identityUrl, redisUrl]);
  expect(response.headers.get('X-Resume-Proxy-Stage')).toBe('redis/upstream_http/503');
  expect(failures).toEqual([{ stage: 'redis', reason: 'upstream_http', upstreamStatus: 503 }]);
});

test('Прокси сообщает имя переменной при заглушке Vercel и сохраняет общий ответ клиенту', async () => {
  const { handle, calls, failures } = mockProxy({ redisToken: '[SENSITIVE]' });
  const response = await handle(projectRequest());

  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: 'unavailable' });
  expect(response.headers.has('X-Resume-Proxy-Stage')).toBe(false);
  expect(calls).toEqual([]);
  expect(failures).toEqual([{
    stage: 'configuration', reason: 'missing_or_placeholder', settings: ['UPSTASH_REDIS_REST_TOKEN'],
  }]);
});

test('Сетевой отказ при вызове Groq отличается от ошибки Redis или Supabase', async () => {
  const { handle, calls, failures } = mockProxy();
  const response = await handle(projectRequest());

  expect(response.status).toBe(502);
  expect(await response.json()).toEqual({ error: 'provider_error' });
  expect(calls).toEqual([identityUrl, redisUrl, groqUrl]);
  expect(failures).toEqual([{ stage: 'groq', reason: 'request_or_response_failed' }]);
});

test('Прокси возвращает 429 с Retry-After от Redis и не вызывает Groq', async () => {
  const { handle, calls } = mockProxy({ quota: Response.json({ result: 47 }) });
  const response = await handle(projectRequest());

  expect(response.status).toBe(429);
  expect(response.headers.get('Retry-After')).toBe('47');
  expect(await response.json()).toEqual({ error: 'rate_limit' });
  expect(calls).toEqual([identityUrl, redisUrl]);
});

test('Прокси применяет квоту с резервным заголовком IP и без заголовков IP', async () => {
  const from = '192.0.2.10';
  const cases = [
    { forwarding: { 'x-forwarded-for': `${from}, 192.0.2.20` }, address: from },
    { forwarding: {}, address: 'unknown' },
  ];
  for (const { forwarding, address } of cases) {
    const { handle, calls, quotas } = mockProxy({ quota: Response.json({ result: 47 }) });
    const response = await handle(projectRequest('Bearer fixture-session', forwarding));

    expect(response.status).toBe(429);
    expect(calls).toEqual([identityUrl, redisUrl]);
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(address));
    expect(quotas[0].slice(2, 7)).toEqual([
      4, 'pc:ai:day', 'pc:ai:minute', `pc:ai:ip:${Buffer.from(hash).toString('hex')}`, 'pc:ai:user:fixture-user',
    ]);
  }
});

test('Прокси собирает проекты из исходных фактов выбранных кейсов', async () => {
  const { handle, calls } = mockProxy({
    groq: groqProjects([
      { caseId: 'reports', factIds: ['checked-reports'] },
      { caseId: 'catalog', factIds: ['measured-speed', 'added-filter'] },
    ]),
  });
  const response = await handle(projectRequest());

  expect(response.status).toBe(200);
  const { drafts } = await response.json();
  expect(drafts.map(({ caseId, bullets }) => ({ caseId, bullets }))).toEqual([
    { caseId: 'catalog', bullets: ['Измерил время загрузки страниц.', 'Добавил фильтры в каталог.'] },
    { caseId: 'reports', bullets: ['Проверил отчёты за квартал.'] },
  ]);
  expect(calls).toEqual([identityUrl, redisUrl, groqUrl]);
});

for (const [description, invalidFactId] of [
  ['несуществующий факт', 'missing-fact'],
  ['факт другого кейса', 'checked-reports'],
]) {
  test(`Прокси возвращает 502, если Groq ссылается на ${description}`, async () => {
    const { handle, calls } = mockProxy({
      groq: groqProjects([
        { caseId: 'catalog', factIds: ['added-filter', invalidFactId] },
        { caseId: 'reports', factIds: ['checked-reports'] },
      ]),
    });
    const response = await handle(projectRequest());

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'provider_error' });
    expect(calls).toEqual([identityUrl, redisUrl, groqUrl]);
  });
}
