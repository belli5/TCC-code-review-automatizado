'use client';

import { createContext, useContext, useEffect, useMemo, useState, ReactNode } from 'react';

export interface CartItem {
  productId: string;
  slug: string;
  name: string;
  image: string;
  priceCents: number;
  quantity: number;
  maxStock: number;
}

interface CartContextType {
  items: CartItem[];
  addItem: (item: Omit<CartItem, 'quantity'>, quantity?: number) => void;
  removeItem: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  clearCart: () => void;
  subtotalCents: number;
  count: number;
  checkoutItems: { productId: string; quantity: number }[];
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const STORAGE_KEY = 'ecommerce-cart';

export const MAX_UNITS_PER_PRODUCT = 5;
export const CART_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function maxUnits(maxStock: number): number {
  return Math.max(1, Math.min(maxStock, MAX_UNITS_PER_PRODUCT));
}

function clampQuantity(quantity: number, maxStock: number): number {
  return Math.max(1, Math.min(quantity, maxUnits(maxStock)));
}

export function restoreCart(raw: string | null, now: number = Date.now()): CartItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    const stored = Array.isArray(parsed) ? { items: parsed, updatedAt: now } : parsed;
    if (!Array.isArray(stored?.items) || typeof stored.updatedAt !== 'number') return [];
    if (now - stored.updatedAt > CART_TTL_MS) return [];
    return (stored.items as CartItem[])
      .filter((item) => item.quantity > 0)
      .map((item) => ({ ...item, quantity: clampQuantity(item.quantity, item.maxStock) }));
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setItems(restoreCart(localStorage.getItem(STORAGE_KEY)));
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ items, updatedAt: Date.now() }));
    }
  }, [items, loaded]);

  function addItem(item: Omit<CartItem, 'quantity'>, quantity = 1) {
    setItems((prev) => {
      const existing = prev.find((i) => i.productId === item.productId);
      if (existing) {
        return prev.map((i) =>
          i.productId === item.productId
            ? { ...i, quantity: clampQuantity(i.quantity + quantity, item.maxStock) }
            : i,
        );
      }
      return [...prev, { ...item, quantity: clampQuantity(quantity, item.maxStock) }];
    });
  }

  function removeItem(productId: string) {
    setItems((prev) => prev.filter((i) => i.productId !== productId));
  }

  function updateQuantity(productId: string, quantity: number) {
    if (quantity <= 0) {
      removeItem(productId);
      return;
    }
    setItems((prev) =>
      prev.map((i) =>
        i.productId === productId ? { ...i, quantity: clampQuantity(quantity, i.maxStock) } : i,
      ),
    );
  }

  function clearCart() {
    setItems([]);
  }

  const subtotalCents = useMemo(
    () => items.reduce((sum, i) => sum + i.priceCents * i.quantity, 0),
    [items],
  );
  const count = useMemo(() => items.reduce((sum, i) => sum + i.quantity, 0), [items]);
  const checkoutItems = useMemo(
    () => items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
    [items],
  );

  return (
    <CartContext.Provider
      value={{
        items,
        addItem,
        removeItem,
        updateQuantity,
        clearCart,
        subtotalCents,
        count,
        checkoutItems,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart deve ser usado dentro de um CartProvider');
  }
  return ctx;
}
