import React, { createContext, useContext, useEffect, useState, useMemo, useCallback } from 'react';
import { Session, SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { showError, showSuccess } from '@/utils/toast';
import { Profile, CompanySubscription, SubscriptionOrder } from '@/types/supabase';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isPast, parseISO } from 'date-fns';

interface SupabaseContextType {
  supabase: SupabaseClient;
  session: Session | null;
  profile: Profile | null; // Actual logged-in user's profile
  effectiveProfile: Profile | null; // Profile currently being "viewed" (either own or another employee's)
  adminViewingCompanyId: string | null;
  setAdminViewingCompanyId: (id: string | null) => void;
  adminViewingEmployeeId: string | null;
  setAdminViewingEmployeeId: (id: string | null) => void;
  effectiveUserId: string | null;
  effectiveCompanyId: string | null;
  refreshProfile: () => Promise<void>;
  loading: boolean;
  companySubscription: CompanySubscription | null | undefined;
  isSubscriptionActive: boolean;
  subscriptionLoading: boolean;
  showSubscriptionExpiredModal: boolean;
  setShowSubscriptionExpiredModal: (show: boolean) => void;
  hasDismissedSubscriptionModal: boolean;
  setHasDismissedSubscriptionModal: (dismissed: boolean) => void;
  realtimeActiveUsersCount: number; // NEW: Realtime active users count
}

const SupabaseContext = createContext<SupabaseContextType | undefined>(undefined);

export const useSupabase = () => {
  const context = useContext(SupabaseContext);
  if (context === undefined) {
    throw new Error('useSupabase must be used within a SessionContextProvider');
  }
  return context;
};

