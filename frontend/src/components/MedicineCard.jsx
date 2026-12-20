import { useState } from "react";
import { Plus, Minus, ShoppingCart, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useCart } from "@/contexts/CartContext";
import { toast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/utils";

const MedicineCard = ({ medicine }) => {
  const [quantity, setQuantity] = useState(1);
  const { addToCart } = useCart();
  const usableStock = Number(medicine.usableStock ?? 0);

  const handleAddToCart = () => {
    const { added, capped } = addToCart(medicine, quantity);
    if (added === 0) {
      toast({
        title: "Stock limit reached",
        description: `All available ${medicine.name} (${usableStock}) is already in your cart.`,
        variant: "destructive",
      });
      return;
    }
    toast({
      title: capped ? "Added max available" : "Added to cart",
      description: `${added}x ${medicine.name} added to your cart`,
    });
    setQuantity(1);
  };

  const incrementQuantity = () => {
    if (quantity < usableStock) setQuantity((q) => q + 1);
  };

  const decrementQuantity = () => {
    if (quantity > 1) setQuantity((q) => q - 1);
  };

  return (
    <Card className="group card-gradient shadow-card hover:shadow-elevated transition-all duration-300 overflow-hidden">
      <CardContent className="pt-5 pb-3">
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="flex flex-wrap gap-1.5">
            <Badge variant="secondary" className="text-xs">
              {medicine.category}
            </Badge>
            {medicine.requiresPrescription && (
              <Badge variant="warning" className="text-xs">
                Rx Required
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-1 text-muted-foreground shrink-0">
            <Package className="w-3.5 h-3.5" />
            <span className="text-xs">
              {usableStock > 0 ? `${usableStock} in stock` : "Out of stock"}
            </span>
          </div>
        </div>

        <h3 className="font-display font-semibold text-foreground text-lg mb-1 group-hover:text-primary transition-colors">
          {medicine.name}
        </h3>

        <p className="text-sm text-muted-foreground mb-2">{medicine.manufacturer}</p>

        {medicine.description && (
          <p className="text-xs text-muted-foreground/80 mb-3 line-clamp-2">
            {medicine.description}
          </p>
        )}

        <div className="flex items-end justify-between">
          <div>
            <span className="text-2xl font-bold text-primary">{formatCurrency(medicine.price)}</span>
            <span className="text-sm text-muted-foreground ml-1">/ {medicine.unit}</span>
          </div>
        </div>
      </CardContent>

      <CardFooter className="pt-0 pb-4 flex flex-col gap-3">
        {/* Quantity Selector */}
        <div className="flex items-center gap-3 w-full">
          <span className="text-sm text-muted-foreground">Qty:</span>
          <div className="flex items-center border rounded-lg overflow-hidden">
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-none"
              onClick={decrementQuantity}
              disabled={quantity <= 1 || usableStock === 0}
              aria-label="Decrease quantity"
            >
              <Minus className="w-4 h-4" />
            </Button>
            <span className="w-10 text-center font-medium">{quantity}</span>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-none"
              onClick={incrementQuantity}
              disabled={quantity >= usableStock}
              aria-label="Increase quantity"
            >
              <Plus className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* Add to Cart Button */}
        <Button
          variant="cart"
          className="w-full"
          onClick={handleAddToCart}
          disabled={usableStock === 0}
        >
          <ShoppingCart className="w-4 h-4" />
          {usableStock === 0 ? "Out of Stock" : "Add to Cart"}
        </Button>
      </CardFooter>
    </Card>
  );
};

export default MedicineCard;
