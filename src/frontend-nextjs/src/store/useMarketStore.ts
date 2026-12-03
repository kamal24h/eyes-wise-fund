import { create } from 'zustand';
import { MarketTick } from '@/types/market';

interface MarketState {
  // نگهداری آخرین وضعیت هر نماد بر اساس ISIN با سرعت دسترسی O(1)
  ticks: Record<string, MarketTick>;
  isConnected: boolean;

  // اکشن‌ها
  setConnectionStatus: (status: boolean) => void;
  upsertTick: (tick: MarketTick) => void;
  setInitialTicks: (ticks: MarketTick[]) => void;
}

export const useMarketStore = create<MarketState>((set) => ({
  ticks: {},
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
}));