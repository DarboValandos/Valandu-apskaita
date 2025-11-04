import React, { useEffect, useState } from 'react';
import { useSupabase } from '@/components/SessionContextProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2, Save } from 'lucide-react';
import { showError, showSuccess } from '@/utils/toast';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';

type WorkHourEntryMode = 'half_hour_precision' | 'minute_precision' | 'manual_entry';

const CompanyWorkHourSettings: React.FC = () => {
  const { supabase, effectiveProfile, effectiveCompanyId, loading: authLoading } = useSupabase();
  const [currentMode, setCurrentMode] = useState<WorkHourEntryMode | null>(null);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchWorkHourSettings = async () => {
    setLoadingSettings(true);
    if (!effectiveCompanyId) {
      setCurrentMode(null);
      setLoadingSettings(false);
      return;
    }

    const { data, error } = await supabase
      .from('companies')
      .select('work_hour_entry_mode')
      .eq('id', effectiveCompanyId)
      .single();

    if (error) {
      console.error('Error fetching work hour entry mode:', error);
      showError('Nepavyko įkelti darbo valandų įvedimo nustatymų.');
      setCurrentMode(null);
    } else {
      setCurrentMode(data?.work_hour_entry_mode || 'half_hour_precision');
    }
    setLoadingSettings(false);
  };

  useEffect(() => {
    if (effectiveCompanyId) {
      fetchWorkHourSettings();
    }
  }, [effectiveCompanyId, supabase]);

  const handleSaveSettings = async () => {
    if (!effectiveCompanyId || !currentMode) {
      showError('Nepasirinkta įmonė arba įvedimo režimas.');
      return;
    }

    setIsSubmitting(true);
    const { error } = await supabase
      .from('companies')
      .update({ work_hour_entry_mode: currentMode })
      .eq('id', effectiveCompanyId);

    if (error) {
      console.error('Error saving work hour entry mode:', error);
      showError(error);
    } else {
      showSuccess('Darbo valandų įvedimo režimas sėkmingai atnaujintas!');
      fetchWorkHourSettings(); // Refresh data
    }
    setIsSubmitting(false);
  };

  const canManageSettings = effectiveProfile && (effectiveProfile.role === 'admin' || effectiveProfile.role === 'manager');

  if (authLoading || loadingSettings) {
    return (
      <div className="flex items-center justify-center min-h-[150px]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunami darbo valandų nustatymai...</p>
      </div>
    );
  }

  if (!canManageSettings || !effectiveCompanyId) {
    return (
      <Card className="w-full max-w-2xl mx-auto">
        <CardHeader>
          <CardTitle className="text-2xl font-bold text-gray-800">Darbo valandų įvedimo nustatymai</CardTitle>
          <CardDescription>Valdykite, kaip darbuotojai pildo darbo valandas.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-red-500">Jūs neturite pakankamai teisių peržiūrėti šį puslapį arba jūsų profilis nėra priskirtas įmonei.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-2xl mx-auto">
      <CardHeader>
        <CardTitle className="text-2xl font-bold text-gray-800">Darbo valandų įvedimo nustatymai</CardTitle>
        <CardDescription>Valdykite, kaip darbuotojai pildo darbo valandas.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div>
          <Label htmlFor="work-hour-entry-mode" className="text-gray-700">Darbo valandų įvedimo režimas:</Label>
          <Select
            value={currentMode || 'half_hour_precision'}
            onValueChange={(value: WorkHourEntryMode) => setCurrentMode(value)}
            disabled={isSubmitting}
          >
            <SelectTrigger id="work-hour-entry-mode" className="w-full mt-1">
              <SelectValue placeholder="Pasirinkite režimą" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="half_hour_precision">Pusvalandžio tikslumu (pvz., 8.0, 8.5)</SelectItem>
              <SelectItem value="minute_precision">Minutės tikslumu (pvz., 8:15, 8:45)</SelectItem>
              <SelectItem value="manual_entry">Rankinis įvedimas (pradžia, pabaiga, pertrauka)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button onClick={handleSaveSettings} disabled={isSubmitting}>
          {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          Išsaugoti nustatymus
        </Button>
      </CardContent>
    </Card>
  );
};

export default CompanyWorkHourSettings;