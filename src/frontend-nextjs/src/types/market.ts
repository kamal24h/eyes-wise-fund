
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
  ticker: string;
  companyName: string;
  sectorId: number;
}

export interface CandleData {
  time: string;   // فرمت 'YYYY-MM-DD' برای کندل روزانه یا Unix Timestamp (ثانیه) برای تایم‌فریم‌های ساعتی/دقیقه‌ای
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}