import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { useSupabase } from '@/components/SessionContextProvider';
import { Loader2, Eye, Save, Trash2 } from 'lucide-react';
import { SubscriptionOrder } from '@/types/supabase';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { format, parseISO, addMonths, addDays, isPast } from 'date-fns';
import { lt } from 'date-fns/locale';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { showError, showSuccess } from '@/utils/toast';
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';


const Orders: React.FC = () => {
  const { effectiveProfile, loading, supabase } = useSupabase();
  const queryClient = useQueryClient();
  const [isViewDetailsDialogOpen, setIsViewDetailsDialogOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<SubscriptionOrder | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [newStatus, setNewStatus] = useState<'pending' | 'approved' | 'rejected'>('pending');


  const { data: orders, isLoading, error } = useQuery<SubscriptionOrder[]>({
    queryKey: ['subscriptionOrders'],
    queryFn: async () => {
      if (effectiveProfile?.role !== 'admin') {
        return [];
      }
      const { data, error } = await supabase
        .from('subscription_orders')
        .select('*, companies(name), profiles(first_name, last_name, email)')
        .order('order_date', { ascending: false });

      if (error) {
        throw error;
      }
      return data as SubscriptionOrder[] || [];
    },
    enabled: effectiveProfile?.role === 'admin',
  });

  useEffect(() => {
    if (selectedOrder) {
      setNewStatus(selectedOrder.status);
    }
  }, [selectedOrder]);

  const handleViewDetails = (order: SubscriptionOrder) => {
    setSelectedOrder(order);
    setIsViewDetailsDialogOpen(true);
  };

  // Helper function to apply subscription changes
  const handleApplySubscription = async (order: SubscriptionOrder) => {
    if (!order.company_id) {
      throw new Error('Trūksta įmonės ID, negalima patvirtinti užsakymo.');
    }

    // Check for existing subscription
    const { data: existingSubscription, error: fetchSubscriptionError } = await supabase
      .from('company_subscriptions')
      .select('id, activated_until')
      .eq('company_id', order.company_id)
      .single();

    if (fetchSubscriptionError && fetchSubscriptionError.code !== 'PGRST116') {
      throw fetchSubscriptionError;
    }

    // Calculate new activated_until date based on existing subscription
    let baseDate = new Date(); // Default to today
    if (existingSubscription && !isPast(parseISO(existingSubscription.activated_until))) {
      // If existing subscription is active, add to its end date
      baseDate = parseISO(existingSubscription.activated_until);
    }

    let newActivatedUntil: Date;
    if (order.plan_name === 'Trial') {
      newActivatedUntil = addDays(baseDate, 30);
    } else { // Standard plan
      newActivatedUntil = addMonths(baseDate, order.quantity_months);
    }
    const formattedNewDate = format(newActivatedUntil, 'yyyy-MM-dd');

    // Update or insert company subscription
    if (existingSubscription) {
      const { error: updateSubscriptionError } = await supabase
        .from('company_subscriptions')
        .update({
          plan_name: order.plan_name,
          activated_until: formattedNewDate,
        })
        .eq('id', existingSubscription.id);
      if (updateSubscriptionError) throw updateSubscriptionError;
    } else {
      const { error: insertSubscriptionError } = await supabase
        .from('company_subscriptions')
        .insert({
          company_id: order.company_id,
          plan_name: order.plan_name,
          activated_until: formattedNewDate,
        });
      if (insertSubscriptionError) throw insertSubscriptionError;
    }
    queryClient.invalidateQueries({ queryKey: ['companySubscription', order.company_id] }); // Invalidate company subscription cache
  };

  // Helper function to revert subscription changes
  const handleRevertSubscription = async (order: SubscriptionOrder) => {
    if (!order.company_id) {
      throw new Error('Trūksta įmonės ID, negalima atšaukti prenumeratos.');
    }

    const { data: currentSubscription, error: fetchSubscriptionError } = await supabase
      .from('company_subscriptions')
      .select('id, activated_until')
      .eq('company_id', order.company_id)
      .single();

    if (fetchSubscriptionError && fetchSubscriptionError.code !== 'PGRST116') {
      throw fetchSubscriptionError;
    }

    if (currentSubscription) {
      let newActivatedUntil: Date;
      const currentActivatedUntil = parseISO(currentSubscription.activated_until);

      if (order.plan_name === 'Trial') {
        newActivatedUntil = addDays(currentActivatedUntil, -30);
      } else {
        newActivatedUntil = addMonths(currentActivatedUntil, -order.quantity_months);
      }

      const formattedNewDate = format(newActivatedUntil, 'yyyy-MM-dd');

      const { error: updateSubscriptionError } = await supabase
        .from('company_subscriptions')
        .update({ activated_until: formattedNewDate })
        .eq('id', currentSubscription.id);

      if (updateSubscriptionError) throw updateSubscriptionError;
    } else {
      console.warn('No active subscription found to revert for company:', order.company_id);
    }
    queryClient.invalidateQueries({ queryKey: ['companySubscription', order.company_id] });
  };

  const handleUpdateStatus = async (orderId: string, status: 'pending' | 'approved' | 'rejected') => {
    setIsUpdatingStatus(true);
    try {
      // Fetch the original order to check its status before update
      const { data: originalOrderData, error: fetchOriginalError } = await supabase
        .from('subscription_orders')
        .select('*, companies(name), profiles(first_name, last_name, email)')
        .eq('id', orderId)
        .single();

      if (fetchOriginalError) {
        throw new Error('Nepavyko gauti originalaus užsakymo statuso.');
      }

      const originalOrder: SubscriptionOrder = originalOrderData as SubscriptionOrder; // Explicitly cast

      const oldStatus = originalOrder.status;

      // Handle subscription changes based on status transition
      if (oldStatus === 'approved' && status !== 'approved') {
        // Reverting from approved to pending or rejected
        await handleRevertSubscription(originalOrder);
        showSuccess(`Prenumerata įmonei ${originalOrder.companies?.name || originalOrder.company_id} sėkmingai sumažinta dėl užsakymo #${originalOrder.id.substring(0, 8)} statuso pakeitimo į ${status === 'pending' ? 'Laukiama' : 'Atmesta'}.`);
      } else if (oldStatus !== 'approved' && status === 'approved') {
        // Transitioning to approved
        await handleApplySubscription(originalOrder);
        showSuccess(`Užsakymas #${originalOrder.id.substring(0, 8)} sėkmingai patvirtintas ir prenumerata atnaujinta!`);
      }

      // Update the order status in the database
      const { error: updateOrderError } = await supabase
        .from('subscription_orders')
        .update({ status })
        .eq('id', orderId);

      if (updateOrderError) {
        throw updateOrderError;
      }

      queryClient.invalidateQueries({ queryKey: ['subscriptionOrders'] });
      if (selectedOrder?.id === orderId) {
        setSelectedOrder(prev => prev ? { ...prev, status } : null);
      }
    } catch (error) {
      console.error('Error updating order status:', error);
      showError(`Nepavyko atnaujinti užsakymo statuso: ${(error as Error).message}`);
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const deleteOrderMutation = useMutation({
    mutationFn: async (orderId: string) => {
      const { error } = await supabase
        .from('subscription_orders')
        .delete()
        .eq('id', orderId);
      if (error) throw error;
      return orderId;
    },
    onSuccess: (deletedOrderId) => {
      showSuccess(`Užsakymas #${deletedOrderId.substring(0, 8)} sėkmingai ištrintas!`);
      queryClient.invalidateQueries({ queryKey: ['subscriptionOrders'] });
    },
    onError: (err) => {
      console.error('Error deleting order:', err);
      showError(`Nepavyko ištrinti užsakymo: ${(err as Error).message}`);
    },
  });

  const handleDeleteOrder = async (orderId: string) => {
    await deleteOrderMutation.mutateAsync(orderId);
  };


  if (loading || isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[calc(100vh-64px)]">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600 mr-2" />
        <p className="text-lg text-gray-600">Kraunama užsakymų informacija...</p>
      </div>
    );
  }

  if (effectiveProfile?.role !== 'admin') {
    return (
      <div className="p-6 bg-white rounded-lg shadow-md">
        <h2 className="text-3xl font-bold text-gray-800 mb-6">Užsakymai</h2>
        <p className="text-red-500">Jūs neturite pakankamai teisių peržiūrėti šį puslapį.</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 bg-white rounded-lg shadow-md">
        <h2 className="text-3xl font-bold text-gray-800 mb-6">Užsakymai</h2>
        <p className="text-red-500">Klaida įkeliant užsakymus: {error.message}</p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-8 max-w-6xl mx-auto">
      <Card>
        <CardHeader>
          <CardTitle className="text-3xl font-bold text-gray-800">Užsakymai</CardTitle>
          <CardDescription>
            Čia galėsite peržiūrėti ir valdyti visus įmonių pateiktus prenumeratos užsakymus.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {orders && orders.length === 0 ? (
            <p className="text-gray-600 text-center py-8">Nėra naujų prenumeratos užsakymų.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Užsakymo ID</TableHead>
                    <TableHead>Įmonė</TableHead>
                    <TableHead>Planas</TableHead>
                    <TableHead>Kiekis (mėn.)</TableHead>
                    <TableHead>Suma</TableHead>
                    <TableHead>Statusas</TableHead>
                    <TableHead>Užsakymo data</TableHead>
                    <TableHead className="text-right">Veiksmai</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {orders?.map((order) => (
                    <TableRow key={order.id}>
                      <TableCell className="font-medium">{order.id.substring(0, 8)}...</TableCell>
                      <TableCell>{order.companies?.name || 'Nenurodyta'}</TableCell>
                      <TableCell>{order.plan_name}</TableCell>
                      <TableCell>{order.quantity_months}</TableCell>
                      <TableCell>{order.total_amount ? `${order.total_amount.toFixed(2)} €` : '-'}</TableCell>
                      <TableCell>
                        <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                          order.status === 'pending' ? 'bg-yellow-100 text-yellow-800' :
                          order.status === 'approved' ? 'bg-green-100 text-green-800' :
                          'bg-red-100 text-red-800'
                        }`}>
                          {order.status === 'pending' ? 'Laukiama' :
                           order.status === 'approved' ? 'Patvirtinta' :
                           'Atmesta'}
                        </span>
                      </TableCell>
                      <TableCell>{format(parseISO(order.order_date), 'yyyy-MM-dd HH:mm', { locale: lt })}</TableCell>
                      <TableCell className="text-right flex gap-2 justify-end">
                        <Button variant="outline" size="sm" onClick={() => handleViewDetails(order)}>
                          <Eye className="h-4 w-4" />
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="destructive" size="sm" disabled={deleteOrderMutation.isPending}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Ar tikrai norite ištrinti?</AlertDialogTitle>
                              <AlertDialogDescription>
                                Šis veiksmas negali būti atšauktas. Tai visam laikui ištrins užsakymą #{order.id.substring(0, 8)}.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Atšaukti</AlertDialogCancel>
                              <AlertDialogAction onClick={() => handleDeleteOrder(order.id)}>
                                Ištrinti
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {selectedOrder && (
        <Dialog open={isViewDetailsDialogOpen} onOpenChange={setIsViewDetailsDialogOpen}>
          <DialogContent className="max-w-[90vw] sm:max-w-[600px] max-h-[90vh] overflow-y-auto"> {/* Updated DialogContent className */}
            <DialogHeader>
              <DialogTitle>Užsakymo detalės: #{selectedOrder.id.substring(0, 8)}</DialogTitle>
              <DialogDescription>
                Peržiūrėkite užsakymo informaciją ir valdykite statusą.
              </DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
              <div className="flex flex-col space-y-1">
                <Label className="font-semibold">Įmonė:</Label>
                <span>{selectedOrder.companies?.name || 'Nenurodyta'}</span>
              </div>
              <div className="flex flex-col space-y-1">
                <Label className="font-semibold">Užsakė:</Label>
                <span>
                  {selectedOrder.profiles?.first_name} {selectedOrder.profiles?.last_name} ({selectedOrder.profiles?.email})
                </span>
              </div>
              <div className="flex flex-col space-y-1">
                <Label className="font-semibold">Planas:</Label>
                <span>{selectedOrder.plan_name}</span>
              </div>
              <div className="flex flex-col space-y-1">
                <Label className="font-semibold">Kiekis (mėn.):</Label>
                <span>{selectedOrder.quantity_months}</span>
              </div>
              <div className="flex flex-col space-y-1">
                <Label className="font-semibold">Suma:</Label>
                <span>{selectedOrder.total_amount ? `${selectedOrder.total_amount.toFixed(2)} €` : '-'}</span>
              </div>
              <div className="flex flex-col space-y-1">
                <Label className="font-semibold">Užsakymo data:</Label>
                <span>{format(parseISO(selectedOrder.order_date), 'yyyy-MM-dd HH:mm', { locale: lt })}</span>
              </div>
              <div className="flex flex-col space-y-1">
                <Label className="font-semibold">Mokėtojo pavadinimas:</Label>
                <span>{selectedOrder.payer_company_name}</span>
              </div>
              <div className="flex flex-col space-y-1">
                <Label className="font-semibold">Mokėtojo kodas:</Label>
                <span>{selectedOrder.payer_company_code}</span>
              </div>
              <div className="flex flex-col space-y-1">
                <Label className="font-semibold">Mokėtojo adresas:</Label>
                <span>{selectedOrder.payer_address}</span>
              </div>
              <div className="flex flex-col space-y-1">
                <Label className="font-semibold">Mokėtojo PVM kodas:</Label>
                <span>{selectedOrder.payer_vat_code || '-'}</span>
              </div>
              <div className="flex flex-col space-y-1">
                <Label className="font-semibold">Mokėtojo el. paštas:</Label>
                <span>{selectedOrder.payer_email}</span>
              </div>

              <div className="flex flex-col space-y-1 mt-4 md:col-span-2">
                <Label htmlFor="order-status" className="font-semibold">Statusas:</Label>
                <Select value={newStatus} onValueChange={(value: 'pending' | 'approved' | 'rejected') => setNewStatus(value)} disabled={isUpdatingStatus}>
                  <SelectTrigger id="order-status" className="w-full">
                    <SelectValue placeholder="Pasirinkite statusą" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">Laukiama</SelectItem>
                    <SelectItem value="approved">Patvirtinta</SelectItem>
                    <SelectItem value="rejected">Atmesta</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter className="flex flex-col sm:flex-row sm:justify-between sm:items-center mt-4 gap-2"> {/* Updated DialogFooter className */}
              <Button variant="outline" onClick={() => setIsViewDetailsDialogOpen(false)} disabled={isUpdatingStatus} className="w-full sm:w-auto">
                Uždaryti
              </Button>
              {selectedOrder.status !== newStatus && (
                <Button onClick={() => handleUpdateStatus(selectedOrder.id, newStatus)} disabled={isUpdatingStatus} className="w-full sm:w-auto">
                  {isUpdatingStatus ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                  Atnaujinti statusą
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
};

export default Orders;