import React, { useState, useMemo } from 'react';
import { useSupabase } from '@/components/SessionContextProvider';
import { useQuery } from '@tanstack/react-query';
import { UserActivity } from '@/types/supabase';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Loader2, Activity, CalendarIcon } from 'lucide-react';
import { format, startOfDay, endOfDay, subWeeks, subMonths } from 'date-fns';
import { lt } from 'date-fns/locale';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';

type DateRange = 'day' | 'week' | 'month' | 'custom';

const UserActivityAnalytics: React.FC = () => {
  const { supabase, effectiveProfile } = useSupabase();
  const [dateRange, setDateRange] = useState<DateRange>('week');
  const [customStartDate, setCustomStartDate] = useState<Date | undefined>(subWeeks(new Date(), 1));
  const [customEndDate, setCustomEndDate] = useState<Date | undefined>(new Date());

  const getDatesForRange = (range: DateRange) => {
    const now = new Date();
    let start: Date;
    let end: Date = endOfDay(now);

    switch (range) {
      case 'day':
        start = startOfDay(now);
        break;
      case 'week':
        start = startOfDay(subWeeks(now, 1));
        break;
      case 'month':
        start = startOfDay(subMonths(now, 1));
        break;
      case 'custom':
        start = customStartDate ? startOfDay(customStartDate) : startOfDay(subWeeks(now, 1));
        end = customEndDate ? endOfDay(customEndDate) : end;
        break;
      default:
        start = startOfDay(subWeeks(now, 1));
    }
    return { start, end };
  };

  const { start: queryStartDate, end: queryEndDate } = useMemo(() => getDatesForRange(dateRange), [dateRange, customStartDate, customEndDate]);

  const { data: activities, isLoading, error } = useQuery<UserActivity[]>({
    queryKey: ['userActivities', queryStartDate.toISOString(), queryEndDate.toISOString()],
    queryFn: async () => {
      if (effectiveProfile?.role !== 'admin') return [];
      const { data, error } = await supabase
        .from('user_activities')
        .select('*, profiles(first_name, last_name, email)')
        .gte('created_at', queryStartDate.toISOString())
        .lte('created_at', queryEndDate.toISOString())
        .order('created_at', { ascending: false });

      if (error) throw error;
      return data || [];
    },
    enabled: effectiveProfile?.role === 'admin',
  });

  const activitySummary = useMemo(() => {
    if (!activities) return {
      activeUsers: 0, inactiveUsers: 0, dormantUsers: 0,
      pageViews: {}, featureUsage: {}, sessionDurations: [], bounceRates: 0
    };

    const uniqueUsers = new Set(activities.map(a => a.user_id));
    const activeUsers = uniqueUsers.size; // Simplified: any activity means active
    const inactiveUsers = 0; // Requires comparison with total users, not just active ones
    const dormantUsers = 0; // Same as above

    const pageViews: { [key: string]: number } = {};
    const featureUsage: { [key: string]: number } = {};
    const sessionDurations: number[] = [];
    let totalSessions = 0;
    let bouncedSessions = 0;

    const sessions: { [key: string]: UserActivity[] } = {};
    activities.forEach(activity => {
      if (activity.session_id) {
        if (!sessions[activity.session_id]) {
          sessions[activity.session_id] = [];
        }
        sessions[activity.session_id].push(activity);
      }

      if (activity.activity_type === 'page_view' && activity.page_path) {
        pageViews[activity.page_path] = (pageViews[activity.page_path] || 0) + 1;
      }
      if (activity.activity_type === 'feature_use' && activity.feature_name) {
        featureUsage[activity.feature_name] = (featureUsage[activity.feature_name] || 0) + 1;
      }
      if (activity.activity_type === 'session_end' && activity.duration_seconds !== null) {
        sessionDurations.push(activity.duration_seconds);
      }
    });

    Object.values(sessions).forEach(sessionActivities => {
      totalSessions++;
      if (sessionActivities.length === 1) { // Assuming a bounce is a single activity session
        bouncedSessions++;
      }
    });

    const bounceRates = totalSessions > 0 ? (bouncedSessions / totalSessions) * 100 : 0;

    return {
      activeUsers, inactiveUsers, dormantUsers,
      pageViews, featureUsage, sessionDurations, bounceRates
    };
  }, [activities]);

  const avgSessionDuration = useMemo(() => {
    if (activitySummary.sessionDurations.length === 0) return 0;
    const totalDuration = activitySummary.sessionDurations.reduce((sum, dur) => sum + dur, 0);
    return totalDuration / activitySummary.sessionDurations.length;
  }, [activitySummary.sessionDurations]);

  const sortedPageViews = useMemo(() => {
    return Object.entries(activitySummary.pageViews).sort(([, a], [, b]) => b - a);
  }, [activitySummary.pageViews]);

  const sortedFeatureUsage = useMemo(() => {
    return Object.entries(activitySummary.featureUsage).sort(([, a], [, b]) => b - a);
  }, [activitySummary.featureUsage]);

  if (effectiveProfile?.role !== 'admin') {
    return <p className="text-red-500">Jūs neturite pakankamai teisių peržiūrėti šią informaciją.</p>;
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[200px]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunami veiklos duomenys...</p>
      </div>
    );
  }

  if (error) {
    return <p className="text-red-500">Klaida įkeliant veiklos duomenis: {error.message}</p>;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center">
          <Activity className="h-6 w-6 mr-2" /> Vartotojų veiklos analizė
        </CardTitle>
        <CardDescription>Stebėkite vartotojų aktyvumo lygius, peržiūrėtus puslapius ir funkcijas.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <Button variant={dateRange === 'day' ? 'default' : 'outline'} onClick={() => setDateRange('day')}>Šiandien</Button>
          <Button variant={dateRange === 'week' ? 'default' : 'outline'} onClick={() => setDateRange('week')}>Paskutinės 7 dienos</Button>
          <Button variant={dateRange === 'month' ? 'default' : 'outline'} onClick={() => setDateRange('month')}>Paskutinės 30 dienų</Button>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant={"outline"}
                className={cn(
                  "w-[280px] justify-start text-left font-normal",
                  !customStartDate && "text-muted-foreground"
                )}
                onClick={() => setDateRange('custom')}
              >
                <CalendarIcon className="mr-2 h-4 w-4" />
                {customStartDate ? (
                  customEndDate ? (
                    `${format(customStartDate, "LLL dd, y", { locale: lt })} - ${format(customEndDate, "LLL dd, y", { locale: lt })}`
                  ) : (
                    format(customStartDate, "LLL dd, y", { locale: lt })
                  )
                ) : (
                  <span>Pasirinkite datų diapazoną</span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0">
              <Calendar
                mode="range"
                selected={{ from: customStartDate, to: customEndDate }}
                onSelect={(range) => {
                  setCustomStartDate(range?.from);
                  setCustomEndDate(range?.to);
                }}
                numberOfMonths={2}
                locale={lt}
              />
            </PopoverContent>
          </Popover>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card className="p-4">
            <CardTitle className="text-md font-semibold">Aktyvūs vartotojai</CardTitle>
            <CardDescription className="text-3xl font-bold">{activitySummary.activeUsers}</CardDescription>
          </Card>
          <Card className="p-4">
            <CardTitle className="text-md font-semibold">Vid. sesijos trukmė</CardTitle>
            <CardDescription className="text-3xl font-bold">{avgSessionDuration.toFixed(1)} s</CardDescription>
          </Card>
          <Card className="p-4">
            <CardTitle className="text-md font-semibold">Atmetimo rodiklis</CardTitle>
            <CardDescription className="text-3xl font-bold">{activitySummary.bounceRates.toFixed(1)}%</CardDescription>
          </Card>
        </div>

        <h3 className="text-lg font-semibold">Dažniausiai peržiūrimi puslapiai</h3>
        {sortedPageViews.length > 0 ? (
          <div className="h-[200px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sortedPageViews.map(([name, value]) => ({ name, value }))} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip />
                <Legend />
                <Bar dataKey="value" fill="#8884d8" name="Peržiūros" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-gray-600 text-center py-4">Nėra puslapių peržiūros duomenų.</p>
        )}

        <h3 className="text-lg font-semibold">Dažniausiai naudojamos funkcijos</h3>
        {sortedFeatureUsage.length > 0 ? (
          <div className="h-[200px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sortedFeatureUsage.map(([name, value]) => ({ name, value }))} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip />
                <Legend />
                <Bar dataKey="value" fill="#82ca9d" name="Naudojimas" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-gray-600 text-center py-4">Nėra funkcijų naudojimo duomenų.</p>
        )}
      </CardContent>
    </Card>
  );
};

export default UserActivityAnalytics;