export const SessionContextProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [viewedEmployeeProfile, setViewedEmployeeProfile] = useState<Profile | null>(null);
  const [adminViewingCompanyId, setAdminViewingCompanyId] = useState<string | null>(null);
  const [adminViewingEmployeeId, setAdminViewingEmployeeId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showSubscriptionExpiredModal, setShowSubscriptionExpiredModal] = useState(false);
  const [hasDismissedSubscriptionModal, setHasDismissedSubscriptionModal] = useState(false);
  const [realtimeActiveUsersCount, setRealtimeActiveUsersCount] = useState(0); // NEW state for active users
  const queryClient = useQueryClient();

  const fetchProfileById = useCallback(async (user_id: string): Promise<Profile | null> => {
    type ProfileQueryResult = Omit<Profile, 'company_details'> & {
      companies: Array<{ name: string }> | null;
    };

    const { data, error: profileError } = await supabase
      .from('profiles')
      .select('id, first_name, last_name, role, avatar_url, email, company_id, job_title, created_at, start_date, phone_number, annual_leave_days, remaining_leave_days, individual_weekly_hours_norm, companies(name)')
      .eq('id', user_id)
      .single();

    if (profileError) {
      console.error('SessionContextProvider: Error fetching user profile by ID:', profileError);
      showError('Nepavyko įkelti vartotojo profilio.');
      return null;
    } else if (data) {
      const profileDataRaw = data as ProfileQueryResult;
      return {
        id: profileDataRaw.id,
        first_name: profileDataRaw.first_name,
        last_name: profileDataRaw.last_name,
        role: profileDataRaw.role,
        avatar_url: profileDataRaw.avatar_url,
        email: profileDataRaw.email,
        company_id: profileDataRaw.company_id,
        job_title: profileDataRaw.job_title,
        created_at: profileDataRaw.created_at,
        start_date: profileDataRaw.start_date,
        phone_number: profileDataRaw.phone_number,
        annual_leave_days: profileDataRaw.annual_leave_days,
        remaining_leave_days: profileDataRaw.remaining_leave_days,
        individual_weekly_hours_norm: profileDataRaw.individual_weekly_hours_norm,
        company_details: profileDataRaw.companies && profileDataRaw.companies.length > 0
          ? profileDataRaw.companies[0]
          : null,
      };
    }
    return null;
  }, []);

  const fetchLoggedInUserProfile = useCallback(async (user_id: string) => {
    const userProfile = await fetchProfileById(user_id);
    setProfile(userProfile);
  }, [fetchProfileById]);

  useEffect(() => {
    if (profile?.role === 'admin' && adminViewingEmployeeId) {
      fetchProfileById(adminViewingEmployeeId).then(setViewedEmployeeProfile);
    } else {
      setViewedEmployeeProfile(null);
    }
  }, [adminViewingEmployeeId, profile, fetchProfileById]);

  const effectiveProfile = useMemo(() => {
    return viewedEmployeeProfile || profile;
  }, [viewedEmployeeProfile, profile]);

  const effectiveUserId = useMemo(() => {
    return effectiveProfile?.id || session?.user?.id || null;
  }, [effectiveProfile, session]);

  const effectiveCompanyId = useMemo(() => {
    if (profile?.role === 'admin') {
      if (adminViewingEmployeeId && viewedEmployeeProfile) {
        return viewedEmployeeProfile.company_id;
      }
      if (adminViewingCompanyId) {
        return adminViewingCompanyId;
      }
    }
    return profile?.company_id || null;
  }, [profile, adminViewingEmployeeId, adminViewingCompanyId, viewedEmployeeProfile]);

  // NEW: Effect to set app.admin_viewing_company_id in Supabase session context
  useEffect(() => {
    const setSupabaseSessionContext = async () => {
      if (profile?.role === 'admin' && adminViewingCompanyId) {
        console.log('Setting app.admin_viewing_company_id in Supabase session context:', adminViewingCompanyId);
        const { error } = await supabase.rpc('set_config', { key: 'app.admin_viewing_company_id', value: adminViewingCompanyId });
        if (error) {
          console.error('Error setting app.admin_viewing_company_id:', error);
        }
      } else {
        console.log('Clearing app.admin_viewing_company_id in Supabase session context.');
        const { error } = await supabase.rpc('set_config', { key: 'app.admin_viewing_company_id', value: null });
        if (error) {
          console.error('Error clearing app.admin_viewing_company_id:', error);
        }
      }
    };
    setSupabaseSessionContext();
  }, [profile?.role, adminViewingCompanyId, supabase]);


  const { data: companySubscription, isLoading: subscriptionLoading } = useQuery<CompanySubscription | null>({
    queryKey: ['companySubscription', effectiveCompanyId],
    queryFn: async () => {
      if (!effectiveCompanyId) return null;
      const { data, error } = await supabase
        .from('company_subscriptions')
        .select('*')
        .eq('company_id', effectiveCompanyId)
        .single();

      if (error && error.code !== 'PGRST116') {
        console.error('SessionContextProvider: Error fetching company subscription:', error);
        return null;
      }
      return data || null;
    },
    enabled: !!effectiveCompanyId,
  });

  const isSubscriptionActive = useMemo(() => {
    if (!companySubscription?.activated_until) {
      console.log('SessionContextProvider Debug: companySubscription is null or missing activated_until. isSubscriptionActive: false');
      return false;
    }
    const isActive = !isPast(parseISO(companySubscription.activated_until));
    console.log('SessionContextProvider Debug: companySubscription:', companySubscription);
    console.log('SessionContextProvider Debug: isSubscriptionActive (calculated):', isActive);
    return isActive;
  }, [companySubscription]);

  useEffect(() => {
    if (isSubscriptionActive) {
      setHasDismissedSubscriptionModal(false);
    }
  }, [isSubscriptionActive]);


  const refreshProfile = useCallback(async () => {
    if (session?.user) {
      await fetchLoggedInUserProfile(session.user.id);
    }
  }, [session, fetchLoggedInUserProfile]);

  useEffect(() => {
    const fetchSessionAndProfiles = async () => {
      setLoading(true);
      const { data: { session: initialSession }, error: sessionError } = await supabase.auth.getSession();

      if (sessionError) {
        console.error('SessionContextProvider: Error fetching initial session:', sessionError);
        showError(sessionError);
        setSession(null);
        setProfile(null);
        setViewedEmployeeProfile(null);
        setLoading(false);
        return;
      }

      setSession(initialSession);

      if (initialSession?.user) {
        await fetchLoggedInUserProfile(initialSession.user.id);
      } else {
        setProfile(null);
        setViewedEmployeeProfile(null);
        setAdminViewingCompanyId(null);
        setAdminViewingEmployeeId(null);
        setHasDismissedSubscriptionModal(false);
      }
      setLoading(false);
    };

    fetchSessionAndProfiles();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, currentSession) => {
      setSession(currentSession);
      if (currentSession?.user) {
        fetchLoggedInUserProfile(currentSession.user.id);
      } else {
        setProfile(null);
        setViewedEmployeeProfile(null);
        setAdminViewingCompanyId(null);
        setAdminViewingEmployeeId(null);
        setHasDismissedSubscriptionModal(false);
      }
    });

    return () => subscription.unsubscribe();
  }, [supabase, fetchLoggedInUserProfile]);

  // Realtime listener for new subscription orders
  useEffect(() => {
    if (!profile?.id || profile.role !== 'admin') { // Changed dependencies here
      console.log('Realtime: Not an admin or profile not loaded, skipping subscription to subscription_orders_channel.');
      return;
    }

    console.log('Realtime: Admin profile detected, attempting to subscribe to subscription_orders_channel.');

    const channel = supabase
      .channel('subscription_orders_channel')
      .on<SubscriptionOrder>(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'subscription_orders' },
        (payload) => {
          const newOrder = payload.new as SubscriptionOrder;
          console.log('Realtime: New subscription order received:', newOrder);
          showSuccess(`Naujas užsakymas gautas iš įmonės: ${newOrder.payer_company_name} (Planas: ${newOrder.plan_name}, Kiekis: ${newOrder.quantity_months} mėn.)`);
          queryClient.invalidateQueries({ queryKey: ['subscriptionOrders'] });
        }
      )
      .subscribe((status) => {
        console.log('Realtime: Channel subscription status:', status);
      });

    return () => {
      console.log('Realtime: Unsubscribing from subscription_orders_channel.');
      supabase.removeChannel(channel);
    };
  }, [profile?.id, profile?.role, supabase, queryClient]); // Changed dependencies here

  // NEW: Realtime Presence for Active Users
  useEffect(() => {
    const presenceChannel = supabase.channel('online_users', {
      config: {
        presence: {
          key: session?.user?.id, // Use user ID as presence key
        },
      },
    });

    presenceChannel
      .on('presence', { event: 'sync' }, () => {
        const newState = presenceChannel.presenceState();
        setRealtimeActiveUsersCount(Object.keys(newState).length);
      })
      .on('presence', { event: 'join' }, ({ newPresences }) => {
        setRealtimeActiveUsersCount(prev => prev + newPresences.length);
      })
      .on('presence', { event: 'leave' }, ({ leftPresences }) => {
        setRealtimeActiveUsersCount(prev => prev - leftPresences.length);
      });

    presenceChannel.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        if (session?.user) {
          await presenceChannel.track({ user_id: session.user.id, email: session.user.email });
        }
      }
    });

    // Cleanup function
    return () => {
      if (session?.user) {
        presenceChannel.untrack();
      }
      supabase.removeChannel(presenceChannel);
    };
  }, [session, supabase]); // Re-subscribe when session changes

  if (loading || subscriptionLoading) {
    return <div className="flex items-center justify-center min-h-screen">Kraunama...</div>;
  }

  return (
    <SupabaseContext.Provider value={{
      supabase,
      session,
      profile,
      effectiveProfile,
      adminViewingCompanyId,
      setAdminViewingCompanyId,
      adminViewingEmployeeId,
      setAdminViewingEmployeeId,
      effectiveUserId,
      effectiveCompanyId,
      refreshProfile,
      loading,
      companySubscription,
      isSubscriptionActive,
      subscriptionLoading,
      showSubscriptionExpiredModal,
      setShowSubscriptionExpiredModal,
      hasDismissedSubscriptionModal,
      setHasDismissedSubscriptionModal,
      realtimeActiveUsersCount, // NEW: Provide active users count
    }}>
      {children}
    </SupabaseContext.Provider>
  );
};