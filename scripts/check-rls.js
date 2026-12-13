import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { isPublicSupabaseKey } from '../src/lib/supabase-config.js';

const names = ['RLS_SUPABASE_URL', 'RLS_SUPABASE_PUBLIC_KEY',
  'RLS_TEST_A_EMAIL', 'RLS_TEST_A_PASSWORD', 'RLS_TEST_B_EMAIL', 'RLS_TEST_B_PASSWORD'];
const pending = [];
const runId = randomUUID();
const marker = `PC RLS ${runId}`;
const changed = `${marker} changed`;

class CheckFailure extends Error {}

function requireCheck(ok, message) {
  if (!ok) throw new CheckFailure(message);
}

function checkResult(result, message) {
  requireCheck(!result.error, message);
  return result.data;
}

function requireDenied(result, message) {
  // PostgREST may hide a row through RLS or explicitly deny the operation.
  requireCheck(result.error ? result.status === 403 && result.error.code === '42501'
    : Array.isArray(result.data) && result.data.length === 0, message);
}

async function signIn(url, key, label) {
  const client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetch(input, {
      ...init, redirect: 'error',
      signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(12_000)]) : AbortSignal.timeout(12_000),
    }) },
  });
  const { user } = checkResult(await client.auth.signInWithPassword({
    email: process.env[`RLS_TEST_${label}_EMAIL`],
    password: process.env[`RLS_TEST_${label}_PASSWORD`],
  }), `Sign-in failed for test account ${label}.`);
  requireCheck(user?.id, `Missing user for test account ${label}.`);
  return { client, id: user.id };
}

async function verify(owner, other, { table, column, values }) {
  const filters = query => {
    const owned = query.eq('owner_id', owner.id);
    return table === 'profiles' ? owned : owned.eq('id', runId);
  };
  const own = owner.client.from(table);
  const foreign = other.client.from(table);
  const entry = { own, filters, table, column };
  // Register before the write so cleanup can handle an ambiguous network failure.
  pending.push(entry);
  checkResult(await own.insert({ owner_id: owner.id, [column]: marker, ...values }), `${table}: test insert failed.`);
  const readOwn = async () => checkResult(await filters(own.select(column)).single(), `${table}: owner read failed.`);
  requireCheck((await readOwn())[column] === marker, `${table}: owner fixture did not round-trip.`);

  requireDenied(await filters(foreign.select(column)), `${table}: cross-account SELECT was not denied.`);
  requireDenied(await filters(foreign.update({ [column]: changed })).eq(column, marker).select(column),
    `${table}: cross-account UPDATE was not denied.`);
  requireCheck((await readOwn())[column] === marker, `${table}: foreign UPDATE modified the fixture.`);
  requireDenied(await filters(foreign.delete()).eq(column, marker).select(column),
    `${table}: cross-account DELETE was not denied.`);
  requireCheck((await readOwn())[column] === marker, `${table}: fixture changed after foreign DELETE.`);
  entry.mustExist = true;
}

async function run() {
  requireCheck(names.every(name => process.env[name]?.trim()), `Set ${names.join(', ')} in the local acceptance file.`);
  const url = URL.parse(process.env.RLS_SUPABASE_URL);
  const key = process.env.RLS_SUPABASE_PUBLIC_KEY;
  requireCheck(url?.protocol === 'https:' && url.hostname.endsWith('.supabase.co') && url.href === url.origin + '/'
    && isPublicSupabaseKey(key), 'Expected a hosted Supabase HTTPS origin and a publishable or legacy anon key.');
  const a = await signIn(url.origin, key, 'A');
  const b = await signIn(url.origin, key, 'B');
  requireCheck(a.id !== b.id, 'Use two distinct dedicated test accounts.');

  for (const spec of [
    { table: 'profiles', column: 'first_name', values: { last_name: 'Тестовый' } },
    { table: 'cases', column: 'title', values: { id: runId, role: 'Разработчик' } },
    { table: 'resumes', column: 'vacancy_text', values: {
      id: runId, generated_text: { version: 1, name: 'Тестовый соискатель', contacts: [],
        work: [], education: [], projects: [], skills: '' }, docx_name: 'pc-rls.docx',
    } },
  ]) {
    await verify(a, b, spec);
    await verify(b, a, spec);
    console.log(`${spec.table}: cross-account SELECT, UPDATE and DELETE denied in both directions.`);
  }
}

try {
  await run();
} catch (error) {
  // SDK/network error details can contain request context. Print only our own assertions.
  console.error(error instanceof CheckFailure
    ? error.message : 'RLS run failed. Check connectivity and test project configuration.');
  process.exitCode = 1;
} finally {
  for (const { own, filters, table, column, mustExist } of pending.reverse()) {
    try {
      const { error, data } = await filters(own.delete()).in(column, [marker, changed]).select('owner_id');
      if (error || (mustExist && data?.length !== 1)) throw new Error();
    } catch {
      console.error(`${table}: cleanup failed. Check the dedicated test accounts for PC RLS fixtures.`);
      process.exitCode = 1;
    }
  }
  if (!process.exitCode) console.log('RLS checks and fixture cleanup passed.');
}
