import { createResumeDraftHandler } from '../server/resume-draft.js';

export const config = { runtime: 'edge' };

export default createResumeDraftHandler({
  groqKey: process.env.GROQ_API_KEY,
  redisUrl: process.env.UPSTASH_REDIS_REST_URL,
  redisToken: process.env.UPSTASH_REDIS_REST_TOKEN,
  supabaseUrl: process.env.VITE_SUPABASE_URL,
  supabaseKey: process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() || process.env.VITE_SUPABASE_ANON_KEY?.trim(),
  reportFailure: details => console.warn('resume_draft_failure', JSON.stringify(details)),
});
