import React, { useEffect, useState, useMemo } from 'react';
import { useSupabase } from '@/components/SessionContextProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2, ChevronLeft, ChevronRight, Calculator, Save } from 'lucide-react';
import { showError, showSuccess } from '@/utils/toast';
import { format, isWeekend, startOfMonth, endOfMonth, eachDayOfInterval, addMonths, subMonths } from 'date-fns';
import { lt } from 'date-fns/locale';
import { MonthlyNorm } from '@/types/supabase';
import { isPublicHoliday } from '@/lib/utils'; // Import isPublicHoliday

const MonthlyNormsManagement: React.FC = () => {
  const { supabase, effectiveProfile, effectiveCompanyId } = useSupabase();
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [monthlyNorm, setMonthlyNorm] = useState<MonthlyNorm | null>(null);
  const [customNormInput, setCustomNormInput] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Removed unused 'totalHoursWorked' state

  const calculateWorkingDays = (date: Date) => {
    const days = eachDayOfInterval({
      start: startOfMonth(date),
      end: endOfMonth(date),
    });
    return days.filter(day => !isWeekend(day) && !isPublicHoliday(day)).length; // Exclude public holidays
  };

  const recommendedNorm = useMemo(() => {
    const workingDays = calculateWorkingDays(selectedDate);
    return workingDays * 8; // 8 valandos per darbo dieną
  }, [selectedDate]);

  const fetchMonthlyNormAndHours = async () => {
    setLoading(true);
    if (!effectiveProfile || !effectiveCompanyId) {
      setMonthlyNorm(null);
      setCustomNormInput('');
      // Removed setting totalHoursWorked
      setLoading(false);
      return;
    }

    const year = selectedDate.getFullYear();
    const month = selectedDate.getMonth() + 1; // Mėnesiai nuo 1 iki 12
    const companyIdToUse = effectiveCompanyId;

    // Fetch monthly norm
    const { data: normData, error: normError } = await supabase
      .from('monthly_norms')
      .select('*')
      .eq('company_id', companyIdToUse)
      .eq('year', year)
      .eq('month', month)
      .single();

    if (normError && normError.code !== 'PGRST116') { // PGRST116 means "No rows found"
      console.error('Error fetching monthly norm:', normError);
      showError('Nepavyko įkelti mėnesio normos.');
    } else {
      setMonthlyNorm(normData || null);
      setCustomNormInput(normData ? normData.hours_norm.toString() : recommendedNorm.toString());
    }

    // Removed logic for fetching and setting totalHoursWorked as it's unused in this component.

    setLoading(false);
  };

  useEffect(() => {
    if (effectiveProfile) {
      fetchMonthlyNormAndHours();
    }
  }, [selectedDate, effectiveProfile, effectiveCompanyId, supabase]);

  const handleSaveNorm = async () => {
    if (!effectiveProfile || !effectiveCompanyId) {
      showError('Nepavyko nustatyti įmonės ID. Prašome prisijungti iš naujo.');
      return;
    }

    const parsedNorm = parseFloat(customNormInput);
    if (isNaN(parsedNorm) || parsedNorm <= 0) {
      showError('Mėnesio norma turi būti teigiamas skaičius.');
      return;
    }

    setIsSubmitting(true);
    const year = selectedDate.getFullYear();
    const month = selectedDate.getMonth() + 1;
    const companyIdToUse = effectiveCompanyId;

    let error = null;
    if (monthlyNorm) {
      const { error: updateError } = await supabase
        .from('monthly_norms')
        .update({ hours_norm: parsedNorm })
        .eq('id', monthlyNorm.id);
      error = updateError;
    } else {
      const { error: insertError } = await supabase
        .from('monthly_norms')
        .insert({
          company_id: companyIdToUse,
          year,
          month,
          hours_norm: parsedNorm,
        });
      error = insertError;
    }

    if (error) {
      console.error('Error saving monthly norm:', error);
      showError(error);
    } else {
      showSuccess('Mėnesio norma sėkmingai išsaugota!');
      fetchMonthlyNormAndHours();
    }
    setIsSubmitting(false);
  };

  const handleMonthChange = (direction: 'prev' | 'next') => {
    setSelectedDate(prevDate => (
      direction === 'prev' ? subMonths(prevDate, 1) : addMonths(prevDate, 1)
    ));
  };

  const canManageNorms = effectiveProfile && (effectiveProfile.role === 'admin' || effectiveProfile.role === 'manager');

  // Removed unused 'overtimeHours' variable and its useMemo hook.

  if (loading || !effectiveProfile) {
    return (
      <div className="flex items-center justify-center min-h-[200px]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunama mėnesio normos informacija...</p>
      </div>
    );
  }

  if (!effectiveCompanyId && effectiveProfile?.role !== 'admin') {
    return (
      <Card className="w-full max-w-2xl mx-auto">
        <CardHeader>
          <CardTitle className="text-2xl font-bold text-gray-800">Mėnesio normos valdymas</CardTitle>
          <CardDescription>Peržiūrėkite ir nustatykite mėnesio darbo valandų normas.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-red-500">Jūs neturite priskirtos įmonės arba pakankamų teisių, kad galėtumėte valdyti mėnesio normas.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-2xl mx-auto">
      <CardHeader>
        <CardTitle className="text-2xl font-bold text-gray-800">Mėnesio normos valdymas</CardTitle>
        <CardDescription>Peržiūrėkite ir nustatykite mėnesio darbo valandų normas.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex items-center justify-between">
          <Button variant="outline" size="icon" onClick={() => handleMonthChange('prev')} disabled={isSubmitting}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-xl font-semibold text-gray-800">
            {format(selectedDate, 'yyyy LLLL', { locale: lt })}
          </span>
          <Button variant="outline" size="icon" onClick={() => handleMonthChange('next')} disabled={isSubmitting}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        <div className="grid gap-4">
          <div>
            <Label className="text-gray-700 flex items-center">
              <Calculator className="h-4 w-4 mr-2" /> Rekomenduojama norma (darbo dienos * 8h):
            </Label>
            <p className="text-lg font-medium text-gray-900 mt-1">{recommendedNorm} val.</p>
          </div>

          <div>
            <Label htmlFor="custom-norm" className="text-gray-700">
              Nustatyta mėnesio norma:
            </Label>
            <div className="flex items-center space-x-2 mt-1">
              <Input
                id="custom-norm"
                type="number"
                step="0.5"
                value={customNormInput}
                onChange={(e) => setCustomNormInput(e.target.value)}
                placeholder="Įveskite normą"
                className="flex-1"
                disabled={!canManageNorms || isSubmitting}
              />
              {canManageNorms && (
                <Button onClick={handleSaveNorm} disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  <span className="ml-2">Išsaugoti</span>
                </Button>
              )}
            </div>
            {!canManageNorms && <p className="text-sm text-muted-foreground mt-1">Jūs neturite teisių keisti mėnesio normos.</p>}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default MonthlyNormsManagement;