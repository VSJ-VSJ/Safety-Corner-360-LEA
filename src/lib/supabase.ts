import { createClient } from '@supabase/supabase-js';

let memoizedClient: any = null;

function maskKey(key: string | undefined): string {
  if (!key) return 'undefined/missing';
  if (key.length <= 10) return '*'.repeat(key.length);
  return `${key.substring(0, 5)}...${key.substring(key.length - 5)} (length: ${key.length})`;
}

function getSupabaseClient() {
  if (!memoizedClient) {
    // Detect environment type
    const isServer = typeof process !== 'undefined' && process.release?.name === 'node';
    
    // Resolve URL and Anon Key across client/server environments
    const SUPABASE_URL = 
      (typeof process !== 'undefined' && (process.env?.SUPABASE_URL || process.env?.VITE_SUPABASE_URL)) || 
      ((import.meta as any).env?.VITE_SUPABASE_URL) || 
      '';

    const SUPABASE_ANON_KEY = 
      (typeof process !== 'undefined' && (process.env?.SUPABASE_ANON_KEY || process.env?.VITE_SUPABASE_ANON_KEY)) || 
      ((import.meta as any).env?.VITE_SUPABASE_ANON_KEY) || 
      '';

    const loadSource = isServer ? 'Node.js process.env' : 'Vite import.meta.env';

    // Print the values loaded at runtime (with masked anon key)
    console.log(`\n======================================================`);
    console.log(`[SUPABASE INIT] Environment Check & Client Creation:`);
    console.log(` - Runtime Context: ${isServer ? 'Server-side (Node.js)' : 'Client-side (Browser)'}`);
    console.log(` - Load Source: ${loadSource}`);
    console.log(` - Supabase URL: "${SUPABASE_URL || 'MISSING'}"`);
    console.log(` - Anon Key: "${maskKey(SUPABASE_ANON_KEY)}"`);
    console.log(`======================================================\n`);

    // Fail with a clear error if environment variables are missing instead of using placeholders
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
      const missingVars: string[] = [];
      if (!SUPABASE_URL) missingVars.push(isServer ? 'SUPABASE_URL or VITE_SUPABASE_URL' : 'VITE_SUPABASE_URL');
      if (!SUPABASE_ANON_KEY) missingVars.push(isServer ? 'SUPABASE_ANON_KEY or VITE_SUPABASE_ANON_KEY' : 'VITE_SUPABASE_ANON_KEY');

      const errorMsg = `[SUPABASE FATAL CONFIG ERROR] Missing required environment variables: ${missingVars.join(', ')}.\n` +
        `Please configure them in your local environment or create a '.env' file in the root directory.\n` +
        `Current values retrieved from ${loadSource}:\n` +
        ` - URL: ${SUPABASE_URL || 'undefined/empty'}\n` +
        ` - Anon Key: ${SUPABASE_ANON_KEY ? 'present' : 'undefined/empty'}`;

      console.error(errorMsg);
      throw new Error(errorMsg);
    }

    memoizedClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
  return memoizedClient;
}

// Export a Proxy that intercepts access to any property, lazy-initializing the real client on demand
export const supabase = new Proxy({} as any, {
  get(target, prop, receiver) {
    const client = getSupabaseClient();
    const value = Reflect.get(client, prop, receiver);
    if (typeof value === 'function') {
      return value.bind(client);
    }
    return value;
  }
});

