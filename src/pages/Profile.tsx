import { useEffect, useState, useCallback } from 'react';
import { useSupabase } from '@/components/SessionContextProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { showSuccess, showError } from '@/utils/toast';
import { format, parseISO } from 'date-fns';
import { User, Pencil, Save, XCircle, Loader2, CalendarIcon } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { getRoleDisplayName, cn } from '@/lib/utils';
import { Profile as SupabaseProfileType, WorkEntry, Company } from '@/types/supabase';
import EmployeeLeaveDetails from '@/components/EmployeeLeaveDetails';
import { useQuery } from '@tanstack/react-query';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { lt } from 'date-fns/locale';

const passwordSchema = z.object({
  password: z.string().min(6, "Slaptažodis turi būti bent 6 simbolių ilgio."),
  confirmPassword: z.string(),
}).refine((data: { password?: string; confirmPassword?: string }) => data.password === data.confirmPassword, {
  message: "Slaptažodžiai nesutampa.",
  path: ["confirmPassword"],
});

type PasswordFormValues = z.infer<typeof passwordSchema>;

const profileUpdateSchema = z.object({
  first_name: z.string().min(1, "Vardas yra privalomas."),
  last_name: z.string().min(1, "Pavardė yra privaloma."),
  phone_number: z.string().min(1, "Telefono numeris yra privalomas."),
  termination_date: z.date().nullable().optional(), // NEW: Atleidimo data
});

type ProfileUpdateFormValues = z.infer<typeof profileUpdateSchema>;

