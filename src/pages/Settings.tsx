import MonthlyNormsManagement from '@/components/MonthlyNormsManagement';
import CompanyWorkHourSettings from '@/components/CompanyWorkHourSettings'; // NEW: Import the new component
import { useSupabase } from '@/components/SessionContextProvider';
import { Loader2 } from 'lucide-react';

const Settings = () => {
  const { effectiveProfile, loading } = useSupabase();

  if (loading || !effectiveProfile) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-64px)]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunama nustatymų informacija...</p>
      </div>
    );
  }

  const canAccessSettings = effectiveProfile && (effectiveProfile.role === 'admin' || effectiveProfile.role === 'manager');

  if (!canAccessSettings) {
    return (
      <div className="p-6 bg-white rounded-lg shadow-md">
        <h2 className="text-3xl font-bold text-gray-800 mb-6">Nustatymai</h2>
        <p className="text-red-500">Jūs neturite pakankamai teisių peržiūrėti šį puslapį.</p>
      </div>
    );
  }

  return (
    <div className="p-6 bg-white rounded-lg shadow-md space-y-8">
      <h2 className="text-3xl font-bold text-gray-800 mb-6">Nustatymai</h2>
      <p className="text-gray-600">Čia galėsite konfigūruoti programos nustatymus.</p>
      
      <MonthlyNormsManagement />
      <CompanyWorkHourSettings /> {/* NEW: Add the new component here */}

      {/* Čia bus įdėta nustatymų forma */}
    </div>
  );
};

export default Settings;