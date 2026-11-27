import { createClient } from '@supabase/supabase-js';

export const SUPABASE_URL = (process.env.REACT_APP_SUPABASE_URL || '').replace(/\/+$/, '');
const supabaseAnonKey = process.env.REACT_APP_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(SUPABASE_URL && supabaseAnonKey);

export const supabase = isSupabaseConfigured
    ? createClient(SUPABASE_URL, supabaseAnonKey)
    : null;

export function getSupabase() {
    if (!supabase) {
        throw new Error('Supabase n’est pas configuré. Renseignez REACT_APP_SUPABASE_URL et REACT_APP_SUPABASE_ANON_KEY.');
    }

    return supabase;
}
