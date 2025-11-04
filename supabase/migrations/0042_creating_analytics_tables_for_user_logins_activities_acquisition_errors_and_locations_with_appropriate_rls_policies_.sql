-- Create user_logins table
CREATE TABLE public.user_logins (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  login_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.user_logins ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view all user logins" ON public.user_logins
FOR SELECT TO authenticated USING (get_my_role() = 'admin');

CREATE POLICY "Admins can insert user logins" ON public.user_logins
FOR INSERT TO authenticated WITH CHECK (get_my_role() = 'admin');

CREATE POLICY "Admins can update user logins" ON public.user_logins
FOR UPDATE TO authenticated USING (get_my_role() = 'admin');

CREATE POLICY "Admins can delete user logins" ON public.user_logins
FOR DELETE TO authenticated USING (get_my_role() = 'admin');

-- Create user_activities table
CREATE TABLE public.user_activities (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  activity_type TEXT NOT NULL, -- e.g., 'page_view', 'feature_use', 'session_start', 'session_end'
  page_path TEXT,
  feature_name TEXT,
  session_id UUID, -- To group activities into sessions
  duration_seconds INTEGER,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.user_activities ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view all user activities" ON public.user_activities
FOR SELECT TO authenticated USING (get_my_role() = 'admin');

CREATE POLICY "Admins can insert user activities" ON public.user_activities
FOR INSERT TO authenticated WITH CHECK (get_my_role() = 'admin');

CREATE POLICY "Admins can update user activities" ON public.user_activities
FOR UPDATE TO authenticated USING (get_my_role() = 'admin');

CREATE POLICY "Admins can delete user activities" ON public.user_activities
FOR DELETE TO authenticated USING (get_my_role() = 'admin');

-- Create user_acquisition table
CREATE TABLE public.user_acquisition (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  source TEXT NOT NULL, -- e.g., 'social_media', 'search_engine', 'referral', 'direct'
  medium TEXT, -- e.g., 'facebook', 'google', 'email'
  campaign TEXT,
  term TEXT,
  content TEXT,
  referrer_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.user_acquisition ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view all user acquisition data" ON public.user_acquisition
FOR SELECT TO authenticated USING (get_my_role() = 'admin');

CREATE POLICY "Admins can insert user acquisition data" ON public.user_acquisition
FOR INSERT TO authenticated WITH CHECK (get_my_role() = 'admin');

CREATE POLICY "Admins can update user acquisition data" ON public.user_acquisition
FOR UPDATE TO authenticated USING (get_my_role() = 'admin');

CREATE POLICY "Admins can delete user acquisition data" ON public.user_acquisition
FOR DELETE TO authenticated USING (get_my_role() = 'admin');

-- Create app_errors table
CREATE TABLE public.app_errors (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  error_message TEXT NOT NULL,
  error_stack TEXT,
  severity TEXT, -- e.g., 'critical', 'high', 'medium', 'low'
  page_path TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.app_errors ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view all app errors" ON public.app_errors
FOR SELECT TO authenticated USING (get_my_role() = 'admin');

CREATE POLICY "Admins can insert app errors" ON public.app_errors
FOR INSERT TO authenticated WITH CHECK (get_my_role() = 'admin');

CREATE POLICY "Admins can update app errors" ON public.app_errors
FOR UPDATE TO authenticated USING (get_my_role() = 'admin');

CREATE POLICY "Admins can delete app errors" ON public.app_errors
FOR DELETE TO authenticated USING (get_my_role() = 'admin');

-- Create user_locations table
CREATE TABLE public.user_locations (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  country TEXT NOT NULL,
  city TEXT,
  region TEXT,
  language TEXT,
  recorded_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.user_locations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view all user locations" ON public.user_locations
FOR SELECT TO authenticated USING (get_my_role() = 'admin');

CREATE POLICY "Admins can insert user locations" ON public.user_locations
FOR INSERT TO authenticated WITH CHECK (get_my_role() = 'admin');

CREATE POLICY "Admins can update user locations" ON public.user_locations
FOR UPDATE TO authenticated USING (get_my_role() = 'admin');

CREATE POLICY "Admins can delete user locations" ON public.user_locations
FOR DELETE TO authenticated USING (get_my_role() = 'admin');