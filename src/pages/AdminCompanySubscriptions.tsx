import React, { useState } from 'react';
import AdminCompanySubscriptionList from '@/components/AdminCompanySubscriptionList';
import SubscriptionManagement from '@/components/SubscriptionManagement'; // Importuojame SubscriptionManagement
import { Button } from '@/components/ui/button';
import { ArrowLeft } from 'lucide-react';

const AdminCompanySubscriptions: React.FC = () => {
  const [selectedCompanyIdForSubscription, setSelectedCompanyIdForSubscription] = useState<string | null>(null);

  const handleSelectCompanyForSubscription = (companyId: string) => {
    setSelectedCompanyIdForSubscription(companyId);
  };

  const handleBackToList = () => {
    setSelectedCompanyIdForSubscription(null);
  };

  return (
    <div className="p-6 space-y-8 max-w-6xl mx-auto">
      {selectedCompanyIdForSubscription ? (
        <>
          <Button variant="outline" onClick={handleBackToList} className="mb-4">
            <ArrowLeft className="mr-2 h-4 w-4" /> Grįžti į įmonių sąrašą
          </Button>
          <SubscriptionManagement companyId={selectedCompanyIdForSubscription} />
        </>
      ) : (
        <AdminCompanySubscriptionList onSelectCompanyForSubscription={handleSelectCompanyForSubscription} />
      )}
    </div>
  );
};

export default AdminCompanySubscriptions;