import React from 'react';
import { useSupabase } from '@/components/SessionContextProvider';
import { useQuery } from '@tanstack/react-query';
import { Company, CompanySubscription } from '@/types/supabase';
import { Loader2, Building, CheckCircle, AlertTriangle, XCircle, Eye } from 'lucide-react';
import { format, parseISO, isPast, differenceInDays, startOfDay } from 'date-fns';
import { lt } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
// Removed useNavigate import as it's no longer needed for navigation here
import { showError } from '@/utils/toast';

interface CompanyWithSubscriptionStatus extends Company {
  subscriptionStatus: 'active' | 'ending_soon' | 'expired' | 'none';
  daysRemaining: number | null;
  subscriptionEndDate: Date | null;
}

interface AdminCompanySubscriptionListProps {
  onSelectCompanyForSubscription: (companyId: string) => void;
}

const AdminCompanySubscriptionList: React.FC<AdminCompanySubscriptionListProps> = ({ onSelectCompanyForSubscription }) => {
  const { supabase, profile } = useSupabase();
  // Removed useNavigate as navigation is now handled by the parent component

  const { data: companiesWithStatus, isLoading, error } = useQuery<CompanyWithSubscriptionStatus[]>({
    queryKey: ['adminCompanyList'],
    queryFn: async () => {
      if (profile?.role !== 'admin') {
        showError('Jūs neturite leidimo peržiūrėti šio puslapio.');
        return [];
      }
      const { data: companiesData, error: companiesError } = await supabase
        .from('companies')
        .select('id, name, created_at, added_by_user_id, address, vat_code, company_code, workweek_type, daily_hours_norm, annual_leave_days_norm, work_hour_entry_mode, company_subscriptions(plan_name, activated_until)')
        .order('name', { ascending: true });

      if (companiesError) {
        throw companiesError;
      }

      const companies = companiesData || [];

      return companies.map(company => {
        const subscription = company.company_subscriptions?.[0] as CompanySubscription | undefined;
        let subscriptionStatus: CompanyWithSubscriptionStatus['subscriptionStatus'] = 'none';
        let daysRemaining: number | null = null;
        let subscriptionEndDate: Date | null = null;

        if (subscription?.activated_until) {
          subscriptionEndDate = parseISO(subscription.activated_until);
          daysRemaining = differenceInDays(subscriptionEndDate, startOfDay(new Date()));

          if (isPast(subscriptionEndDate)) {
            subscriptionStatus = 'expired';
          } else if (daysRemaining <= 5) {
            subscriptionStatus = 'ending_soon';
          } else {
            subscriptionStatus = 'active';
          }
        }

        return {
          ...company,
          subscriptionStatus,
          daysRemaining,
          subscriptionEndDate,
        } as CompanyWithSubscriptionStatus;
      });
    },
    enabled: profile?.role === 'admin',
  });

  const handleManageSubscriptionClick = (companyId: string) => {
    onSelectCompanyForSubscription(companyId);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-64px)]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunamos įmonių prenumeratos...</p>
      </div>
    );
  }

  if (error) {
    return (
      <Card className="p-6 bg-white rounded-lg shadow-md">
        <CardTitle className="text-3xl font-bold text-gray-800 mb-6">Įmonių Prenumeratos</CardTitle>
        <p className="text-red-500">Klaida įkeliant įmones: {error.message}</p>
      </Card>
    );
  }

  if (profile?.role !== 'admin') {
    return (
      <Card className="p-6 bg-white rounded-lg shadow-md">
        <CardTitle className="text-3xl font-bold text-gray-800 mb-6">Įmonių Prenumeratos</CardTitle>
        <p className="text-red-500">Jūs neturite pakankamai teisių peržiūrėti šį puslapį.</p>
      </Card>
    );
  }

  return (
    <Card className="p-6 space-y-8 max-w-6xl mx-auto">
      <CardHeader>
        <CardTitle className="text-3xl font-bold text-gray-800">Įmonių Prenumeratos</CardTitle>
        <CardDescription>Peržiūrėkite visų įmonių prenumeratos būseną ir valdykite jas.</CardDescription>
      </CardHeader>
      <CardContent>
        {companiesWithStatus?.length === 0 ? (
          <p className="text-gray-600 text-center py-8">Nėra registruotų įmonių.</p>
        ) : (
          <div className="overflow-x-auto"> {/* Added for horizontal scrolling */}
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Įmonės pavadinimas</TableHead>
                  <TableHead>Prenumeratos būsena</TableHead>
                  <TableHead>Galioja iki</TableHead>
                  <TableHead className="text-right">Veiksmai</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {companiesWithStatus?.map((company) => {
                  let statusIcon = <Building className="h-4 w-4 mr-2 text-gray-500" />;
                  let statusText = 'Nėra prenumeratos';
                  let statusClasses = 'text-muted-foreground';

                  if (company.subscriptionStatus === 'active') {
                    statusIcon = <CheckCircle className="h-4 w-4 mr-2 text-green-600" />;
                    statusText = `Aktyvi (liko ${company.daysRemaining} d.)`;
                    statusClasses = 'text-green-600';
                  } else if (company.subscriptionStatus === 'ending_soon') {
                    statusIcon = <AlertTriangle className="h-4 w-4 mr-2 text-yellow-600" />;
                    statusText = `Baigiasi (liko ${company.daysRemaining} d.)`;
                    statusClasses = 'text-yellow-600';
                  } else if (company.subscriptionStatus === 'expired') {
                    statusIcon = <XCircle className="h-4 w-4 mr-2 text-red-600" />;
                    statusText = `Pasibaigusi (${format(company.subscriptionEndDate!, 'yyyy-MM-dd', { locale: lt })})`;
                    statusClasses = 'text-red-600';
                  }

                  return (
                    <TableRow key={company.id}>
                      <TableCell className="font-medium">{company.name}</TableCell>
                      <TableCell>
                        <div className={cn("flex items-center", statusClasses)}>
                          {statusIcon}
                          <span>{statusText}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        {company.subscriptionEndDate ? format(company.subscriptionEndDate, 'yyyy-MM-dd', { locale: lt }) : '-'}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="outline" size="sm" onClick={() => handleManageSubscriptionClick(company.id)}>
                          <Eye className="h-4 w-4 mr-2" /> Valdyti prenumeratą
                        </Button>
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
  );
};

export default AdminCompanySubscriptionList;