import React from 'react';
import NewSubscriptionOrderForm from '@/components/NewSubscriptionOrderForm';
import { Card } from '@/components/ui/card';

const NewSubscriptionOrder: React.FC = () => {
  return (
    <div className="p-6 space-y-8 max-w-4xl mx-auto">
      <Card className="p-0 border-none shadow-none">
        <NewSubscriptionOrderForm />
      </Card>
    </div>
  );
};

export default NewSubscriptionOrder;