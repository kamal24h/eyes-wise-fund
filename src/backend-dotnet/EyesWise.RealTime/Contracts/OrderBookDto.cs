using MessagePack;

namespace EyesWise.RealTime.Contracts;

[MessagePackObject]
public record OrderBookLevelDto(
    [property: Key(0)] int Count,
    [property: Key(1)] long Volume,
    [property: Key(2)] double Price
);

[MessagePackObject]
public record OrderBookDto(
    [property: Key(0)] string Isin,
    [property: Key(1)] List<OrderBookLevelDto> Bids, // 5 مظنه خرید
    [property: Key(2)] List<OrderBookLevelDto> Asks  // 5 مظنه فروش
);