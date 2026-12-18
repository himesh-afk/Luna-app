import { createClient } from '@supabase/supabase-js';

// Uses environment variables when set on Netlify/local, falling back to your public project credentials
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://qqirziprvojvdhqqdcpg.supabase.co';
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_MnZTHiPaUHFA5uZTqVbGUg_Ca5gxd3s';

export const STAFF_CONVERSATION_ID = '00000000-0000-4000-8000-00000000a001';
export const DEFAULT_ROOM_ID = '00000000-0000-4000-8000-000000000001';
export const STAFF_ROLES = ['owner', 'co_owner', 'admin', 'moderator'];

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
  }
});

export const isStaffRole = (role) => STAFF_ROLES.includes(role);
