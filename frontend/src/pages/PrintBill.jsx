import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { Printer, ArrowLeft, Pill } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { api } from "@/lib/api";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";

const PrintBill = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await api.getOrderById(id);
        if (active) setOrder(data);
      } catch (err) {
        if (active) setError(err.message || "Could not load bill.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [id]);

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />

      <main className="flex-1 py-8">
        <div className="container mx-auto px-4 max-w-4xl space-y-4">
          <div className="no-print flex flex-wrap items-center justify-between gap-2">
            <Button variant="outline" onClick={() => navigate(-1)}>
              <ArrowLeft className="w-4 h-4" />
              Back
            </Button>
            {order?.status === "Billed" && (
              <Button variant="hero" onClick={() => window.print()}>
                <Printer className="w-4 h-4" />
                Print Bill
              </Button>
            )}
          </div>

          {loading ? (
            <p className="text-center py-12 text-muted-foreground">Loading bill...</p>
          ) : error ? (
            <p className="text-center py-12 text-destructive">{error}</p>
          ) : order.status !== "Billed" ? (
            <p className="text-center py-12 text-muted-foreground">
              This order has not been billed yet (status: {order.status}).
            </p>
          ) : (
            <Card className="print-bill shadow-elevated overflow-hidden">
              <div className="hero-gradient px-8 py-6 text-primary-foreground flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-primary-foreground/15 flex items-center justify-center">
                    <Pill className="w-6 h-6" />
                  </div>
                  <div>
                    <h1 className="font-display text-2xl font-bold">Sri Durga Pharmacy</h1>
                    <p className="text-sm text-primary-foreground/80">
                      123 Medical Market, Pharma Street, City - 500001
                    </p>
                  </div>
                </div>
                <div className="text-left sm:text-right">
                  <p className="text-xs uppercase tracking-wider text-primary-foreground/80">Invoice / Bill</p>
                  <p className="font-display text-xl font-bold">{order.orderNumber}</p>
                </div>
              </div>

              <CardContent className="p-8 space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm border-b pb-6">
                  <div>
                    <p className="text-xs uppercase text-muted-foreground font-semibold mb-1">Billed To</p>
                    <p className="font-semibold text-base">{order.customer?.name || "Customer"}</p>
                    <p className="text-muted-foreground">{order.customer?.email || ""}</p>
                    {order.customer?.phone && <p className="text-muted-foreground">{order.customer.phone}</p>}
                  </div>
                  <div className="sm:text-right space-y-1">
                    <p className="text-xs uppercase text-muted-foreground font-semibold mb-1">Bill Details</p>
                    <p>
                      <span className="text-muted-foreground">Billed On: </span>
                      <span className="font-medium">{formatDateTime(order.billedAt)}</span>
                    </p>
                    <p>
                      <span className="text-muted-foreground">Billed By: </span>
                      <span className="font-medium">{order.billedByUser?.name || "Staff"}</span>
                    </p>
                    <p>
                      <span className="text-muted-foreground">Order Placed: </span>
                      <span>{formatDate(order.createdAt)}</span>
                    </p>
                  </div>
                </div>

                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>#</TableHead>
                      <TableHead>Medicine</TableHead>
                      <TableHead>Batch / Expiry</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                      <TableHead className="text-right">Unit Price</TableHead>
                      <TableHead className="text-right">Line Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {order.items.map((item, idx) => (
                      <TableRow key={idx}>
                        <TableCell>{idx + 1}</TableCell>
                        <TableCell>
                          <p className="font-medium">{item.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {item.manufacturer} • {item.unit}
                          </p>
                        </TableCell>
                        <TableCell className="text-xs">
                          {item.allocations?.length > 0 ? (
                            <div className="space-y-0.5">
                              {item.allocations.map((a) => (
                                <div key={a.batchId}>
                                  {a.batchNumber} (Exp {formatDate(a.expiryDate)}) × {a.quantity}
                                </div>
                              ))}
                            </div>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell className="text-right">{item.quantity}</TableCell>
                        <TableCell className="text-right">{formatCurrency(item.unitPrice)}</TableCell>
                        <TableCell className="text-right font-medium">{formatCurrency(item.lineTotal)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>

                <div className="flex justify-end border-t pt-6">
                  <div className="w-full sm:w-64 space-y-2">
                    <div className="flex justify-between text-lg font-bold">
                      <span>Total Amount</span>
                      <span className="text-primary">{formatCurrency(order.totalAmount)}</span>
                    </div>
                  </div>
                </div>

                <p className="text-xs text-center text-muted-foreground pt-4 border-t">
                  Thank you for your business with Sri Durga Pharmacy.
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default PrintBill;
