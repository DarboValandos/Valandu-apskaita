import { useCallback, useMemo } from 'react';
import { useMutation, useQueryClient, UseMutationResult } from '@tanstack/react-query';
import { useSupabase } from '@/components/SessionContextProvider';
import { showError, showSuccess } from '@/utils/toast';
import { format, isSameDay, parseISO, endOfMonth } from 'date-fns';
import { WorkEntry, Project, Profile } from '@/types/supabase';
import { WorkEntryFormValues } from '@/components/WorkEntryForm';

interface UseWorkEntryMutationsResult {
  saveWorkEntryMutation: UseMutationResult<
    WorkEntry[],
    Error,
    { entriesToSave: { values: WorkEntryFormValues; date: Date }[]; userId: string },
    { previousWorkEntriesSidebar: WorkEntry[] | undefined; previousCompanyWorkEntries: WorkEntry[] | undefined; previousProjects: Project[] | undefined; }
  >;
  deleteWorkEntryMutation: UseMutationResult<
    void,
    Error,
    string,
    { previousWorkEntriesSidebar: WorkEntry[] | undefined; previousCompanyWorkEntries: WorkEntry[] | undefined; previousProjects: Project[] | undefined; deletedEntry: WorkEntry | undefined; }
  >;
  handleSaveEntry: (entriesToSave: { values: WorkEntryFormValues; date: Date }[], userId: string) => Promise<void>;
  handleDeleteEntry: (entryId: string) => Promise<void>;
}

