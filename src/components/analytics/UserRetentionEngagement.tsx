import React, { useState, useMemo } from 'react';
import { useSupabase } from '@/components/SessionContextProvider';
import { useQuery } from '@tanstack/react-query';
import { UserLogin } from '@/types/supabase'; // Reusing UserLogin for retention calculation
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Loader2, Users, CalendarIcon } from 'lucide-react';
import { format, parseISO, startOfWeek, startOfMonth, eachWeekOfInterval, eachMonthOfInterval, subWeeks, subMonths, isSameWeek, isSameMonth } from 'date-fns';
import { lt } from 'date-fns/locale';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';

type DateRange = 'week' | 'month' | 'custom';

const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884d8', '#82ca9d']; // Defined COLORS

const UserRetentionEngagement: React.FC = () => {
  const { supabase, effectiveProfile } = useSupabase();
  const [dateRange, setDateRange] = useState<DateRange>('month');
  const [customStartDate, setCustomStartDate] = useState<Date | undefined>(subMonths(new Date(), 3));
  const [customEndDate, setCustomEndDate] = useState<Date | undefined>(new Date());

  const getDatesForRange = (range: DateRange) => {
    const now = new Date();
    let start: Date;
    let end: Date = now;

    switch (range) {
      case 'week':
        start = subWeeks(now, 4); // Last 4 weeks for weekly retention
        break;
      case 'month':
        start = subMonths(now, 6); // Last 6 months for monthly retention
        break;
      case 'custom':
        start = customStartDate || subMonths(now, 3);
        end = customEndDate || now;
        break;
      default:
        start = subMonths(now, 6);
    }
    return { start, end };
  };

  const { start: queryStartDate, end: queryEndDate } = useMemo(() => getDatesForRange(dateRange), [dateRange, customStartDate, customEndDate]);

  const { data: allLogins, isLoading, error } = useQuery<UserLogin[]>({
    queryKey: ['userLoginsForRetention', queryStartDate.toISOString(), queryEndDate.toISOString()],
    queryFn: async () => {
      if (effectiveProfile?.role !== 'admin') return [];
      const { data, error } = await supabase
        .from('user_logins')
        .select('*') // Select all fields to match UserLogin type
        .gte('login_at', queryStartDate.toISOString())
        .lte('login_at', queryEndDate.toISOString())
        .order('login_at', { ascending: true });

      if (error) throw error;
      return data || [];
    },
    enabled: effectiveProfile?.role === 'admin',
  });

  const retentionData = useMemo(() => {
    if (!allLogins) return []; // Ensure allLogins is not null/undefined

    const loginsByUser: { [userId: string]: Date[] } = {};
    (allLogins as UserLogin[]).forEach(login => { // Explicitly cast to UserLogin[]
      if (!loginsByUser[login.user_id]) {
        loginsByUser[login.user_id] = [];
      }
      loginsByUser[login.user_id].push(parseISO(login.login_at));
    });

    const cohorts: {
      [cohortDate: string]: {
        totalUsers: number;
        retainedUsers: { [period: string]: number };
      };
    } = {};

    const periods = dateRange === 'week'
      ? eachWeekOfInterval({ start: queryStartDate, end: queryEndDate }, { weekStartsOn: 1 })
      : eachMonthOfInterval({ start: queryStartDate, end: queryEndDate });

    periods.forEach(periodStart => {
      const cohortKey = dateRange === 'week' ? format(periodStart, 'yyyy-MM-dd') : format(periodStart, 'yyyy-MM');
      cohorts[cohortKey] = { totalUsers: 0, retainedUsers: {} };
    });

    Object.entries(loginsByUser).forEach(([_, loginDates]) => { // Changed userId to _
      const firstLogin = loginDates[0];
      const cohortKey = dateRange === 'week'
        ? format(startOfWeek(firstLogin, { weekStartsOn: 1 }), 'yyyy-MM-dd')
        : format(startOfMonth(firstLogin), 'yyyy-MM');

      if (cohorts[cohortKey]) {
        cohorts[cohortKey].totalUsers++;

        periods.forEach(periodStart => {
          const periodKey = dateRange === 'week' ? format(periodStart, 'yyyy-MM-dd') : format(periodStart, 'yyyy-MM');
          const isRetained = loginDates.some(loginDate =>
            dateRange === 'week'
              ? isSameWeek(loginDate, periodStart, { weekStartsOn: 1 })
              : isSameMonth(loginDate, periodStart)
          );
          if (isRetained) {
            cohorts[cohortKey].retainedUsers[periodKey] = (cohorts[cohortKey].retainedUsers[periodKey] || 0) + 1;
          }
        });
      }
    });

    const chartData: any[] = [];
    Object.entries(cohorts).sort(([a], [b]) => a.localeCompare(b)).forEach(([cohortKey, data]) => {
      const row: { [key: string]: string | number } = {
        name: dateRange === 'week' ? format(parseISO(cohortKey), 'MMM d', { locale: lt }) : format(parseISO(cohortKey + '-01'), 'MMM yyyy', { locale: lt }),
        'Visi vartotojai': data.totalUsers,
      };
      periods.forEach(periodStart => {
        const periodKey = dateRange === 'week' ? format(periodStart, 'yyyy-MM-dd') : format(periodStart, 'yyyy-MM');
        const retained = data.retainedUsers[periodKey] || 0;
        const retentionRate = data.totalUsers > 0 ? (retained / data.totalUsers) * 100 : 0;
        row[dateRange === 'week' ? format(periodStart, 'MMM d') : format(periodStart, 'MMM yyyy')] = retentionRate.toFixed(1);
      });
      chartData.push(row);
    });

    return chartData;
  }, [allLogins, queryStartDate, queryEndDate, dateRange]);

  if (effectiveProfile?.role !== 'admin') {
    return <p className="text-red-500">Jūs neturite pakankamai teisių peržiūrėti šią informaciją.</p>;
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[200px]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunami išlaikymo duomenys...</p>
      </div>
    );
  }

  if (error) {
    return <p className="text-red-500">Klaida įkeliant išlaikymo duomenis: {error.message}</p>;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center">
          <Users className="h-6 w-6 mr-2" /> Vartotojų išlaikymas ir įsitraukimas
        </CardTitle>
        <CardDescription>Stebėkite, kaip dažnai vartotojai grįžta ir kokie yra jų įsitraukimo lygiai.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <Button variant={dateRange === 'week' ? 'default' : 'outline'} onClick={() => setDateRange('week')}>Savaitinis</Button>
          <Button variant={dateRange === 'month' ? 'default' : 'outline'} onClick={() => setDateRange('month')}>Mėnesinis</Button>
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

        <h3 className="text-lg font-semibold">Išlaikymo rodikliai (%)</h3>
        {retentionData.length > 0 ? (
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={retentionData} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip />
                <Legend />
                {Object.keys(retentionData[0] || {}).filter(key => key !== 'name' && key !== 'Visi vartotojai').map((key, index) => (
                  <Line key={key} type="monotone" dataKey={key} stroke={COLORS[index % COLORS.length]} name={key} unit="%" />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-gray-600 text-center py-4">Nėra išlaikymo duomenų pasirinktam laikotarpiui.</p>
        )}
      </CardContent>
    </Card>
  );
};

export default UserRetentionEngagement;