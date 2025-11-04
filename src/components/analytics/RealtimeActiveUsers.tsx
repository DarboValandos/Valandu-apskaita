import React from 'react';
import { Card, CardTitle, CardDescription } from '@/components/ui/card';
import { Users } from 'lucide-react';
import { useSupabase } from '@/components/SessionContextProvider';

const RealtimeActiveUsers: React.FC = () => {
  const { realtimeActiveUsersCount } = useSupabase();

  return (
    <Card className="p-4">
      <CardTitle className="text-md font-semibold flex items-center">
        <Users className="h-5 w-5 mr-2 text-blue-600" /> Prisijungę vartotojai
      </CardTitle>
      <CardDescription className="text-3xl font-bold text-blue-800 mt-2">
        {realtimeActiveUsersCount}
      </CardDescription>
    </Card>
  );
};

export default RealtimeActiveUsers;