import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Trash2, Plus, Minus, ShoppingBag, ArrowRight, FileUp, CheckCircle2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { useCart } from "@/contexts/CartContext";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { toast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/utils";

const Cart = () => {
  const { cart, removeFromCart, updateQuantity, clearCart, getTotalPrice, requiresPrescription } = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [isOrdering, setIsOrdering] = useState(false);
  const [prescriptionFile, setPrescriptionFile] = useState(null);
  const [orderError, setOrderError] = useState("");
  const needsRx = requiresPrescription();

  const handleFileChange = (e) => {
    setOrderError("");
    const file = e.target.files?.[0] || null;
    if (!file) {
      setPrescriptionFile(null);
      return;
    }
    const allowed = ["image/jpeg", "image/png", "application/pdf"];
    if (!allowed.includes(file.type)) {
      setOrderError("Please upload a JPEG, PNG, or PDF prescription file.");
      e.target.value = "";
      setPrescriptionFile(null);
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setOrderError("Prescription file must be 5 MB or smaller.");
      e.target.value = "";
      setPrescriptionFile(null);
      return;
    }
    setPrescriptionFile(file);
  };

  const handlePlaceOrder = async () => {
    setOrderError("");
    if (cart.length === 0) return;

    if (!user) {
      navigate("/login", { state: { from: "/cart" } });
      return;
    }

    if (user.role !== "customer") {
      setOrderError("Only customer accounts can place orders.");
      return;
    }

    if (needsRx && !prescriptionFile) {
      setOrderError("Please upload a valid prescription before placing this order.");
      return;
    }

    setIsOrdering(true);
    try {
      let prescriptionId = null;
      if (needsRx && prescriptionFile) {
        const uploaded = await api.uploadPrescription(prescriptionFile);
        prescriptionId = uploaded._id;
      }

      const createdOrder = await api.placeOrder({
        items: cart.map((item) => ({ medicineId: item._id, quantity: item.quantity })),
        prescriptionId,
      });

      clearCart();
      setPrescriptionFile(null);
      toast({
        title: "Order placed",
        description: `Order ${createdOrder.orderNumber} submitted for staff approval.`,
      });
      navigate("/orders");
    } catch (err) {
      setOrderError(err.message || "Could not place order.");
      toast({
        title: "Order failed",
        description: err.message || "Could not place order.",
        variant: "destructive",
      });
    } finally {
      setIsOrdering(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />

      <main className="flex-1">
        {/* Page Header */}
        <section className="hero-gradient py-12">
          <div className="container mx-auto px-4">
            <h1 className="font-display text-3xl md:text-4xl font-bold text-primary-foreground mb-2">
              Your Cart
            </h1>
            <p className="text-primary-foreground/80">
              Review your items and place your order
            </p>
          </div>
        </section>

        <section className="py-8">
          <div className="container mx-auto px-4">
            {cart.length > 0 ? (
              <div className="grid lg:grid-cols-3 gap-8">
                {/* Cart Items */}
                <div className="lg:col-span-2 space-y-4">
                  {cart.map((item) => (
                    <Card key={item._id} className="shadow-card">
                      <CardContent className="p-4">
                        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                          {/* Item Info */}
                          <div className="flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-display font-semibold text-foreground">
                                {item.name}
                              </h3>
                              {item.requiresPrescription && (
                                <Badge variant="warning" className="text-xs">
                                  Rx Required
                                </Badge>
                              )}
                            </div>
                            <p className="text-sm text-muted-foreground">
                              {item.manufacturer} • {item.unit} • {item.usableStock} available
                            </p>
                            <p className="text-lg font-bold text-primary mt-1">
                              {formatCurrency(item.price)}
                            </p>
                          </div>

                          {/* Quantity Controls (stock-capped) */}
                          <div className="flex items-center gap-4">
                            <div className="flex items-center border rounded-lg overflow-hidden">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-9 w-9 rounded-none"
                                onClick={() => updateQuantity(item._id, item.quantity - 1)}
                                aria-label={`Decrease quantity for ${item.name}`}
                              >
                                <Minus className="w-4 h-4" />
                              </Button>
                              <span className="w-12 text-center font-medium">{item.quantity}</span>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-9 w-9 rounded-none"
                                onClick={() => updateQuantity(item._id, item.quantity + 1)}
                                disabled={item.quantity >= Number(item.usableStock ?? 0)}
                                aria-label={`Increase quantity for ${item.name}`}
                              >
                                <Plus className="w-4 h-4" />
                              </Button>
                            </div>

                            <div className="text-right min-w-[80px]">
                              <p className="font-bold text-foreground">
                                {formatCurrency(item.price * item.quantity)}
                              </p>
                            </div>

                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-destructive hover:text-destructive hover:bg-destructive/10"
                              onClick={() => removeFromCart(item._id)}
                              aria-label={`Remove ${item.name}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}

                  {/* Prescription Upload Card (only shown when cart contains Rx medicine) */}
                  {needsRx && (
                    <Card className="shadow-card border-warning/50">
                      <CardHeader className="pb-3">
                        <CardTitle className="font-display text-lg flex items-center gap-2">
                          <FileUp className="w-5 h-5 text-warning" />
                          Prescription Upload Required
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <p className="text-sm text-muted-foreground">
                          Your cart contains prescription-only medicine(s). Upload a valid prescription (JPEG, PNG, or PDF, max 5 MB). Staff will review it before approving your order.
                        </p>
                        <div className="space-y-2">
                          <Label htmlFor="rx-upload">Prescription File *</Label>
                          <Input
                            id="rx-upload"
                            type="file"
                            accept="image/jpeg,image/png,application/pdf"
                            onChange={handleFileChange}
                          />
                        </div>
                        {prescriptionFile && (
                          <div className="flex items-center gap-2 text-sm text-success">
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Ready to upload: {prescriptionFile.name}</span>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  )}
                </div>

                {/* Order Summary */}
                <div>
                  <Card className="shadow-elevated sticky top-24">
                    <CardHeader>
                      <CardTitle className="font-display">Order Summary</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {orderError && (
                        <Alert variant="destructive">
                          <AlertCircle className="w-4 h-4" />
                          <AlertTitle>Cannot place order</AlertTitle>
                          <AlertDescription>{orderError}</AlertDescription>
                        </Alert>
                      )}
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Items</span>
                        <span>{cart.length}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Total Quantity</span>
                        <span>{cart.reduce((sum, item) => sum + item.quantity, 0)}</span>
                      </div>
                      <div className="border-t pt-4">
                        <div className="flex justify-between text-lg font-bold">
                          <span>Total Amount</span>
                          <span className="text-primary">{formatCurrency(getTotalPrice())}</span>
                        </div>
                      </div>
                    </CardContent>
                    <CardFooter className="flex-col gap-3">
                      <Button
                        variant="success"
                        size="lg"
                        className="w-full"
                        onClick={handlePlaceOrder}
                        disabled={isOrdering}
                      >
                        {isOrdering ? "Placing Order..." : user ? "Place Order" : "Login to Place Order"}
                      </Button>
                      <p className="text-xs text-muted-foreground text-center">
                        All orders require staff approval before billing. Stock is deducted only at billing.
                      </p>
                    </CardFooter>
                  </Card>
                </div>
              </div>
            ) : (
              <div className="text-center py-16">
                <div className="w-20 h-20 rounded-full bg-muted flex items-center justify-center mx-auto mb-6">
                  <ShoppingBag className="w-10 h-10 text-muted-foreground" />
                </div>
                <h2 className="font-display text-2xl font-bold text-foreground mb-2">
                  Your cart is empty
                </h2>
                <p className="text-muted-foreground mb-6">
                  Browse our products and add items to your cart
                </p>
                <Link to="/products">
                  <Button variant="hero" size="lg">
                    Browse Products
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                </Link>
              </div>
            )}
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
};

export default Cart;
