import React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import SimpleLoginForm from '@/components/auth/SimpleLoginForm';

const SimpleLogin: React.FC = () => {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <Card className="w-full max-w-md bg-white p-8 rounded-lg shadow-lg">
        <CardHeader className="text-center">
          <CardTitle className="text-3xl font-bold text-blue-600 mb-2">Prisijungti</CardTitle>
          <CardDescription className="text-gray-600">Įveskite savo prisijungimo duomenis</CardDescription>
        </CardHeader>
        <CardContent>
          <SimpleLoginForm />
        </CardContent>
      </Card>
    </div>
  );
};

export default SimpleLogin;