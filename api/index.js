// Vercel serverless entry: every /api/* request is rewritten here (see vercel.json).
// On Vercel, set DATABASE_URL (Neon/Supabase/Vercel Postgres); without it, data lives in /tmp and is lost.
import app from '../server/src/app.js';

export default app;
