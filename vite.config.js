import { defineConfig, loadEnv } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';
import { Readable } from 'node:stream';
import { createResumeDraftHandler } from './server/resume-draft.js';
import { isPublicSupabaseKey } from './src/lib/supabase-config.js';

export default defineConfig(({ mode }) => {
  const root = fileURLToPath(new URL('.', import.meta.url));
  const env = loadEnv(mode, root, ['GROQ_', 'UPSTASH_', 'VITE_SUPABASE_']);
  for (const name of ['VITE_SUPABASE_PUBLISHABLE_KEY', 'VITE_SUPABASE_ANON_KEY']) {
    if (env[name]?.trim() && !isPublicSupabaseKey(env[name])) {
      throw new Error(`${name} expects a Supabase publishable or legacy anon key.`);
    }
  }
  const handleDraft = createResumeDraftHandler({
    groqKey: env.GROQ_API_KEY,
    redisUrl: env.UPSTASH_REDIS_REST_URL,
    redisToken: env.UPSTASH_REDIS_REST_TOKEN,
    supabaseUrl: env.VITE_SUPABASE_URL,
    supabaseKey: env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() || env.VITE_SUPABASE_ANON_KEY?.trim(),
    local: true,
  });
  return {
  plugins: [tailwindcss(), {
    name: 'local-resume-draft-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url?.split('?')[0] !== '/api/resume-draft') return next();
        try {
          const request = new Request('http://localhost/api/resume-draft', {
            method: req.method,
            headers: req.headers,
            ...(req.method === 'POST' ? { body: Readable.toWeb(req), duplex: 'half' } : {}),
          });
          const response = await handleDraft(request);
          res.writeHead(response.status, Object.fromEntries(response.headers));
          res.end(await response.text());
        } catch {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end('{"error":"unavailable"}');
        }
      });
    },
  }],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  optimizeDeps: { include: ['docx', 'libphonenumber-js/min', '@supabase/supabase-js'] },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/@supabase/')) return 'supabase';
        },
      },
      onwarn(warning, warn) {
        // Client directives are inert in this browser-only Vite app.
        if (warning.code === 'MODULE_LEVEL_DIRECTIVE' && warning.message.includes('use client')) return;
        warn(warning);
      },
    },
  },
  };
});
