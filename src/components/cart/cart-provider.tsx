"use client";

import * as React from "react";
import type { GameServer } from "@/shared/domain/game-server";

export interface CartEntry {
  profileCardId: string;
  slug: string;
  title: string;
  previewImageUrl: string;
  gameServer: GameServer;
  priceVnd: number;
  priceUsdCents: number;
  quantity: number;
  maxStock: number;
}

export interface AddCartItemInput {
  profileCardId: string;
  slug: string;
  title: string;
  previewImageUrl: string;
  gameServer: GameServer;
  priceVnd: number;
  priceUsdCents: number;
  quantity: number;
  maxStock: number;
}

interface CartContextValue {
  entries: CartEntry[];
  totalCopies: number;
  totalVnd: number;
  totalUsdCents: number;
  addItem(item: AddCartItemInput): void;
  setQuantity(
    profileCardId: string,
    gameServer: GameServer,
    quantity: number,
  ): void;
  removeItem(profileCardId: string, gameServer: GameServer): void;
  clearCart(): void;
}

const STORAGE_KEY = "prfcard_cart_v1";

const CartContext = React.createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [entries, setEntries] = React.useState<CartEntry[]>([]);
  const [hydrated, setHydrated] = React.useState(false);

  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          setEntries(parsed as CartEntry[]);
        }
      }
    } catch {
      // Ignore corrupted localStorage payloads.
    } finally {
      setHydrated(true);
    }
  }, []);

  React.useEffect(() => {
    if (!hydrated) {
      return;
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    } catch {
      // Ignore quota/storage errors.
    }
  }, [entries, hydrated]);

  const addItem = React.useCallback((item: AddCartItemInput) => {
    if (item.maxStock <= 0 || item.quantity <= 0) {
      return;
    }

    setEntries((prev) => {
      const index = prev.findIndex(
        (entry) =>
          entry.profileCardId === item.profileCardId &&
          entry.gameServer === item.gameServer,
      );
      if (index === -1) {
        return [
          ...prev,
          {
            ...item,
            quantity: Math.min(item.quantity, item.maxStock),
          },
        ];
      }

      const next = [...prev];
      const existing = next[index]!;
      next[index] = {
        ...existing,
        ...item,
        quantity: Math.min(existing.quantity + item.quantity, item.maxStock),
      };
      return next;
    });
  }, []);

  const setQuantity = React.useCallback(
    (profileCardId: string, gameServer: GameServer, quantity: number) => {
      setEntries((prev) => {
        if (quantity <= 0) {
          return prev.filter(
            (entry) =>
              !(
                entry.profileCardId === profileCardId &&
                entry.gameServer === gameServer
              ),
          );
        }

        return prev.map((entry) =>
          entry.profileCardId === profileCardId &&
          entry.gameServer === gameServer
            ? {
                ...entry,
                quantity: Math.min(Math.max(1, quantity), entry.maxStock),
              }
            : entry,
        );
      });
    },
    [],
  );

  const removeItem = React.useCallback(
    (profileCardId: string, gameServer: GameServer) => {
      setEntries((prev) =>
        prev.filter(
          (entry) =>
            !(
              entry.profileCardId === profileCardId &&
              entry.gameServer === gameServer
            ),
        ),
      );
    },
    [],
  );

  const clearCart = React.useCallback(() => {
    setEntries([]);
  }, []);

  const value = React.useMemo<CartContextValue>(() => {
    const totalCopies = entries.reduce((sum, e) => sum + e.quantity, 0);
    const totalVnd = entries.reduce(
      (sum, e) => sum + e.priceVnd * e.quantity,
      0,
    );
    const totalUsdCents = entries.reduce(
      (sum, e) => sum + e.priceUsdCents * e.quantity,
      0,
    );
    return {
      entries,
      totalCopies,
      totalVnd,
      totalUsdCents,
      addItem,
      setQuantity,
      removeItem,
      clearCart,
    };
  }, [entries, addItem, setQuantity, removeItem, clearCart]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = React.useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used within CartProvider");
  }
  return ctx;
}

export function useCartOptional(): CartContextValue | null {
  return React.useContext(CartContext);
}
