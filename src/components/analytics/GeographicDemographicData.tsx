import React, { useState, useMemo } from 'react';
import { useSupabase } from '@/components/SessionContextProvider';
import { useQuery } from '@tanstack/react-query';
import { UserLocation } from '@/types/supabase';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Loader2, Globe, CalendarIcon } from 'lucide-react';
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

const GeographicDemographicData: React.FC = () => {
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

  const { data: locations, isLoading, error } = useQuery<UserLocation[]>({
    queryKey: ['userLocations', queryStartDate.toISOString(), queryEndDate.toISOString()],
    queryFn: async () => {
      if (effectiveProfile?.role !== 'admin') return [];
      const { data, error } = await supabase
        .from('user_locations')
        .select('*, profiles(first_name, last_name, email)')
        .gte('recorded_at', queryStartDate.toISOString())
        .lte('recorded_at', queryEndDate.toISOString())
        .order('recorded_at', { ascending: false });

      if (error) throw error;
      return data || [];
    },
    enabled: effectiveProfile?.role === 'admin',
  });

  const locationBreakdown = useMemo(() => {
    if (!locations) return { countries: [], languages: [] }; // Initialize as object with empty arrays
    const countryCounts: { [key: string]: number } = {};
    const languageCounts: { [key: string]: number } = {};

    locations.forEach(loc => {
      if (loc.country) {
        countryCounts[loc.country] = (countryCounts[loc.country] || 0) + 1;
      }
      if (loc.language) {
        languageCounts[loc.language] = (languageCounts[loc.language] || 0) + 1;
      }
    });

    const totalLocations = locations.length;
    const countries = Object.entries(countryCounts).map(([name, value]) => ({
      name,
      value,
      percentage: totalLocations > 0 ? (value / totalLocations) * 100 : 0,
    })).sort((a, b) => b.value - a.value);

    const languages = Object.entries(languageCounts).map(([name, value]) => ({
      name,
      value,
      percentage: totalLocations > 0 ? (value / totalLocations) * 100 : 0,
    })).sort((a, b) => b.value - a.value);

    return { countries, languages };
  }, [locations]);

  if (effectiveProfile?.role !== 'admin') {
    return <p className="text-red-500">Jūs neturite pakankamai teisių peržiūrėti šią informaciją.</p>;
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[200px]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunami geografiniai duomenys...</p>
      </div>
    );
  }

  if (error) {
    return <p className="text-red-500">Klaida įkeliant geografinius duomenis: {error.message}</p>;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center">
          <Globe className="h-6 w-6 mr-2" /> Geografiniai ir demografiniai duomenys
        </CardTitle>
        <CardDescription>Analizuokite vartotojų prisijungimo vietas ir kalbos nuostatas.</CardDescription>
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

        <h3 className="text-lg font-semibold">Vartotojų šalys</h3>
        {locationBreakdown.countries.length > 0 ? (
          <div className="h-[300px] w-full flex flex-col md:flex-row items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={locationBreakdown.countries}
                  cx="50%"
                  cy="50%"
                  labelLine={false}
                  outerRadius={100}
                  fill="#8884d8"
                  dataKey="value"
                  label={({ name, percentage }) => `${name} ${(percentage).toFixed(1)}%`}
                >
                  {locationBreakdown.countries.map((_, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(value: number, name: string, props) => [`${value} (${props.payload.percentage.toFixed(1)}%)`, name]} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-gray-600 text-center py-4">Nėra šalių duomenų pasirinktam laikotarpiui.</p>
        )}

        <h3 className="text-lg font-semibold">Vartotojų kalbos</h3>
        {locationBreakdown.languages.length > 0 ? (
          <div className="h-[300px] w-full flex flex-col md:flex-row items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={locationBreakdown.languages}
                  cx="50%"
                  cy="50%"
                  labelLine={false}
                  outerRadius={100}
                  fill="#8884d8"
                  dataKey="value"
                  label={({ name, percentage }) => `${name} ${(percentage).toFixed(1)}%`}
                >
                  {locationBreakdown.languages.map((_, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(value: number, name: string, props) => [`${value} (${props.payload.percentage.toFixed(1)}%)`, name]} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-gray-600 text-center py-4">Nėra kalbos duomenų pasirinktam laikotarpiui.</p>
        )}

        <h3 className="text-lg font-semibold">Detalus vietovių sąrašas</h3>
        {locations && locations.length > 0 ? (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vartotojas</TableHead>
                  <TableHead>Šalis</TableHead>
                  <TableHead>Miestas</TableHead>
                  <TableHead>Regionas</TableHead>
                  <TableHead>Kalba</TableHead>
                  <TableHead>Data</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {locations.map((loc) => (
                  <TableRow key={loc.id}>
                    <TableCell className="font-medium">
                      {loc.profiles?.first_name} {loc.profiles?.last_name}
                    </TableCell>
                    <TableCell>{loc.country}</TableCell>
                    <TableCell>{loc.city || '-'}</TableCell>
                    <TableCell>{loc.region || '-'}</TableCell>
                    <TableCell>{loc.language || '-'}</TableCell>
                    <TableCell>{format(parseISO(loc.recorded_at), 'yyyy-MM-dd HH:mm', { locale: lt })}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <p className="text-gray-600 text-center py-4">Nėra detalių vietovių duomenų.</p>
        )}
      </CardContent>
    </Card>
  );
};

export default GeographicDemographicData;