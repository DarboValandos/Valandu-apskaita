import React, { useState, useMemo } from 'react';
import { useSupabase } from '@/components/SessionContextProvider';
import { useQuery } from '@tanstack/react-query';
import { AppError } from '@/types/supabase';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Loader2, Bug, CalendarIcon } from 'lucide-react';
import { format, parseISO, startOfDay, endOfDay, subWeeks, subMonths } from 'date-fns';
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

const ErrorPerformanceMonitoring: React.FC = () => {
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

  const { data: errors, isLoading, error } = useQuery<AppError[]>({
    queryKey: ['appErrors', queryStartDate.toISOString(), queryEndDate.toISOString()],
    queryFn: async () => {
      if (effectiveProfile?.role !== 'admin') return [];
      const { data, error } = await supabase
        .from('app_errors')
        .select('*, profiles(first_name, last_name, email)')
        .gte('created_at', queryStartDate.toISOString())
        .lte('created_at', queryEndDate.toISOString())
        .order('created_at', { ascending: false });

      if (error) throw error;
      return data || [];
    },
    enabled: effectiveProfile?.role === 'admin',
  });

  const errorSummary = useMemo(() => {
    if (!errors) return { totalErrors: 0, errorsBySeverity: {}, errorsByPage: {} };

    const totalErrors = errors.length;
    const errorsBySeverity: { [key: string]: number } = {};
    const errorsByPage: { [key: string]: number } = {};

    errors.forEach(err => {
      if (err.severity) {
        errorsBySeverity[err.severity] = (errorsBySeverity[err.severity] || 0) + 1;
      }
      if (err.page_path) {
        errorsByPage[err.page_path] = (errorsByPage[err.page_path] || 0) + 1;
      }
    });

    return { totalErrors, errorsBySeverity, errorsByPage };
  }, [errors]);

  const sortedErrorsBySeverity = useMemo(() => {
    return Object.entries(errorSummary.errorsBySeverity).sort(([, a], [, b]) => b - a);
  }, [errorSummary.errorsBySeverity]);

  const sortedErrorsByPage = useMemo(() => {
    return Object.entries(errorSummary.errorsByPage).sort(([, a], [, b]) => b - a);
  }, [errorSummary.errorsByPage]);

  if (effectiveProfile?.role !== 'admin') {
    return <p className="text-red-500">Jūs neturite pakankamai teisių peržiūrėti šią informaciją.</p>;
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[200px]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunami klaidų duomenys...</p>
      </div>
    );
  }

  if (error) {
    return <p className="text-red-500">Klaida įkeliant klaidų duomenis: {error.message}</p>;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center">
          <Bug className="h-6 w-6 mr-2" /> Klaidų ir našumo stebėjimas
        </CardTitle>
        <CardDescription>Stebėkite sistemos klaidas ir našumo problemas, kad užtikrintumėte sklandžią vartotojo patirtį.</CardDescription>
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

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card className="p-4">
            <CardTitle className="text-md font-semibold">Viso klaidų</CardTitle>
            <CardDescription className="text-3xl font-bold">{errorSummary.totalErrors}</CardDescription>
          </Card>
          <Card className="p-4">
            <CardTitle className="text-md font-semibold">Kritinės klaidos</CardTitle>
            <CardDescription className="text-3xl font-bold text-red-600">
              {errorSummary.errorsBySeverity['critical'] || 0}
            </CardDescription>
          </Card>
        </div>

        <h3 className="text-lg font-semibold">Klaidų pasiskirstymas pagal svarbą</h3>
        {sortedErrorsBySeverity.length > 0 ? (
          <div className="h-[200px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sortedErrorsBySeverity.map(([name, value]) => ({ name, value }))} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip />
                <Legend />
                <Bar dataKey="value" fill="#ef4444" name="Klaidų skaičius" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-gray-600 text-center py-4">Nėra klaidų pagal svarbą duomenų.</p>
        )}

        <h3 className="text-lg font-semibold">Dažniausiai pasitaikančios klaidos puslapiuose</h3>
        {sortedErrorsByPage.length > 0 ? (
          <div className="h-[200px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sortedErrorsByPage.map(([name, value]) => ({ name, value }))} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip />
                <Legend />
                <Bar dataKey="value" fill="#f97316" name="Klaidų skaičius" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-gray-600 text-center py-4">Nėra klaidų pagal puslapius duomenų.</p>
        )}

        <h3 className="text-lg font-semibold">Detalus klaidų sąrašas</h3>
        {errors && errors.length > 0 ? (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Vartotojas</TableHead>
                  <TableHead>Svarba</TableHead>
                  <TableHead>Puslapis</TableHead>
                  <TableHead>Klaidos pranešimas</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {errors.map((err) => (
                  <TableRow key={err.id}>
                    <TableCell>{format(parseISO(err.created_at), 'yyyy-MM-dd HH:mm', { locale: lt })}</TableCell>
                    <TableCell>
                      {err.profiles?.first_name} {err.profiles?.last_name} ({err.profiles?.email || err.user_id})
                    </TableCell>
                    <TableCell>
                      <span className={cn(
                        "px-2 py-1 rounded-full text-xs font-medium",
                        err.severity === 'critical' ? 'bg-red-100 text-red-800' :
                        err.severity === 'high' ? 'bg-orange-100 text-orange-800' :
                        err.severity === 'medium' ? 'bg-yellow-100 text-yellow-800' :
                        'bg-gray-100 text-gray-800'
                      )}>
                        {err.severity || 'Nenurodyta'}
                      </span>
                    </TableCell>
                    <TableCell>{err.page_path || '-'}</TableCell>
                    <TableCell className="max-w-[300px] truncate">{err.error_message}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <p className="text-gray-600 text-center py-4">Nėra klaidų duomenų.</p>
        )}
      </CardContent>
    </Card>
  );
};

export default ErrorPerformanceMonitoring;