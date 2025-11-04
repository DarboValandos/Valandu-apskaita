import React, { useEffect, useState, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, CalendarIcon } from 'lucide-react';
import { Project, WorkEntry, Company } from '@/types/supabase';
import { showError } from '@/utils/toast';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn, isPublicHoliday } from '@/lib/utils';
import { format, parseISO, eachDayOfInterval, isBefore, isWeekend, setHours as dateFnsSetHours, setMinutes as dateFnsSetMinutes } from 'date-fns';
import { lt } from 'date-fns/locale';
import { Checkbox } from '@/components/ui/checkbox'; // Import Checkbox

export interface WorkEntryFormValues {
  entry_type: 'hours' | 'leave' | 'absence' | 'no_show';
  hours: number | null;
  project_id: string | null;
  description: string | null;
  entry_mode_at_creation?: Company['work_hour_entry_mode'];
  start_time?: string | null;
  end_time?: string | null;
  break_time?: string | null; // This will store the calculated duration (e.g., "01:00")
}

interface WorkEntryFormProps {
  initialData?: WorkEntry;
  onSave: (entriesToSave: { values: WorkEntryFormValues; date: Date }[]) => void;
  onCancel: () => void;
  onDelete: () => void;
  projects: Project[];
  isSubmitting: boolean;
  activeCellDate: Date;
  isWeekendDay: boolean;
  isPublicHoliday: boolean;
  companyWorkHourEntryMode: Company['work_hour_entry_mode'] | null;
}

