import { create } from 'zustand';
import { MarketTick, OrderBook } from '@/types/market';

interface MarketState {
  // نگهداری آخرین وضعیت هر نماد بر اساس ISIN با سرعت دسترسی O(1)
  ticks: Record<string, MarketTick>;
  orderBooks: Record<string, OrderBook>;
  isConnected: boolean;

  // اکشن‌ها
  setConnectionStatus: (status: boolean) => void;
  upsertTick: (tick: MarketTick) => void;
  setInitialTicks: (ticks: MarketTick[]) => void;
  upsertOrderBook: (orderBook: OrderBook) => void;
}

export const useMarketStore = create<MarketState>((set) => ({
  ticks: {},
  orderBooks: {},
  isConnected: false,

  setConnectionStatus: (status) => set({ isConnected: status }),

  upsertTick: (tick) =>
    set((state) => ({
      ticks: {
        ...state.ticks,
        [tick.isin]: tick,
      },
    })),

  setInitialTicks: (initialList) =>
    set((state) => {
      const updated = { ...state.ticks };
      for (const item of initialList) {
        updated[item.isin] = item;
      }
      return { ticks: updated };
    }),

  upsertOrderBook: (orderBook) =>
    set((state) => ({
      orderBooks: {
        ...state.orderBooks,
        [orderBook.isin]: orderBook,
      },
    })),
}));