export const useWorkEntryMutations = (
  currentDate: Date,
  allEmployees: Profile[],
  projects: Project[],
  setWorkEntries: React.Dispatch<React.SetStateAction<WorkEntry[]>>
): UseWorkEntryMutationsResult => {
  const { supabase, session, effectiveUserId, effectiveCompanyId } = useSupabase();
  const queryClient = useQueryClient();

  const employeeIds = useMemo(() => allEmployees.map(emp => emp.id), [allEmployees]);

  const saveWorkEntryMutation = useMutation<
    WorkEntry[],
    Error,
    { entriesToSave: { values: WorkEntryFormValues; date: Date }[]; userId: string },
    { previousWorkEntriesSidebar: WorkEntry[] | undefined; previousCompanyWorkEntries: WorkEntry[] | undefined; previousProjects: Project[] | undefined; }
  >({
    mutationFn: async ({ entriesToSave, userId }: { entriesToSave: { values: WorkEntryFormValues; date: Date }[]; userId: string }) => {
      if (!session?.user) throw new Error('User not authenticated.');

      const results: WorkEntry[] = [];
      for (const { values, date } of entriesToSave) {
        const formattedDate = format(date, 'yyyy-MM-dd');

        const { data: existingEntry, error: fetchError } = await supabase
          .from('work_entries')
          .select('id')
          .eq('user_id', userId)
          .eq('date', formattedDate)
          .single();

        if (fetchError && fetchError.code !== 'PGRST116') {
          throw fetchError;
        }

        let response;
        const basePayload = {
          entry_type: values.entry_type,
          hours: values.entry_type === 'hours' ? values.hours : null,
          project_id: values.project_id,
          description: values.description,
          entry_mode_at_creation: values.entry_mode_at_creation || 'half_hour_precision',
          start_time: values.start_time || null,
          end_time: values.end_time || null,
          break_time: values.break_time || null,
        };

        if (existingEntry) {
          response = await supabase
            .from('work_entries')
            .update({
              ...basePayload,
              updated_at: new Date().toISOString(),
            })
            .eq('id', existingEntry.id)
            .select('*, projects(name)')
            .single();
        } else {
          response = await supabase
            .from('work_entries')
            .insert({
              ...basePayload,
              user_id: userId,
              date: formattedDate,
              created_by_user_id: session.user.id,
            })
            .select('*, projects(name)')
            .single();
        }

        if (response.error) throw response.error;
        results.push(response.data);
      }
      return results;
    },
    onMutate: async ({ entriesToSave, userId }) => {
      await queryClient.cancelQueries({ queryKey: ['workEntriesSidebar', effectiveUserId, format(new Date(), 'yyyy-MM')] });
      await queryClient.cancelQueries({ queryKey: ['companyWorkEntries', effectiveUserId, effectiveCompanyId, format(currentDate, 'yyyy-MM'), format(endOfMonth(currentDate), 'yyyy-MM-dd'), employeeIds] });
      await queryClient.cancelQueries({ queryKey: ['projects', effectiveCompanyId] });
      if (entriesToSave.some(entry => entry.values.project_id)) {
        entriesToSave.forEach(entry => {
          if (entry.values.project_id) {
            queryClient.cancelQueries({ queryKey: ['projectWorkEntriesHistorical', entry.values.project_id] });
          }
        });
      }


      const previousWorkEntriesSidebar = queryClient.getQueryData<WorkEntry[]>(['workEntriesSidebar', effectiveUserId, format(new Date(), 'yyyy-MM')]);
      const previousCompanyWorkEntries = queryClient.getQueryData<WorkEntry[]>(['companyWorkEntries', effectiveUserId, effectiveCompanyId, format(currentDate, 'yyyy-MM'), format(endOfMonth(currentDate), 'yyyy-MM-dd'), employeeIds]);
      const previousProjects = queryClient.getQueryData<Project[]>(['projects', effectiveCompanyId]);

      setWorkEntries(old => {
        let updatedEntries = [...old];
        entriesToSave.forEach(({ values, date }) => {
          const formattedDate = format(date, 'yyyy-MM-dd');
          const existingIndex = updatedEntries.findIndex(entry => entry.user_id === userId && isSameDay(parseISO(entry.date), date));

          const newEntry: WorkEntry = {
            id: 'temp-id-' + Math.random(),
            user_id: userId,
            project_id: values.project_id,
            date: formattedDate,
            hours: values.entry_type === 'hours' ? values.hours : null,
            entry_type: values.entry_type,
            description: values.description,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            created_by_user_id: session?.user?.id || '',
            approved: false,
            paid_leave: false,
            entry_mode_at_creation: values.entry_mode_at_creation || 'half_hour_precision',
            start_time: values.start_time || null,
            end_time: values.end_time || null,
            break_time: values.break_time || null,
            projects: projects.find(p => p.id === values.project_id) ? { name: projects.find(p => p.id === values.project_id)?.name || '' } : null,
          };

          if (existingIndex !== -1) {
            updatedEntries[existingIndex] = { ...updatedEntries[existingIndex], ...newEntry };
          } else {
            updatedEntries.push(newEntry);
          }
        });
        return updatedEntries;
      });

      return { previousWorkEntriesSidebar, previousCompanyWorkEntries, previousProjects };
    },
    onSuccess: (newlySavedEntries) => {
      showSuccess('Įrašas(-ai) sėkmingai išsaugotas(-i)!');
      queryClient.invalidateQueries({ queryKey: ['workEntriesSidebar', effectiveUserId, format(new Date(), 'yyyy-MM')] });
      queryClient.invalidateQueries({ queryKey: ['companyWorkEntries', effectiveUserId, effectiveCompanyId, format(currentDate, 'yyyy-MM'), format(endOfMonth(currentDate), 'yyyy-MM-dd'), employeeIds] });
      queryClient.invalidateQueries({ queryKey: ['projects', effectiveCompanyId] });
      newlySavedEntries.forEach(entry => {
        if (entry.project_id) {
          queryClient.invalidateQueries({ queryKey: ['projectWorkEntriesHistorical', entry.project_id] });
        }
      });
      
      setWorkEntries(old => {
        let updatedEntries = [...old];
        newlySavedEntries.forEach(savedEntry => {
          const index = updatedEntries.findIndex(e => e.user_id === savedEntry.user_id && isSameDay(parseISO(e.date), parseISO(savedEntry.date)));
          if (index !== -1) {
            updatedEntries[index] = savedEntry;
          } else {
            updatedEntries.push(savedEntry);
          }
        });
        return updatedEntries;
      });
    },
    onError: (err, _variables, context) => {
      showError(err);
      if (context?.previousWorkEntriesSidebar) {
        queryClient.setQueryData(['workEntriesSidebar', effectiveUserId, format(new Date(), 'yyyy-MM')], context.previousWorkEntriesSidebar);
      }
      if (context?.previousCompanyWorkEntries) {
        queryClient.setQueryData(['companyWorkEntries', effectiveUserId, effectiveCompanyId, format(currentDate, 'yyyy-MM'), format(endOfMonth(currentDate), 'yyyy-MM-dd'), employeeIds], context.previousCompanyWorkEntries);
      }
      if (context?.previousProjects) {
        queryClient.setQueryData(['projects', effectiveCompanyId], context.previousProjects);
      }
      setWorkEntries(old => {
        if (context?.previousCompanyWorkEntries) {
          return context.previousCompanyWorkEntries;
        }
        return old;
      });
    },
  });

  const deleteWorkEntryMutation = useMutation<
    void,
    Error,
    string,
    { previousWorkEntriesSidebar: WorkEntry[] | undefined; previousCompanyWorkEntries: WorkEntry[] | undefined; previousProjects: Project[] | undefined; deletedEntry: WorkEntry | undefined; }
  >({
    mutationFn: async (entryId: string) => {
      const { error } = await supabase
        .from('work_entries')
        .delete()
        .eq('id', entryId);
      if (error) throw error;
    },
    onMutate: async (entryId) => {
      await queryClient.cancelQueries({ queryKey: ['workEntriesSidebar', effectiveUserId, format(new Date(), 'yyyy-MM')] });
      await queryClient.cancelQueries({ queryKey: ['companyWorkEntries', effectiveUserId, effectiveCompanyId, format(currentDate, 'yyyy-MM'), format(endOfMonth(currentDate), 'yyyy-MM-dd'), employeeIds] });
      await queryClient.cancelQueries({ queryKey: ['projects', effectiveCompanyId] });

      const previousWorkEntriesSidebar = queryClient.getQueryData<WorkEntry[]>(['workEntriesSidebar', effectiveUserId, format(new Date(), 'yyyy-MM')]);
      const previousCompanyWorkEntries = queryClient.getQueryData<WorkEntry[]>(['companyWorkEntries', effectiveUserId, effectiveCompanyId, format(currentDate, 'yyyy-MM'), format(endOfMonth(currentDate), 'yyyy-MM-dd'), employeeIds]);
      const previousProjects = queryClient.getQueryData<Project[]>(['projects', effectiveCompanyId]);

      let deletedEntry: WorkEntry | undefined;
      setWorkEntries(old => {
          const entry = old.find(e => e.id === entryId);
          if (entry) {
              deletedEntry = entry;
          }
          return old.filter(entry => entry.id !== entryId);
      });

      return { previousWorkEntriesSidebar, previousCompanyWorkEntries, previousProjects, deletedEntry };
    },
    onSuccess: (_data, _variables, context) => {
      showSuccess('Įrašas sėkmingai ištrintas!');
      queryClient.invalidateQueries({ queryKey: ['workEntriesSidebar', effectiveUserId, format(new Date(), 'yyyy-MM')] });
      queryClient.invalidateQueries({ queryKey: ['companyWorkEntries', effectiveUserId, effectiveCompanyId, format(currentDate, 'yyyy-MM'), format(endOfMonth(currentDate), 'yyyy-MM-dd'), employeeIds] });
      queryClient.invalidateQueries({ queryKey: ['projects', effectiveCompanyId] });
      if (context?.deletedEntry?.project_id) {
          queryClient.invalidateQueries({ queryKey: ['projectWorkEntriesHistorical', context.deletedEntry.project_id] });
      }
    },
    onError: (err, _variables, context) => {
      showError(err);
      if (context?.previousWorkEntriesSidebar) {
          queryClient.setQueryData(['workEntriesSidebar', effectiveUserId, format(new Date(), 'yyyy-MM')], context.previousWorkEntriesSidebar);
      }
      if (context?.previousCompanyWorkEntries) {
          queryClient.setQueryData(['companyWorkEntries', effectiveUserId, effectiveCompanyId, format(currentDate, 'yyyy-MM'), format(endOfMonth(currentDate), 'yyyy-MM-dd'), employeeIds], context.previousCompanyWorkEntries);
      }
      if (context?.previousProjects) {
          queryClient.setQueryData(['projects', effectiveCompanyId], context.previousProjects);
      }
      if (context?.deletedEntry) {
          setWorkEntries(old => [...old, context.deletedEntry!]);
      }
    },
  });

  const handleSaveEntry = useCallback(async (entriesToSave: { values: WorkEntryFormValues; date: Date }[], userId: string) => {
    await saveWorkEntryMutation.mutateAsync({ entriesToSave, userId });
  }, [saveWorkEntryMutation]);

  const handleDeleteEntry = useCallback(async (entryId: string) => {
    await deleteWorkEntryMutation.mutateAsync(entryId);
  }, [deleteWorkEntryMutation]);

  return {
    saveWorkEntryMutation,
    deleteWorkEntryMutation,
    handleSaveEntry,
    handleDeleteEntry,
  };
};