export const fullStockPath = (isin: string, ticker: string) =>
  `/full/${encodeURIComponent(isin)}/${encodeURIComponent(ticker || isin)}`;

export const monthlyReportPath = (tracingNo: string) =>
  `/fundamental/monthly-reports/${encodeURIComponent(tracingNo)}`;
