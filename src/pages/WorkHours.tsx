import { useState, useMemo, useCallback } from 'react';
import { useSupabase } from '@/components/SessionContextProvider';
import { format, isWeekend, addMonths, subMonths } from 'date-fns';
import { lt } from 'date-fns/locale';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Loader2, Search, ChevronLeft, ChevronRight, PlusCircle, CalendarIcon, Calculator, Trash2 } from 'lucide-react';
import { Profile } from '@/types/supabase';
import TimesheetTable from '@/components/TimesheetTable';
import WorkEntryForm, { WorkEntryFormValues } from '@/components/WorkEntryForm';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { isPublicHoliday, cn } from '@/lib/utils';
import { Calendar } from '@/components/ui/calendar';
import { Label } from '@/components/ui/label';
import ExportWorkHoursToExcel from '@/components/ExportWorkHoursToExcel';
import { Checkbox } from '@/components/ui/checkbox';
import EmployeeProfileDetailsModal from '@/components/EmployeeProfileDetailsModal';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import { useWorkHoursData } from '@/hooks/useWorkHoursData';
import { useWorkEntryMutations } from '@/hooks/useWorkEntryMutations';
import { useMonthlyWorkEntriesDeletion } from '@/hooks/useMonthlyWorkEntriesDeletion';

