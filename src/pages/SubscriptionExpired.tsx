import React from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { AlertCircle } from 'lucide-react';
import { Link } from 'react-router-dom';

const SubscriptionExpired: React.FC = () => {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <Card className="w-full max-w-md bg-white p-8 rounded-lg shadow-lg text-center">
        <CardHeader className="flex flex-col items-center">
          <AlertCircle className="h-16 w-16 text-red-500 mb-4" />
          <CardTitle className="text-3xl font-bold text-red-600 mb-2">Prenumerata pasibaigusi!</CardTitle>
          <CardDescription className="text-gray-600">
            Jūsų įmonės prenumerata pasibaigė. Norėdami toliau naudotis visomis funkcijomis,
            susisiekite su administratoriumi dėl prenumeratos atnaujinimo.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-gray-700 mb-4">
            Kol prenumerata nebus atnaujinta, prieiga prie kai kurių funkcijų yra apribota.
          </p>
          <Link to="/profile" className="text-blue-600 hover:underline font-medium">
            Peržiūrėti savo profilį
          </Link>
        </CardContent>
      </Card>
    </div>
  );
};

export default SubscriptionExpired;