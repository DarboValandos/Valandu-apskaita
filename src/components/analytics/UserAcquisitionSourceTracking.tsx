import React, { useState, useMemo } from 'react';
import { useSupabase } from '@/components/SessionContextProvider';
import { useQuery } from '@tanstack/react-query';
import { UserAcquisition } from '@/types/supabase';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Loader2, Share2, CalendarIcon } from 'lucide-react';
import { format, parseISO, startOfDay, endOfDay, subWeeks, subMonths } from 'date-fns';
import { lt } from 'date-fns/locale';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  Legend,
} from 'recharts';

type DateRange = 'day' | 'week' | 'month' | 'custom';

const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884d8', '#82ca9d'];

const UserAcquisitionSourceTracking: React.FC = () => {
  const { supabase, effectiveProfile } = useSupabase();
  const [dateRange, setDateRange] = useState<DateRange>('month');
  const [customStartDate, setCustomStartDate] = useState<Date | undefined>(subMonths(new Date(), 1));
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
        start = customStartDate ? startOfDay(customStartDate) : startOfDay(subMonths(now, 1));
        end = customEndDate ? endOfDay(customEndDate) : end;
        break;
      default:
        start = startOfDay(subMonths(now, 1));
    }
    return { start, end };
  };

  const { start: queryStartDate, end: queryEndDate } = useMemo(() => getDatesForRange(dateRange), [dateRange, customStartDate, customEndDate]);

  const { data: acquisitions, isLoading, error } = useQuery<UserAcquisition[]>({
    queryKey: ['userAcquisition', queryStartDate.toISOString(), queryEndDate.toISOString()],
    queryFn: async () => {
      if (effectiveProfile?.role !== 'admin') return [];
      const { data, error } = await supabase
        .from('user_acquisition')
        .select('*, profiles(first_name, last_name, email)')
        .gte('created_at', queryStartDate.toISOString())
        .lte('created_at', queryEndDate.toISOString())
        .order('created_at', { ascending: false });

      if (error) throw error;
      return data || [];
    },
    enabled: effectiveProfile?.role === 'admin',
  });

  const sourceBreakdown = useMemo(() => {
    if (!acquisitions) return [];
    const counts: { [key: string]: number } = {};
    acquisitions.forEach(acq => {
      const key = acq.source + (acq.medium ? ` (${acq.medium})` : '');
      counts[key] = (counts[key] || 0) + 1;
    });

    const total = acquisitions.length;
    return Object.entries(counts).map(([name, value]) => ({
      name,
      value,
      percentage: total > 0 ? (value / total) * 100 : 0,
    })).sort((a, b) => b.value - a.value);
  }, [acquisitions]);

  if (effectiveProfile?.role !== 'admin') {
    return <p className="text-red-500">Jūs neturite pakankamai teisių peržiūrėti šią informaciją.</p>;
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[200px]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunami įsigijimo duomenys...</p>
      </div>
    );
  }

  if (error) {
    return <p className="text-red-500">Klaida įkeliant įsigijimo duomenis: {error.message}</p>;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center">
          <Share2 className="h-6 w-6 mr-2" /> Vartotojų įsigijimo šaltinių stebėjimas
        </CardTitle>
        <CardDescription>Sužinokite, iš kur ateina jūsų vartotojai ir kokios kampanijos yra efektyviausios.</CardDescription>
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

        <h3 className="text-lg font-semibold">Įsigijimo šaltinių pasiskirstymas</h3>
        {sourceBreakdown.length > 0 ? (
          <div className="h-[300px] w-full flex flex-col md:flex-row items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={sourceBreakdown}
                  cx="50%"
                  cy="50%"
                  labelLine={false}
                  outerRadius={100}
                  fill="#8884d8"
                  dataKey="value"
                  label={({ name, percentage }) => `${name} ${(percentage).toFixed(1)}%`}
                >
                  {sourceBreakdown.map((_, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(value: number, name: string, props) => [`${value} (${props.payload.percentage.toFixed(1)}%)`, name]} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-gray-600 text-center py-4">Nėra įsigijimo duomenų pasirinktam laikotarpiui.</p>
        )}

        <h3 className="text-lg font-semibold">Detalus įsigijimo duomenų sąrašas</h3>
        {acquisitions && acquisitions.length > 0 ? (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vartotojas</TableHead>
                  <TableHead>Šaltinis</TableHead>
                  <TableHead>Medija</TableHead>
                  <TableHead>Kampanija</TableHead>
                  <TableHead>Referrer URL</TableHead>
                  <TableHead>Data</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {acquisitions.map((acq) => (
                  <TableRow key={acq.id}>
                    <TableCell className="font-medium">
                      {acq.profiles?.first_name} {acq.profiles?.last_name}
                    </TableCell>
                    <TableCell>{acq.source}</TableCell>
                    <TableCell>{acq.medium || '-'}</TableCell>
                    <TableCell>{acq.campaign || '-'}</TableCell>
                    <TableCell className="max-w-[200px] truncate">{acq.referrer_url || '-'}</TableCell>
                    <TableCell>{format(parseISO(acq.created_at), 'yyyy-MM-dd HH:mm', { locale: lt })}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <p className="text-gray-600 text-center py-4">Nėra detalių įsigijimo duomenų.</p>
        )}
      </CardContent>
    </Card>
  );
};

export default UserAcquisitionSourceTracking;