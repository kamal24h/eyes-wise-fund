namespace EyesWise.RealTime.Contracts;

public interface IMarketClient
{
    /// <summary>
    /// ارسال تیک لحظه‌ای یک نماد به کلاینت‌های عضو گروه آن نماد
    /// </summary>
    Task ReceiveTick(MarketTickDto tick);

    /// <summary>
    /// اطلاع‌رسانی وضعیت کلی بازار (باز، بسته، پیش‌گشایش)
    /// </summary>
    Task ReceiveMarketStatus(string status, long serverTimestamp);
}