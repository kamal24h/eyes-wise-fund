namespace EyesWise.Domain.Entities;

public class DailyCandle
{
    public int SymbolId { get; set; }
    public DateOnly TradeDate { get; set; }           // کلید پارتیشن‌بندی و مرتب‌سازی
    public double Open { get; set; }
    public double High { get; set; }
    public double Low { get; set; }
    public double Close { get; set; }
    public double FinalPrice { get; set; }            // قیمت پایانی
    public long Volume { get; set; }                  // حجم معاملات
    public decimal Value { get; set; }                // ارزش معاملات (ریال)
    public int TradeCount { get; set; }               // تعداد معاملات
}