"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from "react";
import { useOptionalSession } from "@/features/session/session-provider";
import { initialBuyerState } from "@/lib/buyer/fixtures";
import { buyerDemoReducer } from "@/lib/buyer/reducer";
import { loadCart, purgeLegacyBuyerStorage, saveCart, wipeBuyerStorage } from "@/lib/buyer/storage";
import type {
  BuyerDemoAction,
  BuyerDemoState,
  CartItem,
  ChatMessage,
  CreateOrderInput,
  SavedPlace,
} from "@/lib/buyer/types";

interface BuyerDemoContextValue {
  state: BuyerDemoState;
  dispatch: React.Dispatch<BuyerDemoAction>;
  cartCount: number;
  cartSubtotalMinor: number;
  addCartItem: (item: CartItem) => void;
  setCartQuantity: (itemId: string, quantity: number) => void;
  createOrder: (
    input: Omit<CreateOrderInput, "id" | "occurredAt">,
    clearCart?: boolean,
    explicitId?: string,
  ) => string;
  cancelOrder: (orderId: string) => void;
  approveOrderPrice: (orderId: string) => void;
  payOrder: (orderId: string) => void;
  sendMessage: (conversationId: string, body: string) => void;
  addPlace: (place: Omit<SavedPlace, "id"> & { id?: string }) => void;
  updatePlace: (place: SavedPlace) => void;
  removePlace: (placeId: string) => void;
  setDefaultPlace: (placeId: string) => void;
}

const BuyerDemoContext = createContext<BuyerDemoContextValue | null>(null);

export function BuyerDemoProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(buyerDemoReducer, initialBuyerState);
  const session = useOptionalSession();
  const userId = session?.status === "authenticated" || session?.status === "unavailable" ? session.user?.id ?? null : null;
  const isGuest = session?.status === "guest";
  // Which account the in-memory state belongs to; persistence is off until it matches.
  const hydratedFor = useRef<string | null>(null);

  useEffect(() => {
    purgeLegacyBuyerStorage();
  }, []);

  useEffect(() => {
    if (userId) {
      if (hydratedFor.current === userId) return;
      dispatch({ type: "SIGN_OUT" });
      dispatch({ type: "HYDRATE", state: { ...initialBuyerState, isSignedIn: true, cart: loadCart(userId) } });
      hydratedFor.current = userId;
    } else if (isGuest && hydratedFor.current) {
      // Signed out or switched user: drop in-memory buyer data and every stored key.
      hydratedFor.current = null;
      dispatch({ type: "SIGN_OUT" });
      wipeBuyerStorage();
    }
  }, [isGuest, userId]);

  useEffect(() => {
    if (userId && hydratedFor.current === userId) saveCart(userId, state.cart);
  }, [state.cart, userId]);

  const value = useMemo<BuyerDemoContextValue>(() => {
    const stamp = () => new Date().toISOString();
    const createId = (prefix: string) =>
      `${prefix}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    return {
      state,
      dispatch,
      cartCount: state.cart.reduce((sum, item) => sum + item.quantity, 0),
      cartSubtotalMinor: state.cart.reduce(
        (sum, item) => sum + item.unitPriceMinor * item.quantity,
        0,
      ),
      addCartItem: (item) => dispatch({ type: "ADD_CART_ITEM", item }),
      setCartQuantity: (itemId, quantity) =>
        dispatch({ type: "SET_CART_QUANTITY", itemId, quantity }),
      createOrder: (input, clearCart = false, explicitId?: string) => {
        const id = explicitId || createId("QE");
        dispatch({
          type: "CREATE_ORDER",
          input: { ...input, id, occurredAt: stamp() },
          clearCart,
        });
        return id;
      },
      cancelOrder: (orderId) =>
        dispatch({ type: "CANCEL_ORDER", orderId, occurredAt: stamp() }),
      approveOrderPrice: (orderId) =>
        dispatch({ type: "APPROVE_ORDER_PRICE", orderId }),
      payOrder: (orderId) =>
        dispatch({ type: "PAY_ORDER", orderId, occurredAt: stamp() }),
      sendMessage: (conversationId, body) => {
        const message: ChatMessage = {
          id: createId("message"),
          sender: "buyer",
          body,
          sentAt: stamp(),
        };
        dispatch({ type: "SEND_MESSAGE", conversationId, message });
      },
      addPlace: (place) =>
        dispatch({
          type: "ADD_PLACE",
          place: { ...place, id: place.id || createId("place") },
        }),
      updatePlace: (place) => dispatch({ type: "UPDATE_PLACE", place }),
      removePlace: (placeId) => dispatch({ type: "REMOVE_PLACE", placeId }),
      setDefaultPlace: (placeId) =>
        dispatch({ type: "SET_DEFAULT_PLACE", placeId }),
    };
  }, [state]);

  return (
    <BuyerDemoContext.Provider value={value}>
      {children}
    </BuyerDemoContext.Provider>
  );
}

export function useBuyerDemo() {
  const value = useContext(BuyerDemoContext);
  if (!value) {
    throw new Error("useBuyerDemo must be used within BuyerDemoProvider");
  }
  return value;
}
