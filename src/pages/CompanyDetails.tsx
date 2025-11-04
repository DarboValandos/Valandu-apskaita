import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import CompanyDetailsForm from '@/components/CompanyDetailsForm';
import { useSupabase } from '@/components/SessionContextProvider';
import { Loader2 } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Company } from '@/types/supabase';
import { showError } from '@/utils/toast';

const CompanyDetails = () => {
  const { supabase, profile, effectiveProfile, loading } = useSupabase();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(null);
  const [loadingCompanies, setLoadingCompanies] = useState(true);

  const fetchCompanies = async () => {
    setLoadingCompanies(true);
    const { data, error } = await supabase
      .from('companies')
      .select('id, name, created_at, added_by_user_id, address, vat_code, company_code, workweek_type, daily_hours_norm, annual_leave_days_norm')
      .order('name', { ascending: true });

    if (error) {
      console.error('Error fetching companies for admin:', error);
      showError('Nepavyko įkelti įmonių sąrašo.');
    } else {
      setCompanies(data as Company[] || []);
      // If no company is selected yet, and there are companies, select the first one
      if (!selectedCompanyId && data && data.length > 0) {
        setSelectedCompanyId(data[0].id);
      }
    }
    setLoadingCompanies(false);
  };

  useEffect(() => {
    if (profile?.role === 'admin') {
      fetchCompanies();
    } else if (profile?.role === 'manager' && profile.company_id) {
      setSelectedCompanyId(profile.company_id);
      setLoadingCompanies(false); // Not fetching all companies for manager
    } else {
      setLoadingCompanies(false);
    }
  }, [profile, selectedCompanyId, supabase]); // Added selectedCompanyId and supabase to dependencies

  if (loading || loadingCompanies) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-64px)]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunama įmonės rekvizitų informacija...</p>
      </div>
    );
  }

  const canAccessCompanyDetails = effectiveProfile && (effectiveProfile.role === 'admin' || effectiveProfile.role === 'manager');

  if (!canAccessCompanyDetails) {
    return (
      <div className="p-6 bg-white rounded-lg shadow-md">
        <h2 className="text-3xl font-bold text-gray-800 mb-6">Įmonės Rekvizitai</h2>
        <p className="text-red-500">Jūs neturite pakankamai teisių peržiūrėti šį puslapį.</p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-8 max-w-2xl mx-auto">
      <Card>
        <CardHeader>
          <CardTitle className="text-3xl font-bold text-gray-800">Įmonės Rekvizitai</CardTitle>
          <CardDescription>
            Čia galite peržiūrėti ir atnaujinti savo įmonės rekvizitus, kurie bus naudojami sąskaitoms faktūroms.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {profile?.role === 'admin' && (
            <div className="mb-6">
              <Label htmlFor="company-select" className="text-gray-700">Pasirinkite įmonę:</Label>
              <Select value={selectedCompanyId || ''} onValueChange={setSelectedCompanyId}>
                <SelectTrigger id="company-select" className="w-full mt-1">
                  <SelectValue placeholder="Pasirinkite įmonę" />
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
          )}

          {selectedCompanyId ? (
            <CompanyDetailsForm companyId={selectedCompanyId} />
          ) : (
            <p className="text-gray-600 text-center py-8">
              {profile?.role === 'admin' ? 'Pasirinkite įmonę, kad pamatytumėte jos rekvizitus.' : 'Jūsų profilis nėra priskirtas jokiai įmonei. Susisiekite su administratoriumi.'}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default CompanyDetails;