const WorkHours = () => {
  const { supabase, session, effectiveProfile, effectiveCompanyId, effectiveUserId, adminViewingCompanyId, setAdminViewingCompanyId } = useSupabase();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [searchTerm, setSearchTerm] = useState('');
  const [isQuickAddFormOpen, setIsQuickAddFormOpen] = useState(false);
  const [selectedQuickAddDate, setSelectedQuickAddDate] = useState<Date | undefined>(new Date());

  const [showMissingHoursOnly, setShowMissingHoursOnly] = useState(false);
  const [missingDaysThreshold, setMissingDaysThreshold] = useState(1);

  const [isEmployeeDetailsModalOpen, setIsEmployeeDetailsModalOpen] = useState(false);
  const [selectedEmployeeForDetails, setSelectedEmployeeForDetails] = useState<Profile | null>(null);

  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 20;

  const {
    allEmployees,
    projects,
    workEntries,
    monthlyNorms,
    allCompanies,
    loadingInitialData,
    currentMonthCompanyNorm,
    refetchAllData,
    setWorkEntries,
    companyWorkHourEntryMode,
    totalFilteredEmployeeCount,
  } = useWorkHoursData(
    currentDate,
    effectiveProfile,
    effectiveCompanyId,
    effectiveUserId,
    adminViewingCompanyId,
    supabase,
    currentPage,
    itemsPerPage,
    searchTerm,
    showMissingHoursOnly, // NEW: Pass showMissingHoursOnly
    missingDaysThreshold, // NEW: Pass missingDaysThreshold
  );

  const {
    saveWorkEntryMutation,
    deleteWorkEntryMutation,
    handleSaveEntry: handleSaveEntryFromHook,
    handleDeleteEntry: handleDeleteEntryFromHook,
  } = useWorkEntryMutations(currentDate, allEmployees, projects, setWorkEntries);

  const {
    deleteAllMonthlyWorkEntriesMutation,
    canDeleteAllMonthlyEntries,
  } = useMonthlyWorkEntriesDeletion(currentDate, effectiveProfile, adminViewingCompanyId, effectiveCompanyId, session);

  // The `allEmployees` from `useWorkHoursData` is now already filtered and paginated by the server.
  // So, `displayedEmployees` directly uses `allEmployees`.
  const displayedEmployees = allEmployees;

  const currentDisplayedEmployeeCount = totalFilteredEmployeeCount;

  const totalPages = useMemo(() => {
    return Math.ceil(totalFilteredEmployeeCount / itemsPerPage);
  }, [totalFilteredEmployeeCount, itemsPerPage]);

  const handlePageChange = (page: number) => {
    if (page > 0 && page <= totalPages) {
      setCurrentPage(page);
    }
  };

  const handleSaveEntry = useCallback(async (entriesToSave: { values: WorkEntryFormValues; date: Date }[], userId: string) => {
    await handleSaveEntryFromHook(entriesToSave, userId);
    if (isQuickAddFormOpen) {
      setIsQuickAddFormOpen(false);
      setSelectedQuickAddDate(new Date());
    }
    refetchAllData();
  }, [handleSaveEntryFromHook, isQuickAddFormOpen, refetchAllData]);

  const handleDeleteEntry = useCallback(async (entryId: string) => {
    await handleDeleteEntryFromHook(entryId);
    refetchAllData();
  }, [handleDeleteEntryFromHook, refetchAllData]);

  const handleViewEmployeeDetails = useCallback((employee: Profile) => {
    setSelectedEmployeeForDetails(employee);
    setIsEmployeeDetailsModalOpen(true);
  }, []);

  const canSeeSearchBox = effectiveProfile && (effectiveProfile.role === 'admin' || effectiveProfile.role === 'manager');
  const canExportExcel = effectiveProfile && (effectiveProfile.role === 'admin' || effectiveProfile.role === 'manager');
  const canSeeMissingHoursFilter = effectiveProfile && (effectiveProfile.role === 'admin' || effectiveProfile.role === 'manager');
  const canViewEmployeeDetails = effectiveProfile && (effectiveProfile.role === 'admin' || effectiveProfile.role === 'manager');

  if (loadingInitialData) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-64px)]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunami darbo valandų duomenys...</p>
      </div>
    );
  }

  if (!effectiveProfile || (effectiveProfile.role !== 'admin' && !effectiveCompanyId)) {
    return (
      <div className="p-6 bg-white rounded-lg shadow-md">
        <h2 className="text-3xl font-bold text-gray-800 mb-6">Darbo Valandos</h2>
        <p className="text-red-500">Jūs neturite priskirtos įmonės arba pakankamų teisių peržiūrėti šį puslapį.</p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      {effectiveProfile?.role === 'admin' && (
        <div className="mb-6">
          <Label htmlFor="company-select-workhours" className="text-gray-700">Pasirinkite įmonę peržiūrai:</Label>
          <Select
            value={adminViewingCompanyId || 'all'}
            onValueChange={(value) => {
              setAdminViewingCompanyId(value === 'all' ? null : value);
              setCurrentPage(1);
              setSearchTerm('');
              setShowMissingHoursOnly(false); // Reset filter on company change
              setMissingDaysThreshold(1); // Reset threshold on company change
            }}
            disabled={loadingInitialData}
          >
            <SelectTrigger id="company-select-workhours" className="w-full mt-1">
              <SelectValue placeholder="Visos įmonės" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Visos įmonės</SelectItem>
              {allCompanies.map((company) => (
                <SelectItem key={company.id} value={company.id}>
                  {company.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {canSeeSearchBox && (
        <div className="relative mb-4">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Ieškoti darbuotojų..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            className="pl-9"
          />
        </div>
      )}
      <Card>
        <CardHeader className="flex flex-col space-y-2">
          <div className="flex flex-row items-center justify-between">
            <CardTitle className="text-3xl font-bold text-gray-800">
              Darbo Valandos {(effectiveProfile?.role === 'admin' || effectiveProfile?.role === 'manager') && `(${currentDisplayedEmployeeCount})`}
            </CardTitle>
            <div className="flex items-center space-x-2">
              <Button variant="outline" size="icon" onClick={() => setCurrentDate(subMonths(currentDate, 1))}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-lg font-medium">
                {format(currentDate, 'yyyy LLLL', { locale: lt })}
              </span>
              <Button variant="outline" size="icon" onClick={() => setCurrentDate(addMonths(currentDate, 1))}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
          <div className="flex items-center justify-between mt-2">
            {currentMonthCompanyNorm !== null && (
              <div className="flex items-center p-1 bg-blue-50 rounded-md border border-blue-200 text-xs font-semibold text-blue-800 self-start">
                <Calculator className="h-3 w-3 mr-1 text-blue-600" />
                <span>Norma: {currentMonthCompanyNorm.toFixed(1)} val.</span>
              </div>
            )}
            <div className="flex items-center space-x-2">
              {canExportExcel && (
                <ExportWorkHoursToExcel
                  employees={allEmployees}
                  workEntries={workEntries}
                  monthlyNorms={monthlyNorms}
                  currentDate={currentDate}
                  isLoading={loadingInitialData}
                />
              )}
              {canDeleteAllMonthlyEntries && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="destructive" size="sm" disabled={deleteAllMonthlyWorkEntriesMutation.isPending}>
                      {deleteAllMonthlyWorkEntriesMutation.isPending ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="mr-2 h-4 w-4" />
                      )}
                      Ištrinti mėnesio valandas
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Ar tikrai norite ištrinti visus šio mėnesio darbo įrašus?</AlertDialogTitle>
                      <AlertDialogDescription>
                        Šis veiksmas negali būti atšauktas. Tai visam laikui ištrins visus darbo įrašus už {format(currentDate, 'yyyy LLLL', { locale: lt })} mėnesį.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Atšaukti</AlertDialogCancel>
                      <AlertDialogAction onClick={() => deleteAllMonthlyWorkEntriesMutation.mutate()}>
                        Ištrinti
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="min-h-[60vh]">
          {canSeeMissingHoursFilter && (
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 mt-2">
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="show-missing-hours"
                  checked={showMissingHoursOnly}
                  onCheckedChange={(checked: boolean) => {
                    setShowMissingHoursOnly(checked);
                    setCurrentPage(1);
                  }}
                />
                <Label htmlFor="show-missing-hours">Rodyti tik darbuotojus su praleistomis valandomis</Label>
              </div>
              {showMissingHoursOnly && (
                <div className="flex items-center space-x-2">
                  <Label htmlFor="missing-days-threshold">Praleistų dienų slenkstis:</Label>
                  <Input
                    id="missing-days-threshold"
                    type="number"
                    min="1"
                    value={missingDaysThreshold}
                    onChange={(e) => {
                      setMissingDaysThreshold(parseInt(e.target.value) || 1);
                      setCurrentPage(1);
                    }}
                    className="w-20"
                  />
                </div>
              )}
            </div>
          )}

          {effectiveProfile?.role === 'employee' && (
            <div className="flex justify-start mt-2">
              <Popover open={isQuickAddFormOpen} onOpenChange={setIsQuickAddFormOpen}>
                <PopoverTrigger asChild>
                  <Button variant="default">
                    <PlusCircle className="mr-2 h-4 w-4" /> Pridėti įrašą
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-full max-w-xs sm:max-w-sm p-4 max-h-[80vh] overflow-y-auto">
                  <h3 className="text-lg font-semibold mb-4">Greitas įrašo pridėjimas</h3>
                  <div className="mb-4">
                    <Label htmlFor="quick-add-date">Data</Label>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          variant={"outline"}
                          className={cn(
                            "w-full justify-start text-left font-normal mt-1",
                            !selectedQuickAddDate && "text-muted-foreground"
                          )}
                        >
                          <CalendarIcon className="mr-2 h-4 w-4" />
                          {selectedQuickAddDate ? format(selectedQuickAddDate, "yyyy-MM-dd") : <span>Pasirinkite datą</span>}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0">
                        <Calendar
                          mode="single"
                          selected={selectedQuickAddDate}
                          onSelect={setSelectedQuickAddDate}
                          initialFocus
                          locale={lt}
                        />
                      </PopoverContent>
                    </Popover>
                  </div>
                  <WorkEntryForm
                    initialData={undefined}
                    onSave={(entries: { values: WorkEntryFormValues; date: Date }[]) => handleSaveEntry(entries, effectiveUserId!)}
                    onCancel={() => setIsQuickAddFormOpen(false)}
                    onDelete={() => {}}
                    projects={projects}
                    isSubmitting={saveWorkEntryMutation.isPending || deleteWorkEntryMutation.isPending}
                    activeCellDate={selectedQuickAddDate || new Date()}
                    isWeekendDay={isWeekend(selectedQuickAddDate || new Date())}
                    isPublicHoliday={isPublicHoliday(selectedQuickAddDate || new Date())}
                    companyWorkHourEntryMode={companyWorkHourEntryMode}
                  />
                </PopoverContent>
              </Popover>
            </div>
          )}

          <div className="mt-4">
            <TimesheetTable
              employees={displayedEmployees}
              projects={projects}
              workEntries={workEntries}
              currentDate={currentDate}
              setCurrentDate={setCurrentDate}
              currentUserProfile={effectiveProfile}
              onSaveEntry={handleSaveEntry}
              onDeleteEntry={handleDeleteEntry}
              isSaving={saveWorkEntryMutation.isPending}
              isDeleting={deleteWorkEntryMutation.isPending}
              isLoading={loadingInitialData}
              currentMonthCompanyNorm={currentMonthCompanyNorm}
              showMissingHoursOnly={showMissingHoursOnly}
              missingDaysThreshold={missingDaysThreshold}
              onViewEmployeeDetails={handleViewEmployeeDetails}
              canViewEmployeeDetails={!!canViewEmployeeDetails}
              companyWorkHourEntryMode={companyWorkHourEntryMode}
            />
          </div>

          {totalPages > 1 && (
            <div className="flex justify-center items-center space-x-4 mt-6">
              <Button
                variant="outline"
                onClick={() => handlePageChange(currentPage - 1)}
                disabled={currentPage === 1 || loadingInitialData}
              >
                <ChevronLeft className="h-4 w-4 mr-2" /> Ankstesnis
              </Button>
              <span className="text-lg font-medium">
                Puslapis {currentPage} iš {totalPages}
              </span>
              <Button
                variant="outline"
                onClick={() => handlePageChange(currentPage + 1)}
                disabled={currentPage === totalPages || loadingInitialData}
              >
                Kitas <ChevronRight className="h-4 w-4 ml-2" />
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="mt-8">
        <CardHeader>
          <CardTitle className="text-xl font-bold">Naudojimo instrukcijos:</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-gray-700">
          <p>Spauskite ant langelio, kad įvestumėte duomenis.</p>
          <ul className="list-disc list-inside space-y-1">
            <li><span className="font-semibold text-green-600">A</span> - Atostogos</li>
            <li><span className="font-semibold text-red-600">L</span> - Liga/Nedarbingumas</li>
            <li><span className="font-semibold text-red-600">N</span> - Neatvykimas</li>
          </ul>
        </CardContent>
      </Card>

      <EmployeeProfileDetailsModal
        isOpen={isEmployeeDetailsModalOpen}
        onClose={() => setIsEmployeeDetailsModalOpen(false)}
        employee={selectedEmployeeForDetails}
        companies={allCompanies}
      />
    </div>
  );
};

export default WorkHours;