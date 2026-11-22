import { test as base, expect } from '@playwright/test';

const owner = '06f22f20-3adf-4e36-91b5-e951a691e04d';
const user = { id: owner, email: 'tester@example.com', aud: 'authenticated', role: 'authenticated',
  app_metadata: {}, user_metadata: {}, created_at: '2026-11-01T00:00:00Z' };
const now = '2026-11-11T00:00:00Z';
const demo = [
  {
    id: 'demo-1', title: 'Исследование студенческого сервиса', role: 'UX-исследователь',
    actions: 'Провел интервью с 8 студентами и собрал прототип каталога.',
    result: 'Проверил прототип и определил три направления улучшения.', tags: ['UX', 'Исследования', 'Figma'],
  },
  {
    id: 'demo-2', title: 'Лендинг для учебного проекта', role: 'Frontend-разработчик',
    actions: 'Сверстал страницу и добавил форму обратной связи.',
    result: 'Подготовил работающий прототип к защите проекта.', tags: ['React', 'CSS', 'JavaScript'],
  },
].map(item => ({ ...item, owner_id: owner, created_at: now, updated_at: now, problem: '', evidence: [], is_demo: true }));

export async function signIn(page) {
  await page.getByLabel('Email', { exact: true }).fill(user.email);
  await page.getByLabel('Пароль', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ваши кейсы' })).toBeVisible();
}

export const test = base.extend({
  cloud: async ({ page }, use) => {
    const cloud = { profiles: [], cases: structuredClone(demo), resumes: [], signUps: [], failNextWrite: null,
      recoveryRequests: [], password: 'test-password' };
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
      'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version, prefer, range, range-unit, accept-profile, content-profile',
    };
    const respond = (route, json, status = 200) => route.fulfill({
      status, headers, ...(status === 204 ? {} : { json }),
    });
    await page.route('**/auth/v1/**', route => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (request.method() === 'OPTIONS') return respond(route, null, 204);
      if (path.endsWith('/signup')) {
        cloud.signUps.push(request.postDataJSON().email);
        return respond(route, user);
      }
      if (path.endsWith('/recover')) {
        cloud.recoveryRequests.push({ email: request.postDataJSON().email,
          redirectTo: new URL(request.url()).searchParams.get('redirect_to') });
        return respond(route, {});
      }
      if (path.endsWith('/token')) {
        if (request.postDataJSON().password !== cloud.password) {
          return respond(route, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
        }
        const exp = Math.floor(Date.now() / 1000) + 3600;
        const payload = Buffer.from(JSON.stringify({ sub: owner, role: 'authenticated', exp })).toString('base64url');
        return respond(route, { user, access_token: `eyJhbGciOiJIUzI1NiJ9.${payload}.fixture`,
          refresh_token: 'test-refresh', expires_in: 3600, expires_at: exp, token_type: 'bearer' });
      }
      if (path.endsWith('/logout')) return respond(route, null, 204);
      if (path.endsWith('/user')) {
        if (request.method() === 'PUT') cloud.password = request.postDataJSON().password;
        return respond(route, user);
      }
      return respond(route, {}, 404);
    });
    await page.route('**/rest/v1/**', route => {
      const request = route.request();
      const url = new URL(request.url());
      const table = cloud[url.pathname.split('/').at(-1)];
      const method = request.method();
      if (method === 'OPTIONS') return respond(route, null, 204);
      const auth = request.headers().authorization;
      if (!auth?.endsWith('.fixture')) return respond(route, { message: 'Access denied' }, 403);
      const id = url.searchParams.get('id')?.slice(3);
      const matching = row => row.owner_id === owner && (!id || row.id === id);
      if (method === 'GET') {
        const rows = table.filter(matching).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || String(a.id).localeCompare(String(b.id)));
        return respond(route, url.searchParams.has('limit')
          ? rows.slice(Number(url.searchParams.get('offset') || 0), Number(url.searchParams.get('offset') || 0) + Number(url.searchParams.get('limit')))
          : rows);
      }
      if (method === 'DELETE') {
        const index = table.findIndex(matching);
        if (index !== -1) table.splice(index, 1);
        return respond(route, null, 204);
      }
      if (table === cloud[cloud.failNextWrite]) {
        cloud.failNextWrite = null;
        return respond(route, { message: 'Temporary database failure' }, 500);
      }
      const input = [request.postDataJSON()].flat();
      if (input.some(row => row.owner_id !== owner)) return respond(route, { message: 'Access denied' }, 403);
      const prefer = request.headers().prefer || '';
      const result = [];
      for (const row of input) {
        const index = table.findIndex(item => item.owner_id === owner && item.id === row.id);
        if (index !== -1 && prefer.includes('ignore-duplicates')) continue;
        if (index !== -1) table[index] = { ...table[index], ...row };
        else table.push(row);
        result.push(row);
      }
      const single = request.headers().accept?.includes('vnd.pgrst.object');
      return prefer.includes('return=representation') ? respond(route, single ? result[0] : result) : respond(route, null, 204);
    });
    await use(cloud);
  },
});
export { expect };
