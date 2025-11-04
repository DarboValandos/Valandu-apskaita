import { useEffect, useState } from 'react';
import { useSupabase } from '@/components/SessionContextProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { showError, showSuccess } from '@/utils/toast';
import { Loader2, PlusCircle, Trash2, Pencil, Search } from 'lucide-react';
import { format } from 'date-fns';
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
import { Profile as SupabaseProfileType, Company } from '@/types/supabase';
import EmployeeForm, { EmployeeFormValues } from '@/components/EmployeeForm';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface Manager extends SupabaseProfileType {
  company_details?: { name: string } | null;
}

const Managers = () => {
  const { supabase, session, profile, effectiveCompanyId, setAdminViewingCompanyId } = useSupabase();
  const [managers, setManagers] = useState<Manager[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [isFormDialogOpen, setIsFormDialogOpen] = useState(false);
  const [editingManager, setEditingManager] = useState<Manager | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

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

  const fetchManagers = async () => {
    setLoading(true);
    if (!profile || profile.role !== 'admin') {
      setManagers([]);
      setLoading(false);
      return;
    }

    let query = supabase
      .from('profiles')
      .select('id, first_name, last_name, email, role, company_id, job_title, created_at, avatar_url, start_date, phone_number, annual_leave_days, remaining_leave_days, individual_weekly_hours_norm, manager_approval_status, approved_by_manager, companies(name)')
      .eq('role', 'manager')
      .order('last_name', { ascending: true });

    if (effectiveCompanyId) {
      query = query.eq('company_id', effectiveCompanyId);
    }

    const { data, error } = await query;

    if (error) {
      console.error('Error fetching managers:', error);
      showError('Nepavyko įkelti vadovų sąrašo.');
    } else {
      setManagers(data as Manager[] || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (session && profile?.role === 'admin') {
      fetchManagers();
      fetchCompanies();
    }
  }, [session, profile, effectiveCompanyId, supabase]);

  const handleOpenAddDialog = () => {
    setEditingManager(null);
    setIsFormDialogOpen(true);
  };

  const handleOpenEditDialog = (manager: Manager) => {
    setEditingManager(manager);
    setIsFormDialogOpen(true);
  };

  const handleCloseFormDialog = () => {
    setIsFormDialogOpen(false);
    setEditingManager(null);
  };

  const onFormSubmit = async (values: EmployeeFormValues) => {
    if (!session?.user || profile?.role !== 'admin') {
      showError('Jūs neturite leidimo atlikti šio veiksmo.');
      return;
    }

    let targetCompanyId: string | null = values.company_id || null;

    try {
      if (editingManager) {
        const { password, confirmPassword, start_date, ...profileUpdates } = values;

        const { error: updateProfileError } = await supabase
          .from('profiles')
          .update({
            first_name: profileUpdates.first_name,
            last_name: profileUpdates.last_name,
            role: profileUpdates.role,
            job_title: profileUpdates.job_title,
            phone_number: profileUpdates.phone_number,
            start_date: start_date ? format(start_date, 'yyyy-MM-dd') : null,
            updated_at: new Date().toISOString(),
            company_id: targetCompanyId,
          })
          .eq('id', editingManager.id);

        if (updateProfileError) {
          console.error('Error updating manager profile:', updateProfileError);
          showError(updateProfileError);
          return;
        }

        if (profileUpdates.email !== editingManager.email) {
          const { error: updateEmailError } = await supabase.auth.admin.updateUserById(editingManager.id, {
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
              userId: editingManager.id,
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

        showSuccess('Vadovo duomenys sėkmingai atnaujinti!');
      } else { // Creating a new manager
        if (!targetCompanyId) {
          showError('Privaloma pasirinkti įmonę naujam vadovui.');
          return;
        }
        if (!values.password) {
          showError('Slaptažodis yra privalomas naujam vadovui.');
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
        };

        const { data, error: edgeFunctionError } = await supabase.functions.invoke('create-employee-account', {
          body: JSON.stringify({
            email: values.email,
            password: values.password,
            user_metadata: userMetadata,
          }),
        });

        if (edgeFunctionError) {
          console.error('Error invoking create-employee-account Edge Function:', edgeFunctionError);
          showError(`Nepavyko pridėti vadovo: ${edgeFunctionError.message}`);
          return;
        } else if (data && (data as any).error) {
          console.error('Edge Function returned an error:', (data as any).error);
          showError(`Nepavyko pridėti vadovo: ${(data as any).error}`);
          return;
        }
        showSuccess('Vadovas sėkmingai pridėtas!');
      }
    } catch (error) {
      console.error('Form submission error:', error);
      showError(`Įvyko klaida: ${(error as Error).message}`);
    } finally {
      handleCloseFormDialog();
      fetchManagers();
    }
  };

  const handleDeleteManager = async (managerId: string) => {
    if (!session?.user || profile?.role !== 'admin') {
      showError('Jūs neturite leidimo trinti vadovų.');
      return;
    }

    const { data, error: edgeFunctionError } = await supabase.functions.invoke('delete-user', {
      body: JSON.stringify({ userId: managerId }),
    });

    if (edgeFunctionError) {
      console.error('Error invoking delete-user Edge Function:', edgeFunctionError);
      showError(`Nepavyko ištrinti vadovo: ${edgeFunctionError.message}`);
    } else if (data && (data as any).error) {
      console.error('Edge Function returned an error:', (data as any).error);
      showError(`Nepavyko ištrinti vadovo: ${(data as any).error}`);
    } else {
      showSuccess('Vadovas sėkmingai ištrintas!');
      fetchManagers();
    }
  };

  const handleSelectCompanyFilter = (companyId: string) => {
    setAdminViewingCompanyId(companyId === 'all' ? null : companyId);
  };

  const filteredManagers = managers.filter(manager =>
    (manager.first_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
     manager.last_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
     manager.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
     manager.job_title?.toLowerCase().includes(searchTerm.toLowerCase()) ||
     manager.phone_number?.toLowerCase().includes(searchTerm.toLowerCase()) ||
     manager.company_details?.name?.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  if (loading || !profile || profile.role !== 'admin') {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-64px)]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunamas vadovų sąrašas...</p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-8 max-w-6xl mx-auto">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-3xl font-bold text-gray-800">Vadovų Valdymas</CardTitle>
          <Dialog open={isFormDialogOpen} onOpenChange={setIsFormDialogOpen}>
            <DialogTrigger asChild>
              <Button onClick={handleOpenAddDialog}>
                <PlusCircle className="mr-2 h-4 w-4" /> Pridėti vadovą
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[425px] max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>{editingManager ? 'Redaguoti vadovą' : 'Pridėti naują vadovą'}</DialogTitle>
                <DialogDescription>
                  {editingManager ? 'Atnaujinkite vadovo informaciją.' : 'Užpildykite naujo vadovo duomenis.'}
                </DialogDescription>
              </DialogHeader>
              <EmployeeForm
                initialData={editingManager}
                onSubmit={onFormSubmit}
                onCancel={handleCloseFormDialog}
                isNewEmployee={!editingManager}
                currentUserRole={profile.role}
                companies={companies}
              />
            </DialogContent>
          </Dialog>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row gap-4 mb-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Ieškoti vadovų..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
            <div className="flex-1">
              <Select value={effectiveCompanyId || 'all'} onValueChange={handleSelectCompanyFilter}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Filtruoti pagal įmonę" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Visos įmonės</SelectItem>
                  {companies.map((company) => (
                    <SelectItem key={company.id} value={company.id}>
                      {company.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {filteredManagers.length === 0 ? (
            <p className="text-gray-600 text-center py-8">Nėra registruotų vadovų, atitinkančių paieškos kriterijus.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Vardas Pavardė</TableHead>
                    <TableHead>El. paštas</TableHead>
                    <TableHead>Telefono numeris</TableHead>
                    <TableHead>Įmonė</TableHead>
                    <TableHead>Pareigos</TableHead>
                    <TableHead>Įdarbinimo data</TableHead>
                    <TableHead className="w-[150px] text-right">Veiksmai</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredManagers.map((manager) => (
                    <TableRow key={manager.id}>
                      <TableCell className="font-medium">{manager.first_name} {manager.last_name}</TableCell>
                      <TableCell>{manager.email}</TableCell>
                      <TableCell>{manager.phone_number || '-'}</TableCell>
                      <TableCell>{manager.company_details?.name || 'Nenurodyta'}</TableCell>
                      <TableCell>{manager.job_title || '-'}</TableCell>
                      <TableCell>{manager.start_date ? format(new Date(manager.start_date), 'yyyy-MM-dd') : '-'}</TableCell>
                      <TableCell className="text-right flex gap-2 justify-end">
                        <Button variant="outline" size="sm" onClick={() => handleOpenEditDialog(manager)}>
                          <Pencil className="h-4 w-4" />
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
                                Šis veiksmas negali būti atšauktas. Tai visam laikui ištrins vadovą "{manager.first_name} {manager.last_name}" ir visus su juo susijusius duomenis.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Atšaukti</AlertDialogCancel>
                              <AlertDialogAction onClick={() => handleDeleteManager(manager.id)}>
                                Ištrinti
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default Managers;