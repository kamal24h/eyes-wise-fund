export interface FinancialReportItem {
  id: number;
  isin: string;
  ticker: string;
  companyName: string;
  fiscalYear: number;
  periodMonths: number;
  isAudited: boolean;
  publishDate: string;
  revenue: number;
  grossProfit: number;
  operatingProfit: number;
  netProfit: number;
  eps: number;
  totalAssets: number;
  shareholdersEquity: number;
  netProfitMargin: number;
  roe: number;
}