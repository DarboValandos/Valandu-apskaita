import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Clock, Users, Settings, LogOut, User, UserCog, Briefcase, XCircle, CalendarCheck, ReceiptText, Loader2, TrendingUp, FileText, ShoppingCart, UserSquare, FolderKanban, BarChart2, LineChart, CalendarDays } from 'lucide-react';
import { cn, getRoleDisplayName } from '@/lib/utils';
import { useSupabase } from '@/components/SessionContextProvider';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Profile as SupabaseProfileType, MonthlyNorm, WorkEntry } from '@/types/supabase';
import { showError } from '@/utils/toast';
import { format, startOfMonth, endOfMonth, parseISO, differenceInDays, startOfDay, isWeekend, eachDayOfInterval } from 'date-fns';
import { lt } from 'date-fns/locale';
import { useQuery } from '@tanstack/react-query';

// Pagalbinė funkcija darbo dienoms skaičiuoti
const calculateWorkingDays = (date: Date) => {
  const days = eachDayOfInterval({
    start: startOfMonth(date),
    end: endOfMonth(date),
  });
  return days.filter(day => !isWeekend(day)).length;
};

interface NavItem {
  name: string;
  icon: React.ElementType;
  path: string;
  roles: string[];
  restricted: boolean;
  showBadge?: boolean;
}

interface SidebarProps {
  onLinkClick?: () => void; // Naujas props meniu uždarymui
}

