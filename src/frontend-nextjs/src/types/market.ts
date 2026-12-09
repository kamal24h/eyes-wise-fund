
// must be sync with MarketTickDto in ASP.NET Core and MessagePack in Python

export interface MarketTick {
  isin: string;
  lastPrice: number;
  volume: number;
  buyerPower: number;
  timestamp: number;
}

export interface SymbolInfo {
  id: number;
  isin: string;
  insCode?: string | null;
  ticker: string;
  companyName: string;
  sectorId: number;
  sectorName?: string | null;
  totalShares: number;
  baseVolume: number;
  freeFloatPercent?: number | null;
  estimatedEps?: number | null;
  sectorPe?: number | null;
}

export interface CandleData {
  time: string;   // فرمت 'YYYY-MM-DD' برای کندل روزانه یا Unix Timestamp (ثانیه) برای تایم‌فریم‌های ساعتی/دقیقه‌ای
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface OrderBookLevel {
  count: number;
  volume: number;
  price: number;
}

export interface OrderBook {
  isin: string;
  bids: OrderBookLevel[]; // ۵ مظنه برتر خرید (تقاضا)
  asks: OrderBookLevel[]; // ۵ مظنه برتر فروش (عرضه)
}