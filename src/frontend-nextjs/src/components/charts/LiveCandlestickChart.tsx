'use client';

import { useEffect, useRef } from 'react';
import {
  createChart,
  ColorType,
  IChartApi,
  ISeriesApi,
  CandlestickData,
  Time,
  CandlestickSeries,
} from 'lightweight-charts';
import { useMarketStore } from '@/store/useMarketStore';
import { CandleData } from '@/types/market';

interface LiveCandlestickChartProps {
  isin: string;
  initialCandles: CandleData[];
}

export function LiveCandlestickChart({ isin, initialCandles }: LiveCandlestickChartProps) {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);

  // نگهداری وضعیت آخرین کندل روز جاری برای آپدیت لحظه‌ای High/Low/Close
  const lastCandleRef = useRef<CandlestickData<Time> | null>(null);

  useEffect(() => {
    if (!chartContainerRef.current) return;

    // 1. ایجاد نمونه چارت با تم تیره (Dark Mode) سازگار با تابلو معاملات
    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: '#0f172a' }, // slate-900
        textColor: '#94a3b8', // slate-400
        fontFamily: 'Vazirmatn, sans-serif',
      },
      grid: {
        vertLines: { color: '#1e293b' },
        horzLines: { color: '#1e293b' },
      },
      width: chartContainerRef.current.clientWidth,
      height: 450,
      timeScale: {
        borderColor: '#334155',
        timeVisible: true,
        secondsVisible: false,
      },
      rightPriceScale: {
        borderColor: '#334155',
      },
      crosshair: {
        mode: 1, // Magnet mode برای چسبیدن نشانگر به کندل‌ها
      },
    });

    // 2. افزودن سری کندل‌استیک (سازگار با نسخه 5 کتابخانه lightweight-charts)
    const candlestickSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#10b981',       // emerald-500 (کندل صعودی)
      downColor: '#f43f5e',     // rose-500 (کندل نزولی)
      borderVisible: false,
      wickUpColor: '#10b981',
      wickDownColor: '#f43f5e',
    });

    // 3. بارگذاری داده‌های تاریخی اولیه
    const formattedData: CandlestickData<Time>[] = initialCandles.map((c) => ({
      time: c.time as Time,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));

    candlestickSeries.setData(formattedData);

    if (formattedData.length > 0) {
      lastCandleRef.current = { ...formattedData[formattedData.length - 1] };
    }

    chart.timeScale().fitContent();

    chartRef.current = chart;
    candleSeriesRef.current = candlestickSeries;

    // 4. مدیریت تغییر سایز ریسپانسیو با ResizeObserver
    const resizeObserver = new ResizeObserver((entries) => {
      if (entries.length === 0 || !chartRef.current) return;
      const newWidth = entries[0].contentRect.width;
      chartRef.current.applyOptions({ width: newWidth });
    });

    resizeObserver.observe(chartContainerRef.current);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
    };
  }, [initialCandles]);

  // 5. اتصال مستقیم به Zustand بدون ایجاد Re-render در React
  useEffect(() => {
    const unsubscribe = useMarketStore.subscribe((state, prevState) => {
      const tick = state.ticks[isin];
      const prevTick = prevState.ticks[isin];

      // اگر قیمتی برای این نماد تغییر نکرده بود، خارج شو
      if (!tick || tick === prevTick || !candleSeriesRef.current || !lastCandleRef.current) {
        return;
      }

      const currentPrice = tick.lastPrice;
      const currentCandle = lastCandleRef.current;

      // محاسبه سقف، کف و قیمت پایانی جدید کندل جاری
      const updatedCandle: CandlestickData<Time> = {
        time: currentCandle.time,
        open: currentCandle.open,
        high: Math.max(currentCandle.high, currentPrice),
        low: Math.min(currentCandle.low, currentPrice),
        close: currentPrice,
      };

      lastCandleRef.current = updatedCandle;

      // آپدیت مستقیم Canvas با سرعت 60fps
      candleSeriesRef.current.update(updatedCandle);
    });

    return () => unsubscribe();
  }, [isin]);

  return (
    <div className="w-full rounded-xl border border-slate-800 bg-slate-900 p-3 shadow-lg">
      <div className="mb-2 flex items-center justify-between px-2 text-xs text-slate-400">
        <span>نمودار تکنیکال لحظه‌ای</span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
          متصل به جریان زنده بازار
        </span>
      </div>
      {/* کانتینر اصلی Canvas */}
      <div ref={chartContainerRef} className="w-full" />
    </div>
  );
}