const Sidebar: React.FC<SidebarProps> = ({ onLinkClick }) => {
  const {
    session,
    supabase,
    profile,
    effectiveProfile,
    adminViewingCompanyId,
    setAdminViewingCompanyId,
    adminViewingEmployeeId,
    setAdminViewingEmployeeId,
    effectiveUserId,
    effectiveCompanyId,
    subscriptionLoading,
    companySubscription,
    isSubscriptionActive,
    setShowSubscriptionExpiredModal,
  } = useSupabase();
  const navigate = useNavigate();
  const location = useLocation();
  const [activeCompanyName, setActiveCompanyName] = useState<string | null>(null);
  const [loadingActiveCompany, setLoadingActiveCompany] = useState(false);
  const [sidebarStats, setSidebarStats] = useState<{
    totalHoursWorked: number;
    overtime: number;
    leaveDays: number;
    absenceDays: number;
  } | null>(null);

  const currentMonth = new Date();
  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth() + 1;
  // Naudojame format(currentMonth, 'yyyy-MM') kaip raktų dalį
  const currentMonthFormatted = format(currentMonth, 'yyyy-MM');

  const contextualRole = useMemo(() => {
    let role = profile?.role || 'employee'; // Default to logged-in user's role
    if (profile?.role === 'admin') {
      if (adminViewingEmployeeId && effectiveProfile) {
        role = effectiveProfile.role; // Role of the viewed employee
      } else if (adminViewingCompanyId) {
        role = 'manager'; // Admin is viewing a company as a manager
      } else {
        role = 'admin'; // Admin is in default 'creator' mode
      }
    }
    return role;
  }, [profile, adminViewingEmployeeId, adminViewingCompanyId, effectiveProfile]);

  const displayProfile = effectiveProfile || profile;

  // Fetch monthly norms using react-query
  const { data: monthlyNorms = [], isLoading: isLoadingMonthlyNorms } = useQuery<MonthlyNorm[]>({
    queryKey: ['monthlyNormsSidebar', effectiveCompanyId, currentMonthFormatted],
    queryFn: async () => {
      if (!effectiveCompanyId) return [];
      const { data, error } = await supabase
        .from('monthly_norms')
        .select('*')
        .eq('company_id', effectiveCompanyId)
        .eq('year', year)
        .eq('month', month);

      if (error && error.code !== 'PGRST116') { // PGRST116 means "No rows found"
        console.error('Sidebar: Error fetching monthly norms:', error);
        showError('Nepavyko įkelti mėnesio normos šoninei juostai.');
        return [];
      }
      return data || [];
    },
    enabled: !!effectiveCompanyId && contextualRole === 'employee', // Only fetch if employee role and company ID
  });

  // Fetch work entries using react-query
  const { data: workEntries = [], isLoading: isLoadingWorkEntries } = useQuery<WorkEntry[]>({
    queryKey: ['workEntriesSidebar', effectiveUserId, currentMonthFormatted],
    queryFn: async (): Promise<WorkEntry[]> => {
      if (!effectiveUserId) return [];
      const { data, error } = await supabase
        .from('work_entries')
        .select('id, user_id, project_id, hours, date, entry_type, description, created_at, updated_at, created_by_user_id, approved, paid_leave, entry_mode_at_creation, start_time, end_time, break_time')
        .eq('user_id', effectiveUserId)
        .gte('date', format(startOfMonth(currentMonth), 'yyyy-MM-dd'))
        .lte('date', format(endOfMonth(currentMonth), 'yyyy-MM-dd'));

      if (error) {
        console.error('Sidebar: Error fetching work entries:', error);
        showError('Nepavyko įkelti darbo įrašų šoninei juostai.');
        return [];
      }
      return data || [];
    },
    enabled: !!effectiveUserId && contextualRole === 'employee', // Only fetch if employee role and user ID
  });

  // NEW: Fetch pending employee count for managers/admins
  const { data: pendingEmployeesCount = 0 } = useQuery<number>({
    queryKey: ['pendingEmployeesCount', effectiveCompanyId, profile?.role],
    queryFn: async () => {
      if (!profile || (profile.role !== 'admin' && profile.role !== 'manager')) return 0;

      let query = supabase
        .from('profiles')
        .select('id', { count: 'exact' })
        .eq('role', 'employee')
        .eq('manager_approval_status', 'pending');

      if (profile.role === 'manager' && effectiveCompanyId) {
        query = query.eq('company_id', effectiveCompanyId);
      } else if (profile.role === 'admin' && adminViewingCompanyId) {
        query = query.eq('company_id', adminViewingCompanyId);
      } else if (profile.role === 'admin' && !adminViewingCompanyId) {
        // Admin viewing all companies, no company_id filter needed
      } else {
        return 0;
      }

      const { count, error } = await query;
      if (error) {
        console.error('Sidebar: Error fetching pending employees count:', error);
        return 0;
      }
      return count || 0;
    },
    enabled: !!profile && (profile.role === 'admin' || profile.role === 'manager'),
  });


  const calculateEmployeeSummary = useCallback((
    employeeId: string,
    workEntriesData: WorkEntry[],
    monthlyNormsData: MonthlyNorm[],
    currentMonthDate: Date,
    employeeCompanyId: string | null
  ) => {
    const employeeWorkEntries = workEntriesData.filter((entry: WorkEntry) => entry.user_id === employeeId);
    const totalHoursWorked = employeeWorkEntries
      .filter((entry: WorkEntry) => entry.entry_type === 'hours')
      .reduce((sum: number, entry: WorkEntry) => sum + (entry.hours || 0), 0);

    const monthStart = startOfMonth(currentMonthDate);
    const monthEnd = endOfMonth(currentMonthDate);

    const leaveAbsenceEntries = employeeWorkEntries.filter(
      (entry: WorkEntry) =>
        (entry.entry_type === 'leave' || entry.entry_type === 'absence') &&
        parseISO(entry.date) >= monthStart &&
        parseISO(entry.date) <= monthEnd
    );

    const leaveDays = leaveAbsenceEntries.filter((entry: WorkEntry) => entry.entry_type === 'leave').length;
    const absenceDays = leaveAbsenceEntries.filter((entry: WorkEntry) => entry.entry_type === 'absence').length;

    const currentYear = currentMonthDate.getFullYear();
    const currentMonthNum = currentMonthDate.getMonth() + 1;
    const specificMonthlyNorm = monthlyNormsData.find(
      norm => norm.company_id === employeeCompanyId && norm.year === currentYear && norm.month === currentMonthNum
    );

    const baseNormHours = specificMonthlyNorm?.hours_norm || (calculateWorkingDays(currentMonthDate) * 8);
    
    let adjustedNorm = Math.max(0, baseNormHours - ((leaveDays + absenceDays) * 8));

    const overtime = Math.max(0, totalHoursWorked - adjustedNorm);
    return { totalHoursWorked, adjustedNorm, overtime, leaveDays, absenceDays };
  }, []);

  useEffect(() => {
    // Only calculate stats if the contextual role is 'employee' and data is loaded
    if (contextualRole === 'employee' && !isLoadingWorkEntries && !isLoadingMonthlyNorms && effectiveUserId && effectiveCompanyId) {
      const summary = calculateEmployeeSummary(
        effectiveUserId,
        workEntries,
        monthlyNorms,
        currentMonth,
        effectiveCompanyId
      );
      setSidebarStats(summary);
    } else {
      setSidebarStats(null);
    }
  }, [effectiveUserId, effectiveCompanyId, workEntries, monthlyNorms, calculateEmployeeSummary, contextualRole, isLoadingWorkEntries, isLoadingMonthlyNorms]);

  useEffect(() => {
    const fetchActiveCompanyName = async () => {
      if (profile?.role === 'admin' && adminViewingCompanyId) {
        setLoadingActiveCompany(true);
        const { data, error } = await supabase
          .from('companies')
          .select('name')
          .eq('id', adminViewingCompanyId)
          .single();

        if (error) {
          console.error('Sidebar: Error fetching active company name:', error);
          setActiveCompanyName(null);
        } else if (data) {
          setActiveCompanyName(data.name);
        }
        setLoadingActiveCompany(false);
      } else {
        setActiveCompanyName(null);
      }
    };

    fetchActiveCompanyName();
  }, [profile, adminViewingCompanyId, supabase]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate('/login');
    onLinkClick?.(); // Uždaryti meniu po atsijungimo
  };

  const handleClearCompanySelection = () => {
    setAdminViewingCompanyId(null);
    navigate('/company-management');
    onLinkClick?.(); // Uždaryti meniu po pasirinkimo išvalymo
  };

  const handleClearEmployeeSelection = () => {
    setAdminViewingEmployeeId(null);
    if (profile?.role === 'admin') {
      setAdminViewingCompanyId(null);
    }
    navigate('/employees');
    onLinkClick?.(); // Uždaryti meniu po pasirinkimo išvalymo
  };

  const getDisplayName = (profileToDisplay: SupabaseProfileType | null) => {
    if (profileToDisplay) {
      const firstName = profileToDisplay.first_name?.trim();
      const lastName = profileToDisplay.last_name?.trim();

      if (firstName && lastName) {
        return `${firstName} ${lastName}`;
      }
      if (firstName) {
        return firstName;
      }
    }
    return profileToDisplay?.email || session?.user?.email || 'Vartotojas';
  };

  const navItems: NavItem[] = [
    { name: 'Statistika', icon: LayoutDashboard, path: '/statistics', roles: ['manager', 'employee'], restricted: true },
    { name: 'Metų apžvalga', icon: CalendarDays, path: '/yearly-overview', roles: ['admin', 'manager'], restricted: true },
    { name: 'Darbo Valandos', icon: Clock, path: '/work-hours', roles: ['admin', 'manager', 'employee'], restricted: true },
    { name: 'Darbuotojai', icon: Users, path: '/employees', roles: ['admin', 'manager'], restricted: true }, // Removed showBadge: true
    { name: 'Vadovai', icon: UserSquare, path: '/managers', roles: ['admin'], restricted: false },
    { name: 'Objektų Valdymas', icon: FolderKanban, path: '/project-management', roles: ['admin', 'manager'], restricted: true },
    { name: 'Darbuotojų Analizė', icon: LineChart, path: '/employee-analytics', roles: ['admin', 'manager'], restricted: true },
    { name: 'Sąskaitos/Apmokėjimai', icon: ReceiptText, path: '/invoices-payments', roles: ['manager'], restricted: false },
    { name: 'Įmonių Valdymas', icon: Briefcase, path: '/company-management', roles: ['admin'], restricted: false },
    { name: 'Nustatymai', icon: Settings, path: '/settings', roles: ['manager'], restricted: true },
    { name: 'Įmonių Prenumeratos', icon: CalendarCheck, path: '/admin-subscriptions', roles: ['admin'], restricted: false },
    { name: 'Užsakymai', icon: ShoppingCart, path: '/orders', roles: ['admin'], restricted: false },
    { name: 'Analitika', icon: BarChart2, path: '/analytics', roles: ['admin'], restricted: false },
    { name: 'Mano Profilis', icon: UserCog, path: '/profile', roles: ['admin', 'manager', 'employee'], restricted: false },
  ];

  const filteredNavItems = useMemo(() => {
    return navItems.filter(item => {
      if (profile?.role === 'admin') {
        if (item.path === '/employee-analytics' || item.path === '/managers' || item.path === '/company-management' || item.path === '/admin-subscriptions' || item.path === '/orders' || item.path === '/analytics' || item.path === '/yearly-overview') {
          return true;
        }
        return item.roles.includes(contextualRole);
      }
      return item.roles.includes(contextualRole);
    });
  }, [navItems, profile?.role, contextualRole]);


  const subscriptionEndDate = companySubscription?.activated_until ? parseISO(companySubscription.activated_until) : null;
  const daysRemaining = subscriptionEndDate ? differenceInDays(subscriptionEndDate, startOfDay(new Date())) : null;

  const sidebarLoadingStats = isLoadingWorkEntries || isLoadingMonthlyNorms;

  return (
    <div className="flex flex-col h-full bg-sidebar text-sidebar-foreground border-r border-sidebar-border">
      <div className="flex items-center justify-center h-16 border-b border-sidebar-border mb-6">
        <h1 className="text-2xl font-bold text-sidebar-primary">Valandų Apskaita</h1>
      </div>

      {displayProfile ? (
        <div className="flex items-center space-x-3 mb-6 px-4">
          <Avatar className="h-10 w-10">
            <AvatarImage src={displayProfile.avatar_url || undefined} alt={getDisplayName(displayProfile)} />
            <AvatarFallback>
              <User className="h-5 w-5" />
            </AvatarFallback>
          </Avatar>
          <div>
            <p className="font-semibold text-sidebar-foreground">{getDisplayName(displayProfile)}</p>
            <p className="text-sm text-muted-foreground capitalize">{getRoleDisplayName(contextualRole)}</p>

            {profile?.role === 'admin' && adminViewingEmployeeId && displayProfile.id !== profile.id ? (
              <div className="flex items-center text-xs text-blue-500">
                <span>Peržiūrima kaip darbuotojas</span>
                <Button variant="ghost" size="icon" className="h-4 w-4 ml-1" onClick={handleClearEmployeeSelection}>
                  <XCircle className="h-3 w-3" />
                </Button>
              </div>
            ) : profile?.role === 'admin' && adminViewingCompanyId ? (
              <div className="flex items-center text-xs text-blue-500">
                {loadingActiveCompany ? (
                  <span>Kraunama...</span>
                ) : (
                  <>
                    <span>Peržiūrima įmonė: {activeCompanyName || 'Nenurodyta'}</span>
                    <Button variant="ghost" size="icon" className="h-4 w-4 ml-1" onClick={handleClearCompanySelection}>
                      <XCircle className="h-3 w-3" />
                    </Button>
                  </>
                )}
              </div>
            ) : (
              displayProfile.company_details?.name ? (
                <p className="text-xs text-muted-foreground">
                  Įmonė: {displayProfile.company_details.name}
                </p>
              ) : (
                null
              )
            )}
          </div>
        </div>
      ) : (
        <div className="flex items-center space-x-3 mb-6 px-4 animate-pulse">
          <div className="w-10 h-10 rounded-full bg-gray-300"></div>
          <div>
            <div className="h-4 bg-gray-300 rounded w-24 mb-1"></div>
            <div className="h-3 bg-gray-300 rounded w-16"></div>
          </div>
        </div>
      )}

      {/* Sidebar Stats for Employee role */}
      {sidebarLoadingStats ? (
        <div className="flex items-center justify-center py-4">
          <Loader2 className="h-5 w-5 animate-spin text-sidebar-foreground mr-2" />
          <span className="text-sm text-muted-foreground">Kraunama statistika...</span>
        </div>
      ) : sidebarStats && contextualRole === 'employee' ? (
        <div className="mb-6 p-3 mx-4 bg-sidebar-accent rounded-md border border-sidebar-border space-y-2">
          <h3 className="text-sm font-semibold text-sidebar-accent-foreground">
            {format(new Date(), 'yyyy LLLL', { locale: lt })} statistika:
          </h3>
          <div className="flex items-center justify-between text-sm">
            <span className="flex items-center text-sidebar-accent-foreground"><Clock className="h-4 w-4 mr-1" /> Valandos:</span>
            <span className="font-medium">{sidebarStats.totalHoursWorked.toFixed(1)}</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="flex items-center text-sidebar-accent-foreground"><TrendingUp className="h-4 w-4 mr-1" /> Viršvalandžiai:</span>
            <span className={cn("font-medium", sidebarStats.overtime >= 0 ? 'text-green-600' : 'text-red-600')}>
              {sidebarStats.overtime.toFixed(1)}
            </span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="flex items-center text-sidebar-accent-foreground"><FileText className="h-4 w-4 mr-1" /> Atostogos:</span>
            <span className="font-medium">{sidebarStats.leaveDays} d.</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="flex items-center text-sidebar-accent-foreground"><FileText className="h-4 w-4 mr-1" /> Liga:</span>
            <span className="font-medium">{sidebarStats.absenceDays} d.</span>
          </div>
        </div>
      ) : null}

      {/* Subscription Status for Managers */}
      {contextualRole === 'manager' && !subscriptionLoading && (
        <div className={cn(
          "mb-6 p-3 mx-4 rounded-md border space-y-2",
          !isSubscriptionActive || daysRemaining === 0 ? 'bg-red-500/10 text-red-800 border-red-600' : // Expired or ends today
          (daysRemaining !== null && daysRemaining <= 5 && daysRemaining > 0) ? 'bg-yellow-500/10 text-yellow-800 border-yellow-600' : // Warning
          'bg-green-500/10 text-green-800 border-green-600' // Active
        )}>
          <h3 className="text-sm font-semibold flex items-center">
            <CalendarCheck className={cn("h-4 w-4 mr-2",
              !isSubscriptionActive || daysRemaining === 0 ? 'text-red-600' :
              (daysRemaining !== null && daysRemaining <= 5 && daysRemaining > 0) ? 'text-yellow-600' :
              'text-green-600'
            )} /> Prenumeratos būsena:
          </h3>
          {subscriptionEndDate ? (
            <>
              <p className="text-sm">
                Galioja iki: {format(subscriptionEndDate, 'yyyy-MM-dd', { locale: lt })}
              </p>
              <p className="text-sm font-medium">
                {!isSubscriptionActive ? 'Prenumerata pasibaigusi!' :
                 daysRemaining === 0 ? 'Prenumerata baigiasi Rytoj!' :
                 (daysRemaining !== null && daysRemaining <= 5 && daysRemaining > 0) ? `Liko ${daysRemaining} dienos(-ų) (baigiasi greitai!)` :
                 `Liko ${daysRemaining} dienos(-ų)`
                }
              </p>
            </>
          ) : (
            <p className="text-sm font-medium">Nėra aktyvios prenumeratos.</p>
          )}
        </div>
      )}
      {contextualRole === 'manager' && subscriptionLoading && (
        <div className="flex items-center justify-center py-4">
          <Loader2 className="h-5 w-5 animate-spin text-sidebar-foreground mr-2" />
          <span className="text-sm text-muted-foreground">Kraunama prenumerata...</span>
        </div>
      )}

      <nav className="flex-1 space-y-2 px-4">
        {filteredNavItems.map((item: NavItem) => {
          const isDisabled = (profile?.role !== 'admin') && item.restricted && contextualRole === 'manager' && !isSubscriptionActive;

          return (
            <Link
              key={item.path}
              to={isDisabled ? '#' : item.path}
              className={cn(
                "flex items-center space-x-3 p-3 rounded-md text-sidebar-foreground transition-colors relative", // Added relative for badge positioning
                location.pathname === item.path && "bg-dyad-purple text-dyad-purple-foreground",
                !isDisabled && "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                isDisabled && "opacity-50 cursor-not-allowed"
              )}
              onClick={(e) => {
                if (isDisabled) {
                  e.preventDefault();
                  setShowSubscriptionExpiredModal(true);
                } else {
                  onLinkClick?.(); // Iškviesti meniu uždarymo funkciją
                }
              }}
            >
              <item.icon className="h-5 w-5" />
              <span>{item.name}</span>
              {item.showBadge && pendingEmployeesCount > 0 && (
                <span className="absolute top-2 right-2 inline-flex items-center justify-center px-2 py-1 text-xs font-bold leading-none text-red-100 bg-red-600 rounded-full">
                  {pendingEmployeesCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto pt-4 border-t border-sidebar-border px-4">
        <Button
          onClick={handleLogout}
          variant="ghost"
          className="w-full justify-start text-red-500 hover:bg-red-100 hover:text-red-600"
        >
          <LogOut className="h-5 w-5 mr-3" />
          Atsijungti
        </Button>
      </div>
    </div>
  );
};

export default Sidebar;