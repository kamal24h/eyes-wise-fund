namespace EyesWise.RealTime.Contracts;

public interface IMarketClient
{
    /// <summary>
    /// ارسال تیک لحظه‌ای یک نماد به کلاینت‌های عضو گروه آن نماد
    /// </summary>
    Task ReceiveTick(MarketTickDto tick);
    /// <summary>
    /// ارسال لیست سفارش یک نماد به کلاینت‌های عضو گروه آن نماد
    /// </summary>
    Task ReceiveOrderBook(OrderBookDto orderBook); // ✅ متد جدید
    /// <summary>
    /// اطلاع‌رسانی وضعیت کلی بازار (باز، بسته، پیش‌گشایش)
    /// </summary>
    Task ReceiveMarketStatus(string status, long serverTimestamp);
}