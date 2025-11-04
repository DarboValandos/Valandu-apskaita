import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://tqfnupzwldmofgtjnlqe.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRxZm51cHp3bGRtb2ZndGpubHFlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTg2OTM0NjUsImV4cCI6MjA3NDI2OTQ2NX0.hstMrZi7YCu3mBZuObkTX52vMQRp9Z0gh-WVeMzDqOI';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);