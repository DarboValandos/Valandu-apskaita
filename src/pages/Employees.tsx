import { useEffect, useState, useMemo, useCallback } from 'react';
import { useSupabase } from '@/components/SessionContextProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { showError, showSuccess } from '@/utils/toast';
import { Loader2, PlusCircle, Trash2, Pencil, Search, Euro, Eye, XCircle } from 'lucide-react';
import { format, isPast, parseISO } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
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
import { Profile as SupabaseProfileType, Company, Profile, EmployeeSalary } from '@/types/supabase';
import { getRoleDisplayName } from '@/lib/utils';
import EmployeeForm, { EmployeeFormValues } from '@/components/EmployeeForm';
import EmployeeSalaryManagement from '@/components/EmployeeSalaryManagement';
import EmployeeProfileDetailsModal from '@/components/EmployeeProfileDetailsModal';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'; // NEW: Import Select components

interface Employee extends SupabaseProfileType {
  company_details?: { name: string } | null;
}

type TerminationFilter = 'all' | 'working' | 'terminated'; // NEW: Filter type

const Employees = () => {
  const { supabase, session, profile, effectiveCompanyId, adminViewingEmployeeId, setAdminViewingEmployeeId } = useSupabase();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [isFormDialogOpen, setIsFormDialogOpen] = useState(false);
  const [isSalaryDialogOpen, setIsSalaryDialogOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [selectedEmployeeForSalary, setSelectedEmployeeForSalary] = useState<Employee | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [isEmployeeProfileDetailsModalOpen, setIsEmployeeProfileDetailsModalOpen] = useState(false);
  const [selectedEmployeeForProfileDetails, setSelectedEmployeeForProfileDetails] = useState<Profile | null>(null);
  const [showNoHourlyRateOnly, setShowNoHourlyRateOnly] = useState(false);
  const [terminationFilter, setTerminationFilter] = useState<TerminationFilter>('working'); // NEW: Termination filter state

  const fetchCompanies = async () => {
    const { data, error } = await supabase
      .from('companies')
      .select('id, name, created_at, added_by_user_id, address, vat_code, company_code, workweek_type, daily_hours_norm, annual_leave_days_norm')
      .order('name', { ascending: true });

    if (error) {
      console.error('Error fetching companies:', error);
      showError('Nepavyko įkelti įmonių sąrašo.');
    } else {
      setCompanies(data as Company[] || []);
    }
  };

  const { data: fetchedProfiles = [], isLoading: isLoadingProfiles } = useQuery<SupabaseProfileType[]>({
    queryKey: ['employeesProfiles', effectiveCompanyId, profile?.role],
    queryFn: async (): Promise<SupabaseProfileType[]> => {
      if (!profile) return [];

      let query = supabase
        .from('profiles')
        .select('id, first_name, last_name, email, role, company_id, avatar_url, phone_number, created_at, start_date, job_title, annual_leave_days, remaining_leave_days, individual_weekly_hours_norm, manager_approval_status, approved_by_manager, termination_date, companies(name)') // NEW: Select termination_date
        .eq('role', 'employee') // Only fetch employees
        .order('created_at', { ascending: true }); // Sort by creation date

      if (profile.role === 'admin' && effectiveCompanyId) {
        query = query.eq('company_id', effectiveCompanyId);
      } else if (profile.role === 'manager' && profile.company_id) {
        query = query.eq('company_id', profile.company_id);
      } else if (profile.role === 'employee') {
        return []; // Employees cannot view other employees
      }

      const { data, error } = await query;
      if (error) throw error;
      return (data || []).map(emp => ({
        ...emp,
        company_details: emp.companies && emp.companies.length > 0 ? { name: emp.companies[0].name } : null,
      })) as SupabaseProfileType[];
    },
    enabled: !!session?.user && !!profile && (profile.role === 'admin' || profile.role === 'manager'),
  });

  const employeeIds = useMemo(() => fetchedProfiles.map(emp => emp.id), [fetchedProfiles]);

  const { data: allEmployeeSalaries = [], isLoading: isLoadingSalaries } = useQuery<EmployeeSalary[]>({
    queryKey: ['allEmployeeSalariesForEmployeesTab', employeeIds],
    queryFn: async (): Promise<EmployeeSalary[]> => { // Explicitly type the return
      if (employeeIds.length === 0) return [];
      const { data, error } = await supabase
        .from('employee_salaries')
        .select('id, user_id, hourly_rate, effective_date, created_at, updated_at') // Select all fields
        .in('user_id', employeeIds);
      if (error) throw error;
      return data || [];
    },
    enabled: employeeIds.length > 0,
  });

  useEffect(() => {
    if (!isLoadingProfiles && !isLoadingSalaries) {
      const salaryMap = new Map<string, boolean>();
      (allEmployeeSalaries || []).forEach(salary => { // Ensure allEmployeeSalaries is an array
        if (salary.hourly_rate > 0) {
          salaryMap.set(salary.user_id, true);
        }
      });

      const employeesWithSalaryStatus: Employee[] = fetchedProfiles.map(emp => ({
        ...emp,
        has_hourly_rate: salaryMap.has(emp.id) && salaryMap.get(emp.id) === true,
      }));
      setEmployees(employeesWithSalaryStatus);
      setLoading(false);
    }
  }, [fetchedProfiles, allEmployeeSalaries, isLoadingProfiles, isLoadingSalaries]);

  useEffect(() => {
    if (session && profile) {
      if (profile.role === 'admin') {
        fetchCompanies();
      }
    }
  }, [session, profile, supabase]);

  const handleOpenAddDialog = useCallback(() => {
    setEditingEmployee(null);
    setIsFormDialogOpen(true);
  }, []);

  const handleOpenEditDialog = useCallback((employee: Employee) => {
    setEditingEmployee(employee);
    setIsFormDialogOpen(true);
  }, []);

  const handleCloseFormDialog = useCallback(() => {
    setIsFormDialogOpen(false);
    setEditingEmployee(null);
  }, []);

  const handleOpenSalaryDialog = useCallback((employee: Employee) => {
    setSelectedEmployeeForSalary(employee);
    setIsSalaryDialogOpen(true);
  }, []);

  const handleCloseSalaryDialog = useCallback(() => {
    setIsSalaryDialogOpen(false);
    setSelectedEmployeeForSalary(null);
  }, []);

  const handleViewProfileDetails = useCallback((employee: Profile) => {
    setSelectedEmployeeForProfileDetails(employee);
    setIsEmployeeProfileDetailsModalOpen(true);
  }, []);

  const handleCloseProfileDetailsModal = useCallback(() => {
    setIsEmployeeProfileDetailsModalOpen(false);
    setSelectedEmployeeForProfileDetails(null);
  }, []);

  const handleViewAsEmployee = useCallback((employeeId: string) => {
    setAdminViewingEmployeeId(employeeId);
    showSuccess(`Dabar peržiūrite darbuotojo "${employees.find(e => e.id === employeeId)?.first_name} ${employees.find(e => e.id === employeeId)?.last_name}" duomenis.`);
    navigate('/statistics');
  }, [employees, setAdminViewingEmployeeId, navigate]);

  const handleClearViewAsEmployee = useCallback(() => {
    setAdminViewingEmployeeId(null);
    showSuccess('Grįžote į įprastą administratoriaus rodinį.');
  }, [setAdminViewingEmployeeId]);

  const onFormSubmit = useCallback(async (values: EmployeeFormValues) => {
    console.log('Employees.tsx: onFormSubmit function invoked with values:', values);
    if (!session?.user || !profile) {
      showError('Vartotojas neprisijungęs arba profilis neįkeltas.');
      console.error('Employees.tsx: Authentication or profile missing.');
      return;
    }

    let targetCompanyId: string | null = null;
    if (profile.role === 'manager') {
      targetCompanyId = profile.company_id;
    } else if (profile.role === 'admin') {
      targetCompanyId = values.company_id === '' ? null : values.company_id || null;
    }
    console.log('Employees.tsx: Calculated targetCompanyId:', targetCompanyId);

    try {
      if (editingEmployee) {
        const { password, confirmPassword, hourly_rate, ...profileUpdates } = values;

        const updatePayload = {
          first_name: profileUpdates.first_name,
          last_name: profileUpdates.last_name,
          role: profileUpdates.role,
          job_title: profileUpdates.job_title,
          phone_number: profileUpdates.phone_number,
          start_date: values.start_date ? format(values.start_date, 'yyyy-MM-dd') : null,
          termination_date: values.termination_date ? format(values.termination_date, 'yyyy-MM-dd') : null, // NEW: Add termination_date
          updated_at: new Date().toISOString(),
          company_id: targetCompanyId,
        };
        console.log('Employees.tsx: Update payload for existing employee:', updatePayload);
        console.log('Target employee ID:', editingEmployee.id);
        console.log('Current user role:', profile.role);
        console.log('Current user company ID:', profile.company_id);
        console.log('Target company ID for update:', targetCompanyId);


        const { error: updateProfileError } = await supabase
          .from('profiles')
          .update(updatePayload)
          .eq('id', editingEmployee.id);

        if (updateProfileError) {
          console.error('Employees.tsx: Error updating employee profile:', updateProfileError);
          showError((updateProfileError as Error).message); // Use .message for clearer error
          return;
        }

        if (profileUpdates.email !== editingEmployee.email) {
          const { error: updateEmailError } = await supabase.auth.admin.updateUserById(editingEmployee.id, {
            email: profileUpdates.email,
          });
          if (updateEmailError) {
            console.error('Error updating user email:', updateEmailError);
            showError(`Nepavyko atnaujinti el. pašto: ${updateEmailError.message}`);
            return;
          }
        }

        if (password) {
          const { data, error: edgeFunctionError } = await supabase.functions.invoke('update-employee-password', {
            body: JSON.stringify({
              userId: editingEmployee.id,
              newPassword: password,
            }),
          });

          if (edgeFunctionError) {
            console.error('Error invoking update-employee-password Edge Function:', edgeFunctionError);
            showError(`Nepavyko atnaujinti slaptažodžio: ${edgeFunctionError.message}`);
            return;
          } else if (data && (data as any).error) {
            console.error('Edge Function returned an error:', (data as any).error);
            showError(`Nepavyko atnaujinti slaptažodžio: ${(data as any).error}`);
            return;
          }
        }

        // NEW: Handle hourly_rate update for existing employee
        if (hourly_rate !== null && hourly_rate !== undefined && hourly_rate > 0) {
          const todayFormatted = format(new Date(), 'yyyy-MM-dd');
          const { error: insertSalaryError } = await supabase
            .from('employee_salaries')
            .insert({
              user_id: editingEmployee.id,
              hourly_rate: hourly_rate,
              effective_date: todayFormatted,
            });

          if (insertSalaryError) {
            console.error('Error inserting new salary entry:', insertSalaryError);
            showError(`Nepavyko pridėti naujo atlyginimo įrašo: ${insertSalaryError.message}`);
            // Do not return here, let profile update complete
          } else {
            showSuccess('Naujas atlyginimo įrašas sėkmingai pridėtas!');
          }
        }

        showSuccess('Darbuotojo duomenys sėkmingai atnaujinti!');
      } else { // Creating a new employee
        if (!targetCompanyId && profile.role !== 'admin') {
          showError('Nepavyko nustatyti įmonės ID naujam darbuotojui.');
          return;
        }

        if (!values.password) {
          showError('Slaptažodis yra privalomas naujam darbuotojui.');
          return;
        }

        const userMetadata = {
          first_name: values.first_name,
          last_name: values.last_name,
          role: values.role,
          company_id: targetCompanyId,
          job_title: values.job_title,
          phone_number: values.phone_number,
          start_date: values.start_date ? format(values.start_date, 'yyyy-MM-dd') : null,
          termination_date: values.termination_date ? format(values.termination_date, 'yyyy-MM-dd') : null, // NEW: Add termination_date
        };

        const { data, error: edgeFunctionError } = await supabase.functions.invoke('create-employee-account', {
          body: JSON.stringify({
            email: values.email,
            password: values.password,
            user_metadata: userMetadata,
            hourly_rate: values.hourly_rate,
          }),
        });

        if (edgeFunctionError) {
          console.error('Error invoking create-employee-account Edge Function:', edgeFunctionError);
          showError(`Nepavyko pridėti darbuotojo: ${edgeFunctionError.message}`);
          return;
        } else if (data && (data as any).error) {
          console.error('Edge Function returned an error:', (data as any).error);
          showError(`Nepavyko pridėti darbuotojo: ${(data as any).error}`);
          return;
        }
        showSuccess('Darbuotojas sėkmingai pridėtas!');
        if (data && (data as any).userId) {
          queryClient.invalidateQueries({ queryKey: ['employeeSalaries', (data as any).userId] });
        }
      }
    } catch (error) {
      console.error('Employees.tsx: Form submission error in catch block:', error);
      showError(`Įvyko klaida: ${(error as Error).message}`);
    } finally {
      console.log('Employees.tsx: onFormSubmit finally block executed.');
      handleCloseFormDialog();
      queryClient.invalidateQueries({ queryKey: ['employeesProfiles'] });
      queryClient.invalidateQueries({ queryKey: ['allEmployeeSalariesForEmployeesTab'] });
      // Also invalidate specific employee's salary query if it exists
      if (editingEmployee) {
          queryClient.invalidateQueries({ queryKey: ['employeeSalaries', editingEmployee.id] });
      }
    }
  }, [session, profile, editingEmployee, supabase, queryClient, handleCloseFormDialog]);

  const handleDeleteEmployee = useCallback(async (employeeId: string) => {
    if (!session?.user || !profile) {
      showError('Vartotojas neprisijungęs arba profilis neįkeltas.');
      return;
    }

    if (profile.role === 'admin') {
      const { data, error: edgeFunctionError } = await supabase.functions.invoke('delete-user', {
        body: JSON.stringify({ userId: employeeId }),
      });

      if (edgeFunctionError) {
        console.error('Error invoking delete-user Edge Function:', edgeFunctionError);
        showError(`Nepavyko ištrinti vartotojo: ${edgeFunctionError.message}`);
      } else if (data && (data as any).error) {
        console.error('Edge Function returned an error:', (data as any).error);
        showError(`Nepavyko ištrinti vartotojo: ${(data as any).error}`);
      }
      else {
        showSuccess('Darbuotojas sėkmingai ištrintas!');
        queryClient.invalidateQueries({ queryKey: ['employeesProfiles'] });
        queryClient.invalidateQueries({ queryKey: ['allEmployeeSalariesForEmployeesTab'] });
      }
    } else if (profile.role === 'manager') {
      const { error: profileDeleteError } = await supabase
        .from('profiles')
        .delete()
        .eq('id', employeeId);

      if (profileDeleteError) {
              console.error('Error deleting employee profile (Manager):', profileDeleteError);
        showError(`Nepavyko ištrinti darbuotojo profilio: ${profileDeleteError.message}`);
      } else {
        showSuccess('Darbuotojo profilis sėkmingai ištrintas! (Pastaba: vartotojas vis dar egzistuoja autentifikacijos sistemoje)');
        queryClient.invalidateQueries({ queryKey: ['employeesProfiles'] });
        queryClient.invalidateQueries({ queryKey: ['allEmployeeSalariesForEmployeesTab'] });
      }
    } else {
      showError('Jūs neturite leidimo trinti darbuotojų.');
    }
  }, [session, profile, supabase, queryClient]);

  const canManageEmployees = profile && (profile.role === 'admin' || profile.role === 'manager');
  const canManageSalaries = profile && (profile.role === 'admin' || profile.role === 'manager');
  const canViewAsEmployee = profile?.role === 'admin';


  const filteredAndSortedEmployees = useMemo(() => {
    let currentEmployees = employees;

    if (searchTerm) {
      const lowerCaseSearchTerm = searchTerm.toLowerCase();
      currentEmployees = currentEmployees.filter(employee =>
        (employee.first_name?.toLowerCase().includes(lowerCaseSearchTerm) ||
         employee.last_name?.toLowerCase().includes(lowerCaseSearchTerm) ||
         employee.email?.toLowerCase().includes(lowerCaseSearchTerm) ||
         employee.job_title?.toLowerCase().includes(lowerCaseSearchTerm) ||
         employee.phone_number?.toLowerCase().includes(lowerCaseSearchTerm) ||
         employee.company_details?.name?.toLowerCase().includes(lowerCaseSearchTerm))
      );
    }

    if (showNoHourlyRateOnly) {
      currentEmployees = currentEmployees.filter(employee => !employee.has_hourly_rate);
    }

    // NEW: Apply termination filter
    currentEmployees = currentEmployees.filter(employee => {
      if (terminationFilter === 'all') {
        return true;
      }
      if (employee.termination_date) {
        const terminationDate = parseISO(employee.termination_date);
        if (terminationFilter === 'working') {
          return !isPast(terminationDate); // Termination date is today or in the future
        }
        if (terminationFilter === 'terminated') {
          return isPast(terminationDate); // Termination date is in the past
        }
      } else {
        return terminationFilter === 'working'; // No termination date means still working
      }
      return true; // Should not reach here
    });

    return [...currentEmployees].sort((a, b) => {
      if (showNoHourlyRateOnly) {
        if (a.has_hourly_rate !== b.has_hourly_rate) {
          return a.has_hourly_rate ? 1 : -1;
        }
      }
      return (a.last_name || '').localeCompare(b.last_name || '');
    });
  }, [employees, searchTerm, showNoHourlyRateOnly, terminationFilter]);

  if (loading || isLoadingProfiles || isLoadingSalaries) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-64px)]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunamas darbuotojų sąrašas...</p>
      </div>
    );
  }

  if (!canManageEmployees) {
    return (
      <div className="p-6 bg-white rounded-lg shadow-md">
        <h2 className="text-3xl font-bold text-gray-800 mb-6">Darbuotojų Valdymas</h2>
        <p className="text-red-500">Jūs neturite pakankamai teisių peržiūrėti šį puslapį.</p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-8">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-3xl font-bold text-gray-800">
            Darbuotojų Valdymas {(profile?.role === 'admin' || profile?.role === 'manager') && `(${filteredAndSortedEmployees.length})`}
          </CardTitle>
          <div className="flex items-center space-x-2">
            {canViewAsEmployee && adminViewingEmployeeId && (
              <Button variant="outline" onClick={handleClearViewAsEmployee}>
                <XCircle className="mr-2 h-4 w-4" /> Išeiti iš darbuotojo peržiūros
              </Button>
            )}
            <Dialog open={isFormDialogOpen} onOpenChange={setIsFormDialogOpen}>
              <DialogTrigger asChild>
                <Button onClick={handleOpenAddDialog}>
                  <PlusCircle className="mr-2 h-4 w-4" /> Pridėti darbuotoją
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[425px] max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>{editingEmployee ? 'Redaguoti darbuotoją' : 'Pridėti naują darbuotoją'}</DialogTitle>
                  <DialogDescription>
                    {editingEmployee ? 'Atnaujinkite darbuotojo informaciją.' : 'Užpildykite naujo darbuotojo duomenis.'}
                  </DialogDescription>
                </DialogHeader>
                <EmployeeForm
                  initialData={editingEmployee}
                  onSubmit={onFormSubmit}
                  onCancel={handleCloseFormDialog}
                  isNewEmployee={!editingEmployee}
                  currentUserRole={profile.role}
                  companies={companies}
                />
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-4 mb-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Ieškoti darbuotojų..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
            <div className="flex items-center space-x-2">
              <Checkbox
                id="show-no-hourly-rate"
                checked={showNoHourlyRateOnly}
                onCheckedChange={(checked: boolean) => setShowNoHourlyRateOnly(checked)}
              />
              <Label htmlFor="show-no-hourly-rate">Rodyti be valandinio įkainio</Label>
            </div>
            {/* NEW: Termination Filter */}
            <Select value={terminationFilter} onValueChange={(value: TerminationFilter) => setTerminationFilter(value)}>
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="Filtruoti pagal statusą" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Visi</SelectItem>
                <SelectItem value="working">Dirbantys</SelectItem>
                <SelectItem value="terminated">Atleisti</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {filteredAndSortedEmployees.length === 0 ? (
            <p className="text-gray-600 text-center py-8">Nėra registruotų darbuotojų, atitinkančių paieškos kriterijus.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Vardas Pavardė</TableHead>
                    <TableHead>El. paštas</TableHead>
                    <TableHead>Telefono numeris</TableHead>
                    <TableHead>Rolė</TableHead>
                    <TableHead>Pareigos</TableHead>
                    <TableHead>Įdarbinimo data</TableHead>
                    <TableHead>Atleidimo data</TableHead> {/* NEW: Termination Date Header */}
                    {profile.role !== 'admin' && <TableHead>Pridėjimo data</TableHead>}
                    <TableHead className="w-[250px] text-right">Veiksmai</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredAndSortedEmployees.map((employee) => {
                    console.log('Rendering employee:', employee);
                    console.log('Employee company details:', employee.company_details);
                    return (
                      <TableRow key={employee.id} className={!employee.has_hourly_rate ? 'bg-red-50/50' : ''}>
                        <TableCell className="font-medium">{employee.first_name} {employee.last_name}</TableCell>
                        <TableCell>{employee.email}</TableCell>
                        <TableCell>{employee.phone_number || '-'}</TableCell>
                        <TableCell className="capitalize">{getRoleDisplayName(employee.role)}</TableCell>
                        <TableCell>{employee.job_title || '-'}</TableCell>
                        <TableCell>{employee.start_date ? format(new Date(employee.start_date), 'yyyy-MM-dd') : '-'}</TableCell>
                        <TableCell>{employee.termination_date ? format(new Date(employee.termination_date), 'yyyy-MM-dd') : '-'}</TableCell> {/* NEW: Termination Date Cell */}
                        {profile.role !== 'admin' && <TableCell>{format(new Date(employee.created_at), 'yyyy-MM-dd HH:mm')}</TableCell>}
                        <TableCell className="text-right flex gap-2 justify-end">
                          {canViewAsEmployee && (
                            <Button variant="outline" size="sm" onClick={() => handleViewAsEmployee(employee.id)}>
                              <Eye className="h-4 w-4" />
                            </Button>
                          )}
                          {canManageSalaries && (
                            <Button variant="outline" size="sm" onClick={() => handleOpenSalaryDialog(employee)}>
                              <Euro className="h-4 w-4" />
                            </Button>
                          )}
                          <Button variant="outline" size="sm" onClick={() => handleOpenEditDialog(employee)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="outline" size="sm" onClick={() => handleViewProfileDetails(employee)}>
                            <Eye className="h-4 w-4" />
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button variant="destructive" size="sm">
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Ar tikrai norite ištrinti?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Šis veiksmas negali būti atšauktas. Tai visam laikui ištrins darbuotoją "{employee.first_name} {employee.last_name}" ir visus su juo susijusius duomenis.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogCancel>Atšaukti</AlertDialogCancel>
                                <AlertDialogAction onClick={() => handleDeleteEmployee(employee.id)}>
                                  Ištrinti
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {selectedEmployeeForSalary && (
        <Dialog open={isSalaryDialogOpen} onOpenChange={setIsSalaryDialogOpen}>
          <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Atlyginimų valdymas: {selectedEmployeeForSalary.first_name} {selectedEmployeeForSalary.last_name}</DialogTitle>
              <DialogDescription>
                Peržiūrėkite ir valdykite darbuotojo atlyginimų istoriją.
              </DialogDescription>
            </DialogHeader>
            <EmployeeSalaryManagement employee={selectedEmployeeForSalary} onClose={handleCloseSalaryDialog} />
          </DialogContent>
        </Dialog>
      )}

      <EmployeeProfileDetailsModal
        isOpen={isEmployeeProfileDetailsModalOpen}
        onClose={handleCloseProfileDetailsModal}
        employee={selectedEmployeeForProfileDetails}
        companies={companies}
      />
    </div>
  );
};

export default Employees;