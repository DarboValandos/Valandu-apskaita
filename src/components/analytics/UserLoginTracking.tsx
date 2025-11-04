import React, { useState, useMemo } from 'react';
import { useSupabase } from '@/components/SessionContextProvider';
import { useQuery } from '@tanstack/react-query';
import { UserLogin } from '@/types/supabase';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Loader2, CalendarIcon, BarChart2 } from 'lucide-react';
import { format, parseISO, startOfDay, endOfDay, subWeeks, subMonths } from 'date-fns';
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

type DateRange = 'day' | 'week' | 'month' | 'custom';

const UserLoginTracking: React.FC = () => {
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

  const { data: logins, isLoading, error } = useQuery<UserLogin[]>({
    queryKey: ['userLogins', queryStartDate.toISOString(), queryEndDate.toISOString()],
    queryFn: async () => {
      if (effectiveProfile?.role !== 'admin') return [];
      const { data, error } = await supabase
        .from('user_logins')
        .select('*, profiles(first_name, last_name, email)')
        .gte('login_at', queryStartDate.toISOString())
        .lte('login_at', queryEndDate.toISOString())
        .order('login_at', { ascending: false });

      if (error) throw error;
      return data || [];
    },
    enabled: effectiveProfile?.role === 'admin',
  });

  const chartData = useMemo(() => {
    if (!logins) return [];
    const dailyCounts: { [key: string]: number } = {};
    logins.forEach(login => {
      const dateKey = format(parseISO(login.login_at), 'yyyy-MM-dd');
      dailyCounts[dateKey] = (dailyCounts[dateKey] || 0) + 1;
    });

    const data = Object.keys(dailyCounts).sort().map(dateKey => ({
      date: format(parseISO(dateKey), 'MMM d', { locale: lt }),
      logins: dailyCounts[dateKey],
    }));
    return data;
  }, [logins]);

  if (effectiveProfile?.role !== 'admin') {
    return <p className="text-red-500">Jūs neturite pakankamai teisių peržiūrėti šią informaciją.</p>;
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[200px]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunami prisijungimo duomenys...</p>
      </div>
    );
  }

  if (error) {
    return <p className="text-red-500">Klaida įkeliant prisijungimo duomenis: {error.message}</p>;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center">
          <BarChart2 className="h-6 w-6 mr-2" /> Vartotojų prisijungimų stebėjimas
        </CardTitle>
        <CardDescription>Peržiūrėkite vartotojų prisijungimo laikus, datas ir IP adresus.</CardDescription>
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

        <h3 className="text-lg font-semibold">Prisijungimų tendencijos</h3>
        <div className="h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="date" />
              <YAxis />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="logins" stroke="#8884d8" name="Prisijungimai" />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <h3 className="text-lg font-semibold">Detalus prisijungimų sąrašas</h3>
        {logins && logins.length > 0 ? (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vartotojas</TableHead>
                  <TableHead>El. paštas</TableHead>
                  <TableHead>Prisijungimo laikas</TableHead>
                  <TableHead>IP adresas</TableHead>
                  <TableHead>Naršyklė/OS</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logins.map((login) => (
                  <TableRow key={login.id}>
                    <TableCell className="font-medium">
                      {login.profiles?.first_name} {login.profiles?.last_name}
                    </TableCell>
                    <TableCell>{login.profiles?.email}</TableCell>
                    <TableCell>{format(parseISO(login.login_at), 'yyyy-MM-dd HH:mm:ss', { locale: lt })}</TableCell>
                    <TableCell>{login.ip_address || '-'}</TableCell>
                    <TableCell>{login.user_agent || '-'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <p className="text-gray-600 text-center py-4">Nėra prisijungimo duomenų pasirinktam laikotarpiui.</p>
        )}
      </CardContent>
    </Card>
  );
};

export default UserLoginTracking;