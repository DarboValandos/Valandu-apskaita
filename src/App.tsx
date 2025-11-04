import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useNavigate, useLocation } from "react-router-dom";
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";
import Login from "./pages/Login";
import SimpleLogin from "./pages/SimpleLogin"; // NEW: Import SimpleLogin
import { SessionContextProvider, useSupabase } from "./components/SessionContextProvider";
import React, { useEffect } from "react";
import DashboardLayout from "./components/DashboardLayout";
import Statistics from "./pages/Statistics";
import WorkHours from "./pages/WorkHours";
import Employees from "./pages/Employees";
import Settings from "./pages/Settings";
import Profile from "./pages/Profile";
import CompanyManagement from "./pages/CompanyManagement";
import InvoicesPayments from "./pages/InvoicesPayments";
import AdminCompanySubscriptions from "./pages/AdminCompanySubscriptions";
import NewSubscriptionOrder from "./pages/NewSubscriptionOrder";
import Orders from "./pages/Orders";
import Managers from "./pages/Managers";
import ProjectManagement from "./pages/ProjectManagement";
import Analytics from "./pages/Analytics";
import EmployeeAnalytics from "./pages/EmployeeAnalytics";
import YearlyOverview from "./pages/YearlyOverview";

const queryClient = new QueryClient();

const AuthWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { session, profile, isSubscriptionActive, effectiveProfile, loading, subscriptionLoading, setShowSubscriptionExpiredModal, hasDismissedSubscriptionModal, setHasDismissedSubscriptionModal } = useSupabase();
  const navigate = useNavigate();
  const location = useLocation();

  const restrictedManagerPaths = ['/statistics', '/work-hours', '/employees', '/settings', '/project-management', '/employee-analytics', '/yearly-overview'];

  useEffect(() => {
    console.log('AuthWrapper Effect:', {
      session: session?.user?.email,
      profileRole: profile?.role,
      effectiveProfileRole: effectiveProfile?.role,
      isSubscriptionActive,
      pathname: location.pathname,
      loading,
      subscriptionLoading,
      hasDismissedSubscriptionModal
    });

    if (loading || subscriptionLoading) {
      // Still loading session or subscription data, do nothing yet
      return;
    }

    // If no session and not on login page or simple login page, redirect to login
    if (!session && location.pathname !== '/login' && location.pathname !== '/simple-login') {
      console.log('AuthWrapper: No session, redirecting to /login');
      navigate('/login');
      return;
    }

    // If session exists and profile is loaded
    if (session && effectiveProfile) {
      // If on login page, simple login page or root, redirect based on role
      if (location.pathname === '/login' || location.pathname === '/simple-login' || location.pathname === '/') {
        console.log('AuthWrapper: Session and effective profile loaded, on login/simple-login/root. Redirecting based on role:', effectiveProfile.role);
        if (effectiveProfile.role === 'admin' || effectiveProfile.role === 'employee') {
          navigate('/work-hours');
        } else if (effectiveProfile.role === 'manager') {
          navigate('/statistics');
        }
        return;
      }

      // Handle manager subscription restrictions
      if (effectiveProfile.role === 'manager' && !isSubscriptionActive) {
        // Show modal only if it hasn't been dismissed for this inactive period
        if (!hasDismissedSubscriptionModal) {
          setShowSubscriptionExpiredModal(true);
        }

        // If they are on a restricted path, navigate to /invoices-payments
        if (restrictedManagerPaths.includes(location.pathname)) {
          console.log('AuthWrapper: Manager with inactive subscription trying to access restricted page, navigating to /invoices-payments');
          navigate('/invoices-payments');
          return;
        }
        // If they are on /invoices-payments or /profile, they are allowed to stay.
        // No explicit navigation needed here.
      } else if (effectiveProfile.role === 'manager' && isSubscriptionActive) {
        // If manager's subscription becomes active, hide the modal and reset dismissal status
        setShowSubscriptionExpiredModal(false);
        setHasDismissedSubscriptionModal(false); // Reset dismissal when subscription is active
      }
    }
  }, [session, profile, effectiveProfile, isSubscriptionActive, loading, subscriptionLoading, navigate, location.pathname, setShowSubscriptionExpiredModal, hasDismissedSubscriptionModal, setHasDismissedSubscriptionModal]);

  return <>{children}</>;
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Sonner />
      <BrowserRouter>
        <SessionContextProvider>
          <AuthWrapper>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route path="/simple-login" element={<SimpleLogin />} /> {/* NEW: Simple Login Route */}
              <Route path="/" element={<DashboardLayout><Index /></DashboardLayout>} />
              <Route path="/statistics" element={<DashboardLayout><Statistics /></DashboardLayout>} />
              <Route path="/work-hours" element={<DashboardLayout><WorkHours /></DashboardLayout>} />
              <Route path="/employees" element={<DashboardLayout><Employees /></DashboardLayout>} />
              <Route path="/project-management" element={<DashboardLayout><ProjectManagement /></DashboardLayout>} />
              <Route path="/employee-analytics" element={<DashboardLayout><EmployeeAnalytics /></DashboardLayout>} />
              <Route path="/yearly-overview" element={<DashboardLayout><YearlyOverview /></DashboardLayout>} />
              <Route path="/settings" element={<DashboardLayout><Settings /></DashboardLayout>} />
              <Route path="/profile" element={<DashboardLayout><Profile /></DashboardLayout>} />
              <Route path="/company-management" element={<DashboardLayout><CompanyManagement /></DashboardLayout>} />
              <Route path="/invoices-payments" element={<DashboardLayout><InvoicesPayments /></DashboardLayout>} />
              <Route path="/admin-subscriptions" element={<DashboardLayout><AdminCompanySubscriptions /></DashboardLayout>} />
              <Route path="/new-subscription-order" element={<DashboardLayout><NewSubscriptionOrder /></DashboardLayout>} />
              <Route path="/orders" element={<DashboardLayout><Orders /></DashboardLayout>} />
              <Route path="/managers" element={<DashboardLayout><Managers /></DashboardLayout>} />
              <Route path="/analytics" element={<DashboardLayout><Analytics /></DashboardLayout>} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </AuthWrapper>
        </SessionContextProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;