const WorkEntryForm: React.FC<WorkEntryFormProps> = ({ initialData, onSave, onCancel, onDelete, projects, isSubmitting, activeCellDate, companyWorkHourEntryMode }) => {
  const [entryType, setEntryType] = useState<WorkEntryFormValues['entry_type']>(initialData?.entry_type || 'hours');
  const [hours, setHours] = useState<number | null>(initialData?.hours || null);
  const [projectId, setProjectId] = useState<string | null>(initialData?.project_id || null);
  const [description, setDescription] = useState<string | null>(initialData?.description || null);

  const [startDate, setStartDate] = useState<Date | undefined>(activeCellDate);
  const [endDate, setEndDate] = useState<Date | undefined>(activeCellDate);

  // Default values for manual entry mode
  const defaultStartTime = '07:00';
  const defaultEndTime = '16:00';
  const defaultBreakStartTime = '13:00';
  const defaultBreakEndTime = '14:00';

  const [startTime, setStartTime] = useState<string | null>(initialData?.start_time || defaultStartTime);
  const [endTime, setEndTime] = useState<string | null>(initialData?.end_time || defaultEndTime);
  // For existing entries, we can't reliably reconstruct break start/end from a duration.
  // So, we default them for the UI, and the calculated hours will use these.
  const [breakStartTime, setBreakStartTime] = useState<string | null>(defaultBreakStartTime);
  const [breakEndTime, setBreakEndTime] = useState<string | null>(defaultBreakEndTime);
  const [workedWithoutLunch, setWorkedWithoutLunch] = useState<boolean>(false); // NEW: State for worked without lunch

  // States for minute precision mode
  const [hoursInput, setHoursInput] = useState<string>('');
  const [minutesInput, setMinutesInput] = useState<string>('');

  useEffect(() => {
    setEntryType(initialData?.entry_type || 'hours');
    setProjectId(initialData?.project_id || null);
    if (initialData?.project_id === null) {
      setDescription(initialData.description || null);
    } else {
      setDescription(null);
    }
    setStartDate(initialData?.date ? parseISO(initialData.date) : activeCellDate);
    setEndDate(initialData?.date ? parseISO(initialData.date) : activeCellDate);

    // Initialize times based on initialData or defaults for manual entry
    setStartTime(initialData?.start_time || defaultStartTime);
    setEndTime(initialData?.end_time || defaultEndTime);
    setBreakStartTime(defaultBreakStartTime); // Always default for UI, user can change
    setBreakEndTime(defaultBreakEndTime);     // Always default for UI, user can change
    setWorkedWithoutLunch(false); // Default to false on initial load

    // Initialize hours/minutes input based on initialData.hours and current mode
    if (initialData && initialData.hours !== null) {
      if (companyWorkHourEntryMode === 'minute_precision') {
        const totalMinutes = Math.round(initialData.hours * 60);
        setHoursInput(Math.floor(totalMinutes / 60).toString());
        setMinutesInput((totalMinutes % 60).toString());
        setHours(initialData.hours); // Keep decimal hours for internal logic
      } else {
        setHours(initialData.hours);
      }
    } else {
      setHours(null);
      setHoursInput('');
      setMinutesInput('');
    }
  }, [initialData, activeCellDate, companyWorkHourEntryMode]);

  useEffect(() => {
    if (entryType !== 'hours') {
      setHours(null);
      setProjectId(null);
      setDescription(null);
      setStartTime(null);
      setEndTime(null);
      setBreakStartTime(null); // Clear break times if not hours entry
      setBreakEndTime(null);   // Clear break times if not hours entry
      setWorkedWithoutLunch(false); // Clear workedWithoutLunch state
      setHoursInput('');
      setMinutesInput('');
    }
  }, [entryType]);

  useEffect(() => {
    if (projectId !== null) {
      setDescription(null);
    } else if (initialData && initialData.project_id === null) {
      setDescription(initialData.description || null);
    } else {
      setDescription(null);
    }
  }, [projectId, initialData]);

  const calculateHoursFromManualEntry = useCallback(() => {
    if (!startTime || !endTime) return null;

    try {
      const [startH, startM] = startTime.split(':').map(Number);
      const [endH, endM] = endTime.split(':').map(Number);

      const tempStartDateTime: Date = dateFnsSetHours(activeCellDate, startH);
      const startDateTime: Date = dateFnsSetMinutes(tempStartDateTime, startM);

      let endDateTime: Date = dateFnsSetHours(activeCellDate, endH);
      endDateTime = dateFnsSetMinutes(endDateTime, endM);

      if (isBefore(endDateTime, startDateTime)) {
        endDateTime = new Date(endDateTime.setDate(endDateTime.getDate() + 1));
      }

      const totalMilliseconds = endDateTime.getTime() - startDateTime.getTime();
      let totalMinutes = totalMilliseconds / (1000 * 60);

      let breakMinutes = 0;
      if (!workedWithoutLunch && breakStartTime && breakEndTime) { // NEW: Only calculate break if not workedWithoutLunch
        const [breakStartH, breakStartM] = breakStartTime.split(':').map(Number);
        const [breakEndH, breakM] = breakEndTime.split(':').map(Number);

        let tempBreakStartDateTime: Date = dateFnsSetHours(activeCellDate, breakStartH);
        let breakStartDateTimeObj: Date = dateFnsSetMinutes(tempBreakStartDateTime, breakStartM);

        let breakEndDateTimeObj: Date = dateFnsSetHours(activeCellDate, breakEndH);
        breakEndDateTimeObj = dateFnsSetMinutes(breakEndDateTimeObj, breakM);

        if (isBefore(breakEndDateTimeObj, breakStartDateTimeObj)) {
          breakEndDateTimeObj = new Date(breakEndDateTimeObj.setDate(breakEndDateTimeObj.getDate() + 1));
        }

        const breakMilliseconds = breakEndDateTimeObj.getTime() - breakStartDateTimeObj.getTime();
        breakMinutes = breakMilliseconds / (1000 * 60);
        if (breakMinutes < 0) breakMinutes = 0; // Ensure non-negative break
      }

      const netMinutes = totalMinutes - breakMinutes;
      return parseFloat((netMinutes / 60).toFixed(2));
    } catch (e) {
      console.error("Error calculating hours from manual entry:", e);
      return null;
    }
  }, [startTime, endTime, breakStartTime, breakEndTime, activeCellDate, workedWithoutLunch]); // NEW: Add workedWithoutLunch to dependencies


  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const entriesToSave: { values: WorkEntryFormValues; date: Date }[] = [];
    let skippedDaysCount = 0;

    const isHoursEntry = entryType === 'hours';
    const isLeaveOrAbsence = entryType === 'leave' || entryType === 'absence';

    if (isLeaveOrAbsence) {
      const currentStartDate = startDate || activeCellDate;
      const currentEndDate = endDate || activeCellDate;

      if (isBefore(currentEndDate, currentStartDate)) {
        showError('Pabaigos data negali būti ankstesnė už pradžios datą.');
        return;
      }

      const daysToProcess = eachDayOfInterval({ start: currentStartDate, end: currentEndDate });

      daysToProcess.forEach(day => {
        const isDayWeekend = isWeekend(day);
        const isDayPublicHoliday = isPublicHoliday(day);

        if (isDayWeekend || isDayPublicHoliday) {
          skippedDaysCount++;
          return;
        }

        entriesToSave.push({
          values: { entry_type: entryType, hours: null, project_id: null, description: description, entry_mode_at_creation: companyWorkHourEntryMode ?? undefined },
          date: day,
        });
      });
    } else if (isHoursEntry) {
      let finalHours: number | null = hours;
      let entryMode: Company['work_hour_entry_mode'] = companyWorkHourEntryMode || 'half_hour_precision';
      let calculatedBreakDuration: string | null = null;

      if (companyWorkHourEntryMode === 'manual_entry') {
        finalHours = calculateHoursFromManualEntry();
        if (finalHours === null || finalHours <= 0) {
          showError('Rankinio įvedimo valandos yra privalomos ir turi būti didesnės už 0.');
          return;
        }

        if (!workedWithoutLunch && breakStartTime && breakEndTime) { // NEW: Only calculate break if not workedWithoutLunch
          const [breakStartH, breakStartM] = breakStartTime.split(':').map(Number);
          const [breakEndH, breakM] = breakEndTime.split(':').map(Number);

          let tempBreakStartDateTime: Date = dateFnsSetHours(activeCellDate, breakStartH);
          let breakStartDateTimeObj: Date = dateFnsSetMinutes(tempBreakStartDateTime, breakStartM);

          let breakEndDateTimeObj: Date = dateFnsSetHours(activeCellDate, breakEndH);
          breakEndDateTimeObj = dateFnsSetMinutes(breakEndDateTimeObj, breakM);

          if (isBefore(breakEndDateTimeObj, breakStartDateTimeObj)) {
            breakEndDateTimeObj = new Date(breakEndDateTimeObj.setDate(breakEndDateTimeObj.getDate() + 1));
          }

          const breakMilliseconds = breakEndDateTimeObj.getTime() - breakStartDateTimeObj.getTime();
          const totalBreakMinutes = breakMilliseconds / (1000 * 60);

          if (totalBreakMinutes > 0) {
            const hoursPart = Math.floor(totalBreakMinutes / 60);
            const minutesPart = Math.round(totalBreakMinutes % 60);
            calculatedBreakDuration = `${String(hoursPart).padStart(2, '0')}:${String(minutesPart).padStart(2, '0')}`;
          }
        }

      } else if (companyWorkHourEntryMode === 'minute_precision') {
        const parsedHours = parseInt(hoursInput);
        const parsedMinutes = parseInt(minutesInput);

        if (isNaN(parsedHours) || isNaN(parsedMinutes) || parsedHours < 0 || parsedMinutes < 0 || parsedMinutes >= 60) {
          showError('Valandos ir minutės yra privalomos ir turi būti teisingos (minutės nuo 0 iki 59).');
          return;
        }
        finalHours = parsedHours + (parsedMinutes / 60);
        if (finalHours <= 0) {
          showError('Valandos turi būti didesnės už 0.');
          return;
        }
      } else { // half_hour_precision
        if (hours === null || hours <= 0) {
          showError('Valandos yra privalomos ir turi būti didesnės už 0, kai pasirinktas tipas "Darbo valandos".');
          return;
        }
      }

      entriesToSave.push({
        values: {
          entry_type: entryType,
          hours: finalHours,
          project_id: projectId,
          description: description,
          entry_mode_at_creation: entryMode,
          start_time: startTime,
          end_time: endTime,
          break_time: calculatedBreakDuration, // Use the calculated duration for manual entry
        },
        date: activeCellDate,
      });
    } else if (entryType === 'no_show') {
      entriesToSave.push({
        values: { entry_type: entryType, hours: null, project_id: null, description: description, entry_mode_at_creation: companyWorkHourEntryMode ?? undefined },
        date: activeCellDate,
      });
    }

    if (entriesToSave.length === 0) {
      showError('Nepavyko sukurti įrašų. Patikrinkite datas ir įrašo tipą.');
      return;
    }

    onSave(entriesToSave);

    if (skippedDaysCount > 0) {
      showError(`Įrašai nebuvo sukurti ${skippedDaysCount} dienoms, nes jos yra savaitgaliai arba valstybinės šventės.`);
    }
  };

  const isHoursEntry = entryType === 'hours';
  const isLeaveOrAbsence = entryType === 'leave' || entryType === 'absence';
  const isManualEntryMode = companyWorkHourEntryMode === 'manual_entry';
  const isMinutePrecisionMode = companyWorkHourEntryMode === 'minute_precision';
  const isHalfHourPrecisionMode = companyWorkHourEntryMode === 'half_hour_precision';

  const handleHoursChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = parseFloat(e.target.value);
    if (isNaN(rawValue)) {
      setHours(null);
      return;
    }

    let processedValue = rawValue;
    if (isHalfHourPrecisionMode) {
      // Round to the nearest 0.5
      processedValue = Math.round(rawValue * 2) / 2;
    }
    setHours(processedValue);
  };

  const handleHoursInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setHoursInput(value);
  };

  const handleMinutesInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setMinutesInput(value);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <h3 className="text-lg font-semibold">
        {initialData ? 'Redaguoti įrašą' : 'Pridėti įrašą'}
      </h3>
      <div>
        <Label htmlFor="entry-type">Tipas</Label>
        <Select value={entryType} onValueChange={(value: WorkEntryFormValues['entry_type']) => setEntryType(value)} disabled={isSubmitting}>
          <SelectTrigger id="entry-type" className="w-full mt-1">
            <SelectValue placeholder="Pasirinkite tipą" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="hours">Darbo valandos</SelectItem>
            <SelectItem value="leave">Atostogos</SelectItem>
            <SelectItem value="absence">Liga/Nedarbingumas</SelectItem>
            <SelectItem value="no_show">Neatvykimas</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {isLeaveOrAbsence && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <Label htmlFor="start-date">Pradžios data</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant={"outline"}
                  className={cn(
                    "w-full justify-start text-left font-normal mt-1",
                    !startDate && "text-muted-foreground"
                  )}
                  disabled={isSubmitting}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {startDate ? format(startDate, "yyyy-MM-dd") : <span>Pasirinkite datą</span>}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0">
                <Calendar
                  mode="single"
                  selected={startDate}
                  onSelect={setStartDate}
                  initialFocus
                  locale={lt}
                />
              </PopoverContent>
            </Popover>
          </div>
          <div>
            <Label htmlFor="end-date">Pabaigos data</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant={"outline"}
                  className={cn(
                    "w-full justify-start text-left font-normal mt-1",
                    !endDate && "text-muted-foreground"
                  )}
                  disabled={isSubmitting}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {endDate ? format(endDate, "yyyy-MM-dd") : <span>Pasirinkite datą</span>}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0">
                <Calendar
                  mode="single"
                  selected={endDate}
                  onSelect={setEndDate}
                  initialFocus
                  locale={lt}
                />
              </PopoverContent>
            </Popover>
          </div>
        </div>
      )}

      {isHoursEntry && (
        <>
          {isManualEntryMode ? (
            <div className="grid grid-cols-2 gap-2"> {/* Changed to 2 columns for main times */}
              <div>
                <Label htmlFor="start-time">Pradžia</Label>
                <Input
                  id="start-time"
                  type="time"
                  value={startTime || ''}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="mt-1"
                  disabled={isSubmitting}
                />
              </div>
              <div>
                <Label htmlFor="end-time">Pabaiga</Label>
                <Input
                  id="end-time"
                  type="time"
                  value={endTime || ''}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="mt-1"
                  disabled={isSubmitting}
                />
              </div>
              <div className="col-span-2 flex items-center space-x-2 mt-2"> {/* NEW: Checkbox for no lunch */}
                <Checkbox
                  id="worked-without-lunch"
                  checked={workedWithoutLunch}
                  onCheckedChange={(checked: boolean) => setWorkedWithoutLunch(checked)}
                  disabled={isSubmitting}
                />
                <Label htmlFor="worked-without-lunch">Dirbau be pietų</Label>
              </div>
              {!workedWithoutLunch && ( // NEW: Conditionally render break times
                <div className="col-span-2 grid grid-cols-2 gap-2"> {/* New row for break times */}
                  <div>
                    <Label htmlFor="break-start-time">Pertraukos pradžia</Label>
                    <Input
                      id="break-start-time"
                      type="time"
                      value={breakStartTime || ''}
                      onChange={(e) => setBreakStartTime(e.target.value)}
                      className="mt-1"
                      disabled={isSubmitting}
                    />
                  </div>
                  <div>
                    <Label htmlFor="break-end-time">Pertraukos pabaiga</Label>
                    <Input
                      id="break-end-time"
                      type="time"
                      value={breakEndTime || ''}
                      onChange={(e) => setBreakEndTime(e.target.value)}
                      className="mt-1"
                      disabled={isSubmitting}
                    />
                  </div>
                </div>
              )}
              {startTime && endTime && (
                <div className="col-span-2 text-sm text-muted-foreground mt-2">
                  Apskaičiuotos valandos: {calculateHoursFromManualEntry()?.toFixed(2) || 'N/A'}
                </div>
              )}
            </div>
          ) : isMinutePrecisionMode ? (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor="hours-input">Valandos</Label>
                <Input
                  id="hours-input"
                  type="number"
                  min="0"
                  value={hoursInput}
                  onChange={handleHoursInputChange}
                  placeholder="Valandos"
                  className="mt-1"
                  disabled={isSubmitting}
                />
              </div>
              <div>
                <Label htmlFor="minutes-input">Minutės</Label>
                <Input
                  id="minutes-input"
                  type="number"
                  min="0"
                  max="59"
                  value={minutesInput}
                  onChange={handleMinutesInputChange}
                  placeholder="Minutės (0-59)"
                  className="mt-1"
                  disabled={isSubmitting}
                />
              </div>
            </div>
          ) : ( // half_hour_precision
            <div>
              <Label htmlFor="hours">Valandos</Label>
              <Input
                id="hours"
                type="number"
                step="0.5"
                value={hours !== null ? hours : ''}
                onChange={handleHoursChange}
                placeholder="Įveskite valandas"
                className="mt-1"
                disabled={isSubmitting}
              />
            </div>
          )}
          <div>
            <Label htmlFor="project">Objektas</Label>
            <Select
              value={projectId || "null-project"}
              onValueChange={(value) => setProjectId(value === "null-project" ? null : value)}
              disabled={isSubmitting}
            >
              <SelectTrigger id="project" className="w-full mt-1">
                <SelectValue placeholder="Pasirinkite objektą" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="null-project">Nėra</SelectItem>
                {projects.map((project) => (
                  <SelectItem key={project.id} value={project.id}>
                    {project.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {projectId === null && (
            <div>
              <Label htmlFor="description">Aprašymas (bus naudojamas kaip objekto pavadinimas)</Label>
              <Textarea
                id="description"
                value={description || ''}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Įveskite aprašymą (pvz., 'Vilnius')"
                className="mt-1"
                disabled={isSubmitting}
              />
            </div>
          )}
        </>
      )}

      <div className="flex justify-end space-x-2 mt-4">
        {initialData && (
          <Button type="button" variant="destructive" onClick={onDelete} disabled={isSubmitting}>
            {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Ištrinti'}
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
          Atšaukti
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Išsaugoti'}
        </Button>
      </div>
    </form>
  );
};

export default WorkEntryForm;