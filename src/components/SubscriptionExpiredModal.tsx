import React from 'react';
import { Dialog, DialogDescription, DialogHeader, DialogTitle, DialogOverlay } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { AlertCircle } from 'lucide-react';
import { CustomDialogContent } from '@/components/CustomDialogContent';
import { useSupabase } from '@/components/SessionContextProvider';
import { useNavigate, useLocation } from 'react-router-dom';

interface SubscriptionExpiredModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SubscriptionExpiredModal: React.FC<SubscriptionExpiredModalProps> = ({ isOpen, onClose }) => {
  const { setHasDismissedSubscriptionModal } = useSupabase();
  const navigate = useNavigate();
  const location = useLocation();

  const handleCloseAndNavigate = () => {
    setHasDismissedSubscriptionModal(true); // Mark as dismissed for this inactive period
    onClose(); // Close the modal (sets showSubscriptionExpiredModal to false)

    // Navigate to /invoices-payments if not already there or on /profile
    if (location.pathname !== '/invoices-payments' && location.pathname !== '/profile') {
      navigate('/invoices-payments');
    }
    // If already on /invoices-payments or /profile, just close the modal and stay.
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogOverlay className="fixed inset-0 bg-black/20 backdrop-blur-sm z-40" />
      <CustomDialogContent className="fixed left-[50%] top-[50%] z-50 grid w-full max-w-md translate-x-[-50%] translate-y-[-50%] gap-4 border bg-background p-6 shadow-lg duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%] sm:rounded-lg text-center">
        <DialogHeader className="flex flex-col items-center">
          <AlertCircle className="h-16 w-16 text-red-500 mb-4" />
          <DialogTitle className="text-3xl font-bold text-red-600 mb-2">Prenumerata pasibaigusi!</DialogTitle>
          <DialogDescription className="text-gray-600">
            Jūsų įmonės prenumerata pasibaigė. Norėdami toliau naudotis visomis funkcijomis,
            susisiekite su administratoriumi dėl prenumeratos atnaujinimo.
          </DialogDescription>
        </DialogHeader>
        <div className="text-gray-700 mb-4">
          <p>Kol prenumerata nebus atnaujinta, prieiga prie kai kurių funkcijų yra apribota.</p>
        </div>
        <Button onClick={handleCloseAndNavigate} className="w-full bg-gray-800 hover:bg-gray-900 text-white">
          Uždaryti
        </Button>
      </CustomDialogContent>
    </Dialog>
  );
};

export default SubscriptionExpiredModal;