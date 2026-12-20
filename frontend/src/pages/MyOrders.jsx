import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ClipboardList, FileText, Printer } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import StatusBadge from "@/components/StatusBadge";
import { api } from "@/lib/api";
import { formatCurrency, formatDateTime } from "@/lib/utils";

const MyOrders = () => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [viewingRx, setViewingRx] = useState(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await api.getMyOrders();
        if (active) setOrders(data);
      } catch (err) {
        if (active) setError(err.message || "Failed to load your orders.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />

      <main className="flex-1">
        <section className="hero-gradient py-12">
          <div className="container mx-auto px-4">
            <h1 className="font-display text-3xl md:text-4xl font-bold text-primary-foreground mb-2">
              My Orders
            </h1>
            <p className="text-primary-foreground/80">
              Track the status of your orders and prescriptions
            </p>
          </div>
        </section>

        <section className="py-8">
          <div className="container mx-auto px-4 space-y-4">
            {loading ? (
              <p className="text-center py-12 text-muted-foreground">Loading your orders...</p>
            ) : error ? (
              <p className="text-center py-12 text-destructive">{error}</p>
            ) : orders.length === 0 ? (
              <Card className="shadow-card">
                <CardContent className="py-16 text-center space-y-4">
                  <ClipboardList className="w-12 h-12 mx-auto text-muted-foreground" />
                  <h2 className="font-display text-xl font-bold">No orders yet</h2>
                  <p className="text-muted-foreground">Browse our catalog to place your first order.</p>
                  <Link to="/products">
                    <Button variant="hero">Browse Products</Button>
                  </Link>
                </CardContent>
              </Card>
            ) : (
              orders.map((order) => (
                <Card key={order._id} className="shadow-card">
                  <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3">
                    <div>
                      <CardTitle className="font-display text-lg flex flex-wrap items-center gap-2">
                        {order.orderNumber}
                        <StatusBadge status={order.status} />
                        {order.requiresPrescription && (
                          <Badge variant="outline" className="text-xs">Rx Order</Badge>
                        )}
                      </CardTitle>
                      <p className="text-xs text-muted-foreground mt-1">
                        Placed on {formatDateTime(order.createdAt)}
                      </p>
                    </div>
                    <div className="text-left sm:text-right">
                      <p className="text-xl font-bold text-primary">{formatCurrency(order.totalAmount)}</p>
                      {order.status === "Billed" && (
                        <Link to={`/orders/${order._id}/bill`}>
                          <Button variant="outline" size="sm" className="mt-1">
                            <Printer className="w-3.5 h-3.5" />
                            View Bill
                          </Button>
                        </Link>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="divide-y rounded-md border">
                      {order.items.map((item, idx) => (
                        <div key={idx} className="flex items-center justify-between px-4 py-2.5 text-sm">
                          <div>
                            <span className="font-medium">{item.name}</span>
                            <span className="text-muted-foreground ml-2">
                              × {item.quantity} ({item.unit})
                            </span>
                          </div>
                          <span className="font-medium">{formatCurrency(item.lineTotal)}</span>
                        </div>
                      ))}
                    </div>

                    {order.prescription && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-secondary/50 px-4 py-2.5 text-sm">
                        <div className="flex items-center gap-2">
                          <FileText className="w-4 h-4 text-primary" />
                          <span>Prescription: {order.prescription.originalFilename}</span>
                          <StatusBadge status={order.prescription.status} />
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setViewingRx(order.prescription)}
                        >
                          View Prescription
                        </Button>
                      </div>
                    )}

                    {(order.rejectionReason || order.prescription?.rejectionReason) && (
                      <p className="text-sm text-destructive">
                        Rejection reason: {order.rejectionReason || order.prescription.rejectionReason}
                      </p>
                    )}
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </section>
      </main>

      <Dialog open={Boolean(viewingRx)} onOpenChange={(open) => !open && setViewingRx(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="font-display">
              Prescription — {viewingRx?.originalFilename}
            </DialogTitle>
          </DialogHeader>
          {viewingRx && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm">
                <span>Status:</span>
                <StatusBadge status={viewingRx.status} />
              </div>
              {viewingRx.mimeType === "application/pdf" ? (
                <iframe
                  src={viewingRx.fileUrl || viewingRx.dataUrl}
                  title="Prescription PDF"
                  className="w-full h-96 rounded-md border"
                />
              ) : (
                <img
                  src={viewingRx.fileUrl || viewingRx.dataUrl}
                  alt={viewingRx.originalFilename}
                  className="w-full max-h-[60vh] object-contain rounded-md border bg-muted"
                />
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
};

export default MyOrders;