const Profile = () => {
  const { session, supabase, profile: loggedInUserProfile, effectiveProfile, refreshProfile, effectiveCompanyId } = useSupabase();
  const [profileData, setProfileData] = useState<SupabaseProfileType | null>(null);
  const [isEditingProfile, setIsEditingProfile] = useState(false);

  const {
    register: registerPassword,
    handleSubmit: handleSubmitPassword,
    formState: { errors: passwordErrors, isSubmitting: isSubmittingPassword },
    reset: resetPassword,
  } = useForm<PasswordFormValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: {
      password: '',
      confirmPassword: '',
    },
  });

  const {
    register: registerProfile,
    handleSubmit: handleSubmitProfile,
    formState: { errors: profileErrors, isSubmitting: isSubmittingProfile },
    reset: resetProfile,
    setValue: setProfileValue,
    watch,
  } = useForm<ProfileUpdateFormValues>({
    resolver: zodResolver(profileUpdateSchema),
    defaultValues: {
      first_name: '',
      last_name: '',
      phone_number: '',
      termination_date: null, // NEW: Default to null
    },
  });

  const watchedTerminationDate = watch('termination_date'); // NEW: Watch termination date

  // Fetch work entries for the effective profile
  const { data: employeeWorkEntries = [], isLoading: isLoadingWorkEntries, refetch: refetchWorkEntries } = useQuery<WorkEntry[]>({
    queryKey: ['employeeWorkEntries', effectiveProfile?.id],
    queryFn: async () => {
      if (!effectiveProfile?.id) return [];
      const { data, error } = await supabase
        .from('work_entries')
        .select('*')
        .eq('user_id', effectiveProfile.id)
        .order('date', { ascending: true });
      if (error) throw error;
      return data || [];
    },
    enabled: !!effectiveProfile?.id && effectiveProfile?.role === 'employee',
  });

  // Fetch company details for the effective profile's company
  const { data: employeeCompany, isLoading: isLoadingCompany, refetch: refetchCompany } = useQuery<Company | null>({
    queryKey: ['employeeCompany', effectiveCompanyId],
    queryFn: async (): Promise<Company | null> => {
      if (!effectiveCompanyId) return null;
      const { data, error } = await supabase
        .from('companies')
        .select('id, name, created_at, added_by_user_id, address, vat_code, company_code, workweek_type, daily_hours_norm, annual_leave_days_norm, work_hour_entry_mode')
        .eq('id', effectiveCompanyId)
        .single();
      if (error && error.code !== 'PGRST116') throw error;
      return data || null;
    },
    enabled: !!effectiveCompanyId && effectiveProfile?.role === 'employee',
  });

  useEffect(() => {
    // Always display the effectiveProfile, but only allow editing if it's the loggedInUserProfile
    if (effectiveProfile) {
      setProfileData(effectiveProfile);
      // Only set form values for editing if it's the logged-in user's profile
      // OR if admin is viewing a manager's profile
      if (loggedInUserProfile?.id === effectiveProfile.id || (loggedInUserProfile?.role === 'admin' && effectiveProfile.role === 'manager')) {
        setProfileValue('first_name', effectiveProfile.first_name || '');
        setProfileValue('last_name', effectiveProfile.last_name || '');
        setProfileValue('phone_number', effectiveProfile.phone_number || '');
        setProfileValue('termination_date', effectiveProfile.termination_date ? parseISO(effectiveProfile.termination_date) : null); // NEW: Initialize termination date
      } else {
        // If viewing another employee's profile, reset form and disable editing
        resetProfile();
        setIsEditingProfile(false);
      }
    } else {
      setProfileData(null);
    }
  }, [effectiveProfile, loggedInUserProfile, setProfileValue, resetProfile]);

  const onPasswordSubmit = async (values: PasswordFormValues) => {
    if (!session?.user || !effectiveProfile) {
      showError('Vartotojas neprisijungęs arba profilis neįkeltas.');
      return;
    }

    let targetUserId = session.user.id; // Default to current user
    let isUpdatingOwnPassword = true;

    // If admin is viewing a manager's profile, target the manager's ID
    if (loggedInUserProfile?.role === 'admin' && effectiveProfile.role === 'manager' && effectiveProfile.id) {
      targetUserId = effectiveProfile.id;
      isUpdatingOwnPassword = false;
    }

    if (isUpdatingOwnPassword) {
      // Existing logic for updating own password
      const { error } = await supabase.auth.updateUser({
        password: values.password,
      });
      if (error) {
        console.error('Slaptažodžio keitimo klaida:', error);
        showError(error);
      } else {
        showSuccess('Slaptažodis sėkmingai pakeistas!');
        resetPassword();
      }
    } else {
      // Logic for admin updating manager's password via Edge Function
      const { data, error: edgeFunctionError } = await supabase.functions.invoke('update-employee-password', {
        body: JSON.stringify({
          userId: targetUserId,
          newPassword: values.password,
        }),
      });

      if (edgeFunctionError) {
        console.error('Error invoking update-employee-password Edge Function:', edgeFunctionError);
        showError(`Nepavyko atnaujinti slaptažodžio: ${edgeFunctionError.message}`);
      } else if (data && (data as any).error) {
        console.error('Edge Function returned an error:', (data as any).error);
        showError(`Nepavyko atnaujinti slaptažodžio: ${(data as any).error}`);
      } else {
        showSuccess('Slaptažodis sėkmingai pakeistas!');
        resetPassword();
      }
    }
  };

  const onProfileUpdateSubmit = async (values: ProfileUpdateFormValues) => {
    if (!session?.user || !loggedInUserProfile || !profileData) {
      showError('Jūs neturite leidimo redaguoti šio profilio.');
      return;
    }

    let targetProfileId = loggedInUserProfile.id; // Default to current user's profile

    // If admin is viewing a manager's profile, target the manager's profile ID
    if (loggedInUserProfile.role === 'admin' && effectiveProfile?.role === 'manager' && effectiveProfile.id) {
      targetProfileId = effectiveProfile.id;
    }

    const { error } = await supabase
      .from('profiles')
      .update({
        first_name: values.first_name,
        last_name: values.last_name,
        phone_number: values.phone_number,
        termination_date: values.termination_date ? format(values.termination_date, 'yyyy-MM-dd') : null, // NEW: Add termination_date
        updated_at: new Date().toISOString(),
      })
      .eq('id', targetProfileId); // Use targetProfileId here

    if (error) {
      console.error('Profilio atnaujinimo klaida:', error);
      showError(error);
    } else {
      showSuccess('Profilio duomenys sėkmingai atnaujinti!');
      setIsEditingProfile(false);
      await refreshProfile(); // Refresh the profile data in context
    }
  };

  const getDisplayName = (profileToDisplay: SupabaseProfileType | null) => {
    if (profileToDisplay?.first_name && profileToDisplay?.last_name) {
      return `${profileToDisplay.first_name} ${profileToDisplay.last_name}`;
    }
    if (profileToDisplay?.first_name) {
      return profileToDisplay.first_name;
    }
    return profileToDisplay?.email || session?.user?.email || 'Vartotojas';
  };

  const createdAt = session?.user?.created_at ? format(new Date(session.user.created_at), 'yyyy-MM-dd HH:mm') : 'Nenurodyta';

  // Only allow editing if the effectiveProfile is the logged-in user's profile
  // OR if the logged-in user is an admin and the effectiveProfile is a manager
  const canEdit = loggedInUserProfile?.id === effectiveProfile?.id || (loggedInUserProfile?.role === 'admin' && effectiveProfile?.role === 'manager');

  // Allow employee to edit termination date, and admin can edit any termination date
  const canEditTerminationDate = (loggedInUserProfile?.role === 'employee' && loggedInUserProfile?.id === effectiveProfile?.id) || loggedInUserProfile?.role === 'admin';

  const isLoadingProfileData = !profileData || isLoadingWorkEntries || isLoadingCompany;

  const refreshEmployeeLeaveData = useCallback(async () => {
    await refreshProfile(); // Refresh the main profile data
    await refetchWorkEntries(); // Refetch work entries
    await refetchCompany(); // Refetch company data
  }, [refreshProfile, refetchWorkEntries, refetchCompany]);

  if (isLoadingProfileData) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-64px)]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunama profilio informacija...</p>
          </div>
    );
  }

  return (
    <div className="p-6 space-y-8 max-w-2xl mx-auto">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-3xl font-bold text-gray-800">Mano Profilis</CardTitle>
          {!isEditingProfile && canEdit && (
            <Button variant="outline" onClick={() => setIsEditingProfile(true)}>
              <Pencil className="mr-2 h-4 w-4" /> Redaguoti
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center space-x-4">
            <Avatar className="h-16 w-16">
              <AvatarImage src={profileData?.avatar_url || undefined} alt={getDisplayName(profileData)} />
              <AvatarFallback>
                <User className="h-8 w-8" />
              </AvatarFallback>
            </Avatar>
            <div>
              {isEditingProfile && canEdit ? (
                <form onSubmit={handleSubmitProfile(onProfileUpdateSubmit)} className="space-y-2">
                  <div>
                    <Label htmlFor="edit-first-name" className="sr-only">Vardas</Label>
                    <Input
                      id="edit-first-name"
                      placeholder="Vardas"
                      {...registerProfile('first_name')}
                      className="text-xl font-semibold text-gray-900"
                      disabled={isSubmittingProfile}
                    />
                    {profileErrors.first_name && <p className="text-red-500 text-sm mt-1">{profileErrors.first_name.message}</p>}
                  </div>
                  <div>
                    <Label htmlFor="edit-last-name" className="sr-only">Pavardė</Label>
                    <Input
                      id="edit-last-name"
                      placeholder="Pavardė"
                      {...registerProfile('last_name')}
                      className="text-xl font-semibold text-gray-900"
                      disabled={isSubmittingProfile}
                    />
                    {profileErrors.last_name && <p className="text-red-500 text-sm mt-1">{profileErrors.last_name.message}</p>}
                  </div>
                  <div>
                    <Label htmlFor="edit-phone-number" className="sr-only">Telefono numeris</Label>
                    <Input
                      id="edit-phone-number"
                      placeholder="Telefono numeris"
                      {...registerProfile('phone_number')}
                      className="text-xl font-semibold text-gray-900"
                      disabled={isSubmittingProfile}
                    />
                    {profileErrors.phone_number && <p className="text-red-500 text-sm mt-1">{profileErrors.phone_number.message}</p>}
                  </div>
                  {/* Conditional rendering for Termination Date Field */}
                  {canEditTerminationDate && loggedInUserProfile?.role !== 'manager' && (
                    <div>
                      <Label htmlFor="edit-termination-date">Atleidimo data (neprivaloma)</Label>
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button
                            variant={"outline"}
                            className={cn(
                              "w-full justify-start text-left font-normal mt-1",
                              !watchedTerminationDate && "text-muted-foreground"
                            )}
                            disabled={isSubmittingProfile}
                          >
                            <CalendarIcon className="mr-2 h-4 w-4" />
                            {watchedTerminationDate ? format(watchedTerminationDate, "yyyy-MM-dd", { locale: lt }) : <span>Pasirinkite datą</span>}
                            {watchedTerminationDate && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="ml-2 h-auto p-1"
                                onClick={() => setProfileValue('termination_date', null)}
                                disabled={isSubmittingProfile}
                              >
                                <XCircle className="h-4 w-4 text-muted-foreground" />
                                <span className="sr-only">Išvalyti datą</span>
                              </Button>
                            )}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0">
                          <Calendar
                            mode="single"
                            selected={watchedTerminationDate || undefined}
                            onSelect={(date) => setProfileValue('termination_date', date)}
                            initialFocus
                            locale={lt}
                          />
                        </PopoverContent>
                      </Popover>
                      {profileErrors.termination_date && <p className="text-red-500 text-sm mt-1">{profileErrors.termination_date.message}</p>}
                    </div>
                  )}
                  <div className="flex space-x-2">
                    <Button type="submit" size="sm" disabled={isSubmittingProfile}>
                      {isSubmittingProfile ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                      Išsaugoti
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => { setIsEditingProfile(false); resetProfile(); }} disabled={isSubmittingProfile}>
                      <XCircle className="mr-2 h-4 w-4" /> Atšaukti
                    </Button>
                  </div>
                </form>
              ) : (
                <>
                  <p className="text-xl font-semibold text-gray-900">{getDisplayName(profileData)}</p>
                  <p className="text-sm text-muted-foreground capitalize">Vaidmuo: {getRoleDisplayName(profileData?.role)}</p>
                  {profileData?.company_details?.name && (
                    <p className="text-sm text-muted-foreground">Įmonė: {profileData.company_details.name}</p>
                  )}
                  <p className="text-sm text-muted-foreground">Tel. nr.: {profileData?.phone_number || 'Nenurodyta'}</p>
                  {profileData?.termination_date && (
                    <p className="text-sm text-muted-foreground">Atleidimo data: {format(parseISO(profileData.termination_date), 'yyyy-MM-dd', { locale: lt })}</p>
                  )}
                </>
              )}
            </div>
          </div>
          {!isEditingProfile && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label className="text-gray-700">El. paštas:</Label>
                <p className="text-gray-900 font-medium">{profileData?.email || session?.user?.email}</p>
              </div>
              <div>
                <Label className="text-gray-700">Paskyros sukūrimo data:</Label>
                <p className="text-gray-900 font-medium">{createdAt}</p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {canEdit && ( // Only show password change if canEdit is true
        <Card>
          <CardHeader>
            <CardTitle className="text-2xl font-bold text-gray-800">Pakeisti slaptažodį</CardTitle>
            <CardDescription>Įveskite naują slaptažodį, kad atnaujintumėte savo paskyros saugumą.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmitPassword(onPasswordSubmit)} className="space-y-4">
              <div>
                <Label htmlFor="password">Naujas slaptažodis</Label>
                <Input
                  id="password"
                  type="password"
                  {...registerPassword('password')}
                  className="mt-1"
                />
                {passwordErrors.password && <p className="text-red-500 text-sm mt-1">{passwordErrors.password.message}</p>}
              </div>
              <div>
                <Label htmlFor="confirmPassword">Patvirtinti naują slaptažodį</Label>
                <Input
                  id="confirmPassword"
                  type="password"
                  {...registerPassword('confirmPassword')}
                  className="mt-1"
                />
                {passwordErrors.confirmPassword && <p className="text-red-500 text-sm mt-1">{passwordErrors.confirmPassword.message}</p>}
              </div>
              <Button type="submit" disabled={isSubmittingPassword}>
                {isSubmittingPassword ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Pakeisti slaptažodį'}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {effectiveProfile?.role === 'employee' && profileData && (
        <EmployeeLeaveDetails
          employee={profileData}
          company={employeeCompany ?? null}
          workEntries={employeeWorkEntries}
          onProfileUpdate={refreshEmployeeLeaveData}
        />
      )}
    </div>
  );
};

export default Profile;