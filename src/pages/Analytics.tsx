import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Loader2, BarChart2, Activity, Share2, Users, Bug, Globe, Trash2 } from 'lucide-react';
import { useSupabase } from '@/components/SessionContextProvider';
import UserLoginTracking from '@/components/analytics/UserLoginTracking';
import UserActivityAnalytics from '@/components/analytics/UserActivityAnalytics';
import UserAcquisitionSourceTracking from '@/components/analytics/UserAcquisitionSourceTracking';
import UserRetentionEngagement from '@/components/analytics/UserRetentionEngagement';
import ErrorPerformanceMonitoring from '@/components/analytics/ErrorPerformanceMonitoring';
import GeographicDemographicData from '@/components/analytics/GeographicDemographicData';
import RealtimeActiveUsers from '@/components/analytics/RealtimeActiveUsers';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { showError, showSuccess } from '@/utils/toast';

const Analytics: React.FC = () => {
  const { effectiveProfile, loading, supabase, session } = useSupabase();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('login-tracking');

  const deleteAllAnalyticsDataMutation = useMutation({
    mutationFn: async () => {
      if (!session?.user) {
        throw new Error('Vartotojas neprisijungęs.');
      }
      const { data, error: edgeFunctionError } = await supabase.functions.invoke('delete-analytics-data', {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (edgeFunctionError) {
        throw new Error(`Nepavyko ištrinti duomenų: ${edgeFunctionError.message}`);
      }
      if (data && (data as any).error) {
        throw new Error(`Nepavyko ištrinti duomenų: ${(data as any).error}`);
      }
      return data;
    },
    onSuccess: () => {
      showSuccess('Visi analitikos duomenys sėkmingai ištrinti!');
      // Invalidate all relevant queries to refetch empty data
      queryClient.invalidateQueries({ queryKey: ['userLogins'] });
      queryClient.invalidateQueries({ queryKey: ['userActivities'] });
      queryClient.invalidateQueries({ queryKey: ['userAcquisition'] });
      queryClient.invalidateQueries({ queryKey: ['userLoginsForRetention'] });
      queryClient.invalidateQueries({ queryKey: ['appErrors'] });
      queryClient.invalidateQueries({ queryKey: ['userLocations'] });
    },
    onError: (err) => {
      console.error('Error deleting analytics data:', err);
      showError(err);
    },
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-64px)]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunama analitikos informacija...</p>
      </div>
    );
  }

  if (effectiveProfile?.role !== 'admin') {
    return (
      <div className="p-6 bg-white rounded-lg shadow-md">
        <h2 className="text-3xl font-bold text-gray-800 mb-6">Analitika</h2>
        <p className="text-red-500">Jūs neturite pakankamai teisių peržiūrėti šį puslapį.</p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-8">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-3xl font-bold text-gray-800">Analitika</CardTitle>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive" disabled={deleteAllAnalyticsDataMutation.isPending}>
                {deleteAllAnalyticsDataMutation.isPending ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="mr-2 h-4 w-4" />
                )}
                Ištrinti visus duomenis
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Ar tikrai norite ištrinti visus analitikos duomenis?</AlertDialogTitle>
                <AlertDialogDescription>
                  Šis veiksmas negali būti atšauktas. Tai visam laikui ištrins visus vartotojų prisijungimų, veiklos, įsigijimo, klaidų ir geografinius duomenis.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Atšaukti</AlertDialogCancel>
                <AlertDialogAction onClick={() => deleteAllAnalyticsDataMutation.mutate()}>
                  Ištrinti
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            <RealtimeActiveUsers />
          </div>

          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="grid w-full grid-cols-2 md:grid-cols-3 lg:grid-cols-6 h-auto flex-wrap">
              <TabsTrigger value="login-tracking" className="flex items-center gap-2">
                <BarChart2 className="h-4 w-4" /> Prisijungimai
              </TabsTrigger>
              <TabsTrigger value="activity-analytics" className="flex items-center gap-2">
                <Activity className="h-4 w-4" /> Veikla
              </TabsTrigger>
              <TabsTrigger value="acquisition-tracking" className="flex items-center gap-2">
                <Share2 className="h-4 w-4" /> Įsigijimas
              </TabsTrigger>
              <TabsTrigger value="retention-engagement" className="flex items-center gap-2">
                <Users className="h-4 w-4" /> Išlaikymas
              </TabsTrigger>
              <TabsTrigger value="error-monitoring" className="flex items-center gap-2">
                <Bug className="h-4 w-4" /> Klaidos
              </TabsTrigger>
              <TabsTrigger value="geographic-data" className="flex items-center gap-2">
                <Globe className="h-4 w-4" /> Geografija
              </TabsTrigger>
            </TabsList>

            <div className="mt-6">
              <TabsContent value="login-tracking">
                <UserLoginTracking />
              </TabsContent>
              <TabsContent value="activity-analytics">
                <UserActivityAnalytics />
              </TabsContent>
              <TabsContent value="acquisition-tracking">
                <UserAcquisitionSourceTracking />
              </TabsContent>
              <TabsContent value="retention-engagement">
                <UserRetentionEngagement />
              </TabsContent>
              <TabsContent value="error-monitoring">
                <ErrorPerformanceMonitoring />
              </TabsContent>
              <TabsContent value="geographic-data">
                <GeographicDemographicData />
              </TabsContent>
            </div>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
};

export default Analytics;