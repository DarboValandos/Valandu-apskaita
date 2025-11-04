import { useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useSupabase } from '@/components/SessionContextProvider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import LoginForm from '@/components/auth/LoginForm';
import CompanyRegistrationForm from '@/components/auth/CompanyRegistrationForm';
import EmployeeRegistrationForm from '@/components/auth/EmployeeRegistrationForm';
import { showError } from '@/utils/toast';
import { Company } from '@/types/supabase';

const Login = () => {
  const navigate = useNavigate();
  const { session, supabase } = useSupabase();
  const [activeTab, setActiveTab] = useState('login');
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loadingCompanies, setLoadingCompanies] = useState(true);

  const fetchCompanies = async () => {
    setLoadingCompanies(true);
    const { data, error } = await supabase
      .from('companies')
      .select('id, name, created_at, added_by_user_id, address, vat_code, company_code, workweek_type, daily_hours_norm, annual_leave_days_norm, work_hour_entry_mode')
      .order('name', { ascending: true });

    if (error) {
      console.error('Error fetching companies:', error);
      showError('Nepavyko įkelti įmonių sąrašo.');
    } else {
      const transformedData: Company[] = (data || []).map(item => ({
        id: item.id,
        name: item.name,
        created_at: item.created_at,
        added_by_user_id: item.added_by_user_id,
        address: item.address,
        vat_code: item.vat_code,
        company_code: item.company_code,
        workweek_type: item.workweek_type,
        daily_hours_norm: item.daily_hours_norm,
        annual_leave_days_norm: item.annual_leave_days_norm,
        work_hour_entry_mode: item.work_hour_entry_mode, // Include the new field
        addedByProfile: null, // This field is not directly from 'companies' table
      }));
      setCompanies(transformedData);
    }
    setLoadingCompanies(false);
  };

  useEffect(() => {
    console.log('Login component rendered. Session:', session?.user?.email);
    if (session) {
      console.log('Login useEffect: Session exists, navigating to /');
      navigate('/');
    } else {
      if (activeTab === 'employee-register' || activeTab === 'company-register') {
        fetchCompanies();
      }
    }
  }, [session, navigate, activeTab]);

  const handleRegistrationSuccess = () => {
    setActiveTab('login');
    fetchCompanies();
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <Card className="w-full max-w-md bg-white p-8 rounded-lg shadow-lg">
        <CardHeader className="text-center">
          <CardTitle className="text-3xl font-bold text-blue-600 mb-2">Valandų Apskaita</CardTitle>
          <CardDescription className="text-gray-600">Prisijunkite arba susikurkite paskyrą</CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="login">Prisijungti</TabsTrigger>
              <TabsTrigger value="company-register">Įmonėms</TabsTrigger>
              <TabsTrigger value="employee-register">Darbuotojams</TabsTrigger>
            </TabsList>
            <TabsContent value="login" className="mt-6">
              <LoginForm />
              <p className="mt-4 text-center text-sm text-gray-600">
                Neturite paskyros? <span className="text-blue-600 cursor-pointer hover:underline" onClick={() => setActiveTab('company-register')}>Registruokitės kaip įmonė</span> arba <span className="text-blue-600 cursor-pointer hover:underline" onClick={() => setActiveTab('employee-register')}>kaip darbuotojas</span>.
              </p>
            </TabsContent>
            <TabsContent value="company-register" className="mt-6">
              <CompanyRegistrationForm onRegistrationSuccess={handleRegistrationSuccess} />
              <p className="mt-4 text-center text-sm text-gray-600">
                Jau turite paskyrą? <span className="text-blue-600 cursor-pointer hover:underline" onClick={() => setActiveTab('login')}>Prisijunkite</span>.
              </p>
            </TabsContent>
            <TabsContent value="employee-register" className="mt-6">
              <EmployeeRegistrationForm
                companies={companies}
                loadingCompanies={loadingCompanies}
                onRegistrationSuccess={handleRegistrationSuccess}
              />
              <p className="mt-4 text-center text-sm text-gray-600">
                Jau turite paskyrą? <span className="text-blue-600 cursor-pointer hover:underline" onClick={() => setActiveTab('login')}>Prisijunkite</span>.
              </p>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
};

export default Login;