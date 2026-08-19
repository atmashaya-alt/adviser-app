import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || 'https://aebsqfrfqovyfztmdnkw.supabase.co') as string;
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_Tj0xe1TlfANh5r9BnRtJYw_LGGAdgTn') as string;

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
