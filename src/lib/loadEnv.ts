import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

console.log('[ENV LOAD] Initializing server-side environment variables...');

const envPath = path.resolve(process.cwd(), '.env');
const envExists = fs.existsSync(envPath);

dotenv.config();

const isEnvLoaded = envExists ? 'YES' : 'NO';
const cwd = process.cwd();
const hasUrl = process.env.SUPABASE_URL ? 'Loaded' : 'Missing';
const hasAnon = process.env.SUPABASE_ANON_KEY ? 'Loaded' : 'Missing';
const hasViteUrl = process.env.VITE_SUPABASE_URL ? 'Loaded' : 'Missing';
const hasViteAnon = process.env.VITE_SUPABASE_ANON_KEY ? 'Loaded' : 'Missing';
const hasGemini = process.env.GEMINI_API_KEY ? 'Loaded' : 'Missing';

console.log(`\n======================================================`);
console.log(`[ENV CHECK]
.env Loaded: ${isEnvLoaded}
Working Directory: ${cwd}
SUPABASE_URL: ${hasUrl}
SUPABASE_ANON_KEY: ${hasAnon}
VITE_SUPABASE_URL: ${hasViteUrl}
VITE_SUPABASE_ANON_KEY: ${hasViteAnon}
GEMINI_API_KEY: ${hasGemini}`);
console.log(`======================================================\n`);


