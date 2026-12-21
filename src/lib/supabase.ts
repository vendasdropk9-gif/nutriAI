import { createClient } from '@supabase/supabase-js';

// Safe environment variable getter to support both Vite client-side (import.meta.env)
// and Node server-side (process.env)
const getEnvVar = (name: string): string => {
  let val = '';
  try {
    if (name === 'SUPABASE_URL') {
      val = import.meta.env.VITE_SUPABASE_URL || (import.meta.env as any).SUPABASE_URL || '';
    } else if (name === 'SUPABASE_ANON_KEY') {
      val = import.meta.env.VITE_SUPABASE_ANON_KEY || (import.meta.env as any).SUPABASE_ANON_KEY || '';
    }
  } catch (e) {}

  if (!val && typeof process !== 'undefined' && process.env) {
    val = (process.env[`VITE_${name}`] || process.env[name] || '') as string;
  }
  return (val || '').trim().replace(/^["']|["']$/g, '');
};

const PLACEHOLDER_SUPABASE_URL = 'https://placeholder-project.supabase.co';

const isValidHttpUrl = (value: string): boolean => {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const rawSupabaseUrl = getEnvVar('SUPABASE_URL');
const supabaseUrl = isValidHttpUrl(rawSupabaseUrl) ? rawSupabaseUrl : '';
const supabaseAnonKey = getEnvVar('SUPABASE_ANON_KEY');

// A valid Supabase anon key must be present, must NOT equal the URL, and must start with "eyJ" (classic JWT) or "sb_" (new publishable key format)
export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
  !supabaseUrl.includes('your-supabase-project') &&
  !supabaseUrl.includes('placeholder-project') &&
  supabaseAnonKey &&
  !supabaseAnonKey.startsWith('http') &&
  (supabaseAnonKey.startsWith('eyJ') || supabaseAnonKey.startsWith('sb_'))
);

if (!isSupabaseConfigured && typeof console.debug === 'function') {
  if (
    supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('your-supabase-project') &&
    (supabaseAnonKey.startsWith('http') || (!supabaseAnonKey.startsWith('eyJ') && !supabaseAnonKey.startsWith('sb_')))
  ) {
    console.warn(
      'Supabase API key (SUPABASE_ANON_KEY) format check failed; falling back to Firestore/local storage.'
    );
  }
}

export const supabase = createClient(
  isValidHttpUrl(supabaseUrl) ? supabaseUrl : PLACEHOLDER_SUPABASE_URL,
  supabaseAnonKey || 'placeholder-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  }
);

export async function testSupabaseConnection(): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  try {
    const { data, error } = await supabase.from('profiles').select('id').limit(1);
    if (error) {
      console.error('Supabase connection error:', error.message);
      return false;
    }
    console.log('Supabase successfully connected!');
    return true;
  } catch (err) {
    console.error('Failed to connect to Supabase:', err);
    return false;
  }
}
