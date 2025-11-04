import React, { useState } from 'react';
import Sidebar from './Sidebar';
import SubscriptionExpiredModal from './SubscriptionExpiredModal';
import { useSupabase } from './SessionContextProvider';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Menu } from 'lucide-react';

const DashboardLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { showSubscriptionExpiredModal, setShowSubscriptionExpiredModal } = useSupabase();
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop Sidebar */}
      <aside className="hidden md:block w-64 flex-shrink-0">
        <Sidebar />
      </aside>

      {/* Mobile Sidebar (Sheet) */}
      <div className="md:hidden">
        <Sheet open={isMobileSidebarOpen} onOpenChange={setIsMobileSidebarOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="fixed top-4 left-4 z-40">
              <Menu className="h-6 w-6" />
              <span className="sr-only">Atidaryti meniu</span>
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-64 p-0 overflow-y-auto"> {/* Pridėta overflow-y-auto */}
            <Sidebar onLinkClick={() => setIsMobileSidebarOpen(false)} />
          </SheetContent>
        </Sheet>
      </div>

      <main className="flex-1 p-4 sm:p-8">
        {children}
      </main>
      <SubscriptionExpiredModal
        isOpen={showSubscriptionExpiredModal}
        onClose={() => setShowSubscriptionExpiredModal(false)}
      />
    </div>
  );
};

export default DashboardLayout;