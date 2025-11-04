import { useEffect, useState } from 'react';
import { useSupabase } from '@/components/SessionContextProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { showError, showSuccess } from '@/utils/toast';
import { Loader2, PlusCircle, Trash2, Eye, XCircle } from 'lucide-react';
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
  DialogFooter,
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
import { Company as SupabaseCompanyType } from '@/types/supabase';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
// Removed Tabs, TabsContent, TabsList, TabsTrigger imports
// Removed SubscriptionManagement import

interface Company extends SupabaseCompanyType {
  addedByProfile: {
    first_name: string | null;
    last_name: string | null;
    email: string | null;
  } | null;
}

const addCompanySchema = z.object({
  name: z.string().min(1, "Įmonės pavadinimas yra privalomas."),
});

type AddCompanyFormValues = z.infer<typeof addCompanySchema>;

const CompanyManagement = () => {
  const { supabase, session, profile, adminViewingCompanyId, setAdminViewingCompanyId } = useSupabase();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  // Removed activeTab state

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    reset,
  } = useForm<AddCompanyFormValues>({
    resolver: zodResolver(addCompanySchema),
    defaultValues: {
      name: '',
    },
  });

  const fetchCompanies = async () => {
    setLoading(true);
    if (!profile) {
      setLoading(false);
      return;
    }

    const { data: companyData, error: companyError } = await supabase
      .from('companies')
      .select('id, name, created_at, added_by_user_id, address, vat_code, company_code, workweek_type, daily_hours_norm, annual_leave_days_norm, work_hour_entry_mode')
      .order('name', { ascending: true });

    if (companyError) {
      console.error('Error fetching companies:', companyError);
      showError(companyError);
      setLoading(false);
      return;
    }

    const companiesWithAddedBy = companyData || [];
    const userIds = [...new Set(companiesWithAddedBy.map(c => c.added_by_user_id).filter(Boolean))] as string[];

    let profilesMap = new Map<string, { first_name: string | null; last_name: string | null; email: string | null }>();
    if (userIds.length > 0) {
      const { data: profilesData, error: profilesError } = await supabase
        .from('profiles')
        .select('id, first_name, last_name, email')
        .in('id', userIds);

      if (profilesError) {
        console.error('Error fetching profiles for companies:', profilesError);
        showError('Nepavyko įkelti įmonių kūrėjų profilių.');
      } else {
        profilesData?.forEach(p => {
          profilesMap.set(p.id, { first_name: p.first_name, last_name: p.last_name, email: p.email });
        });
      }
    }

    const transformedData: Company[] = companiesWithAddedBy.map(item => ({
      ...item,
      addedByProfile: item.added_by_user_id ? profilesMap.get(item.added_by_user_id) || null : null
    }));
    setCompanies(transformedData);
    setLoading(false);
  };

  useEffect(() => {
    if (session && profile) {
      fetchCompanies();
    }
  }, [session, profile]);

  const onAddCompanySubmit = async (values: AddCompanyFormValues) => {
    if (!session?.user || profile?.role !== 'admin') {
      showError('Jūs neturite leidimo pridėti įmonių.');
      return;
    }

    const { data: existingCompany, error: companyCheckError } = await supabase
      .from('companies')
      .select('id')
      .ilike('name', values.name)
      .single();

    if (companyCheckError && companyCheckError.code !== 'PGRST116') {
      console.error('Klaida tikrinant įmonės pavadinimą:', companyCheckError);
      showError(companyCheckError);
      return;
    }

    if (existingCompany) {
      showError('Įmonė su tokiu pavadinimu jau egzistuoja.');
      return;
    }

    const { error } = await supabase
      .from('companies')
      .insert({ name: values.name, added_by_user_id: session.user.id });

    if (error) {
      console.error('Error adding company:', error);
      showError(error);
    } else {
      showSuccess('Įmonė sėkmingai pridėta!');
      reset();
      setIsAddDialogOpen(false);
      fetchCompanies();
    }
  };

  const handleDeleteCompany = async (companyId: string) => {
    if (!session?.user || profile?.role !== 'admin') {
      showError('Jūs neturite leidimo trinti įmonių.');
      return;
    }

    try {
      // 1. Fetch all profiles (employees and managers) associated with this company
      const { data: companyProfiles, error: profilesError } = await supabase
        .from('profiles')
        .select('id, email, role')
        .eq('company_id', companyId);

      if (profilesError) {
        console.error('Error fetching company profiles:', profilesError);
        throw new Error('Nepavyko gauti įmonės darbuotojų sąrašo.');
      }

      // 2. Delete each user from Supabase Auth using the Edge Function
      for (const empProfile of companyProfiles || []) {
        console.log(`Attempting to delete user ${empProfile.email} (ID: ${empProfile.id})`);
        const { data, error: edgeFunctionError } = await supabase.functions.invoke('delete-user', {
          body: JSON.stringify({ userId: empProfile.id }),
          headers: {
            Authorization: `Bearer ${session.access_token}`, // Pass admin's token for auth in edge function
          },
        });

        if (edgeFunctionError) {
          console.error(`Error invoking delete-user Edge Function for ${empProfile.id}:`, edgeFunctionError);
          showError(`Nepavyko ištrinti vartotojo ${empProfile.email}: ${edgeFunctionError.message}`);
          // Continue to try deleting other users and the company
        } else if (data && (data as any).error) {
          console.error(`Edge Function returned an error for ${empProfile.id}:`, (data as any).error);
          showError(`Nepavyko ištrinti vartotojo ${empProfile.email}: ${(data as any).error}`);
        } else {
          console.log(`User ${empProfile.email} (ID: ${empProfile.id}) deleted successfully.`);
        }
      }

      // 3. Delete the company itself. This will cascade delete projects, monthly_norms, company_subscriptions, subscription_orders.
      const { error: companyDeleteError } = await supabase
        .from('companies')
        .delete()
        .eq('id', companyId);

      if (companyDeleteError) {
        console.error('Error deleting company:', companyDeleteError);
        throw new Error('Nepavyko ištrinti įmonės.');
      }

      showSuccess('Įmonė ir visi susiję darbuotojai sėkmingai ištrinti!');
      fetchCompanies(); // Refresh the list of companies
    } catch (error) {
      console.error('Error in handleDeleteCompany:', error);
      showError(error);
    }
  };

  const handleSelectCompany = (companyId: string) => {
    setAdminViewingCompanyId(companyId);
    showSuccess(`Dabar peržiūrite įmonės "${companies.find(c => c.id === companyId)?.name}" duomenis.`);
  };

  const handleClearCompanySelection = () => {
    setAdminViewingCompanyId(null);
    showSuccess('Grįžote į savo administratoriaus rodinį.');
  };

  const canManageCompanies = profile?.role === 'admin';

  if (loading || !profile) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-64px)]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunamas įmonių sąrašas...</p>
      </div>
    );
  }

  if (!canManageCompanies) {
    return (
      <div className="p-6 bg-white rounded-lg shadow-md">
        <h2 className="text-3xl font-bold text-gray-800 mb-6">Įmonių Valdymas</h2>
        <p className="text-red-500">Jūs neturite pakankamai teisių peržiūrėti šį puslapį.</p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-8 max-w-4xl mx-auto">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-3xl font-bold text-gray-800">Įmonių Valdymas</CardTitle>
          <div className="flex items-center space-x-2">
            {adminViewingCompanyId && (
              <Button variant="outline" onClick={handleClearCompanySelection}>
                <XCircle className="mr-2 h-4 w-4" /> Grįžti į Admin rodinį
              </Button>
            )}
            <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
              <DialogTrigger asChild>
                <Button>
                  <PlusCircle className="mr-2 h-4 w-4" /> Pridėti įmonę
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[425px]">
                <DialogHeader>
                  <DialogTitle>Pridėti naują įmonę</DialogTitle>
                  <DialogDescription>
                    Įveskite naujos įmonės pavadinimą.
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSubmit(onAddCompanySubmit)} className="grid gap-4 py-4">
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label htmlFor="name" className="text-right">
                      Pavadinimas
                    </Label>
                    <Input
                      id="name"
                      placeholder="Įmonės pavadinimas"
                      {...register('name')}
                      className="col-span-3"
                    />
                  </div>
                  {errors.name && <p className="text-red-500 text-sm text-right col-span-4">{errors.name.message}</p>}
                  <DialogFooter>
                    <Button type="submit" disabled={isSubmitting}>
                      {isSubmitting ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        'Pridėti'
                      )}
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>
        <CardContent>
          <div className="mb-4">
            <Label htmlFor="select-company" className="text-gray-700">Peržiūrėti įmonę kaip vadovas:</Label>
            <Select value={adminViewingCompanyId || ''} onValueChange={handleSelectCompany}>
              <SelectTrigger id="select-company" className="w-full mt-1">
                <SelectValue placeholder="Pasirinkite įmonę peržiūrai" />
              </SelectTrigger>
              <SelectContent>
                {companies.map((company) => (
                  <SelectItem key={company.id} value={company.id}>
                    {company.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Removed Tabs component and its content */}
          {companies.length === 0 ? (
            <p className="text-gray-600 text-center py-8">Nėra registruotų įmonių.</p>
          ) : (
            <div className="overflow-x-auto"> {/* Added for horizontal scrolling */}
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Pavadinimas</TableHead>
                    <TableHead>ID</TableHead>
                    <TableHead>Pridėjimo data</TableHead>
                    <TableHead>Pridėjo</TableHead>
                    {canManageCompanies && <TableHead className="w-[150px] text-right">Veiksmai</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {companies.map((company) => (
                    <TableRow key={company.id}>
                      <TableCell className="font-medium">{company.name}</TableCell>
                      <TableCell className="text-muted-foreground text-sm">{company.id}</TableCell>
                      <TableCell>{format(new Date(company.created_at), 'yyyy-MM-dd HH:mm')}</TableCell>
                      <TableCell>
                        {company.addedByProfile?.first_name && company.addedByProfile?.last_name
                          ? `${company.addedByProfile.first_name} ${company.addedByProfile.last_name}`
                          : 'Nenurodyta'}
                        {company.addedByProfile?.email && (
                          <p className="text-xs text-muted-foreground">{company.addedByProfile.email}</p>
                        )}
                      </TableCell>
                      {canManageCompanies && (
                        <TableCell className="text-right flex gap-2 justify-end">
                          <Button variant="outline" size="sm" onClick={() => handleSelectCompany(company.id)}>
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
                                  Šis veiksmas negali būti atšauktas. Tai visam laikui ištrins įmonę "{company.name}" ir visus su ja susijusius duomenis.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Atšaukti</AlertDialogCancel>
                                <AlertDialogAction onClick={() => handleDeleteCompany(company.id)}>
                                  Ištrinti
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </TableCell>
                      )}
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

export default CompanyManagement;