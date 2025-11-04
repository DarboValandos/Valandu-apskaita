import { useMutation, useQueryClient, UseMutationResult } from '@tanstack/react-query';
import { useSupabase } from '@/components/SessionContextProvider';
import { showError, showSuccess } from '@/utils/toast';
import { format } from 'date-fns';
import { lt } from 'date-fns/locale'; // Import lt locale
import { Profile } from '@/types/supabase';
import { Session } from '@supabase/supabase-js';

interface UseMonthlyWorkEntriesDeletionResult {
  deleteAllMonthlyWorkEntriesMutation: UseMutationResult<any, Error, void, unknown>;
  canDeleteAllMonthlyEntries: boolean;
}

export const useMonthlyWorkEntriesDeletion = (
  currentDate: Date,
  effectiveProfile: Profile | null,
  adminViewingCompanyId: string | null,
  effectiveCompanyId: string | null,
  session: Session | null
): UseMonthlyWorkEntriesDeletionResult => {
  const { supabase } = useSupabase();
  const queryClient = useQueryClient();

  const deleteAllMonthlyWorkEntriesMutation = useMutation<any, Error, void, unknown>({
    mutationFn: async () => {
      if (!session?.user) throw new Error('Vartotojas neprisijungęs.');

      const year = currentDate.getFullYear();
      const month = currentDate.getMonth() + 1; // 1-indexed month
      const companyIdToDelete = adminViewingCompanyId || effectiveCompanyId;

      if (!companyIdToDelete) {
        throw new Error('Nepasirinkta įmonė. Negalima ištrinti darbo įrašų.');
      }

      const { data, error: edgeFunctionError } = await supabase.functions.invoke('delete-monthly-work-entries', {
        body: JSON.stringify({
          companyId: companyIdToDelete,
          year,
          month,
        }),
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (edgeFunctionError) {
        throw new Error(`Nepavyko ištrinti duomenų: ${edgeFunctionError.message}`);
      }
      if (data && (data as any).error) {
        throw new Error(`Nepavyko ištrinti duomenų: ${(data as any).error}`);
      }
      return data;
    },
    onSuccess: () => {
      showSuccess(`Visi ${format(currentDate, 'yyyy LLLL', { locale: lt })} mėnesio darbo įrašai sėkmingai ištrinti!`);
      queryClient.invalidateQueries({ queryKey: ['workEntriesSidebar'] });
      queryClient.invalidateQueries({ queryKey: ['companyWorkEntries'] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      // A full refetch of initial data might be needed here, or a more granular update
    },
    onError: (err) => {
      console.error('Error deleting monthly work entries:', err);
      showError(err);
    },
  });

  // Only admin can delete all monthly entries, AND only if a specific company is selected
  const canDeleteAllMonthlyEntries = effectiveProfile?.role === 'admin' && !!adminViewingCompanyId;

  return {
    deleteAllMonthlyWorkEntriesMutation,
    canDeleteAllMonthlyEntries,
  };
};