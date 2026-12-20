import { createContext, useContext, useState } from "react";

const CartContext = createContext(undefined);

export const CartProvider = ({ children }) => {
  const [cart, setCart] = useState([]);

  // Caps quantity at medicine.usableStock to prevent exceeding available non-expired stock in UI
  const addToCart = (medicine, quantity) => {
    const maxStock = Number(medicine.usableStock ?? 0);
    if (maxStock <= 0) return { added: 0, capped: true };

    const existing = cart.find((item) => item._id === medicine._id);
    const currentQty = existing ? existing.quantity : 0;
    const nextQty = Math.min(maxStock, currentQty + quantity);
    const result = {
      added: nextQty - currentQty,
      capped: currentQty + quantity > maxStock,
    };

    if (result.added > 0) {
      setCart((prevCart) => {
        const prevExisting = prevCart.find((item) => item._id === medicine._id);
        if (prevExisting) {
          const updatedQty = Math.min(maxStock, prevExisting.quantity + quantity);
          return prevCart.map((item) =>
            item._id === medicine._id ? { ...item, ...medicine, quantity: updatedQty } : item,
          );
        }
        return [...prevCart, { ...medicine, quantity: Math.min(maxStock, quantity) }];
      });
    }

    return result;
  };

  const removeFromCart = (medicineId) => {
    setCart((prevCart) => prevCart.filter((item) => item._id !== medicineId));
  };

  const updateQuantity = (medicineId, quantity) => {
    if (quantity <= 0) {
      removeFromCart(medicineId);
      return;
    }
    setCart((prevCart) =>
      prevCart.map((item) => {
        if (item._id !== medicineId) return item;
        const maxStock = Number(item.usableStock ?? item.quantity);
        return { ...item, quantity: Math.min(Math.max(1, maxStock), quantity) };
      }),
    );
  };

  const clearCart = () => setCart([]);

  const getTotalItems = () => cart.reduce((sum, item) => sum + item.quantity, 0);

  const getTotalPrice = () => cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const requiresPrescription = () => cart.some((item) => Boolean(item.requiresPrescription));

  return (
    <CartContext.Provider
      value={{
        cart,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
        getTotalItems,
        getTotalPrice,
        requiresPrescription,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used within a CartProvider");
  return context;
};
