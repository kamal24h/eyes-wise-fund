using MessagePack;

namespace EyesWise.RealTime.Contracts;

[MessagePackObject]
public record MarketTickDto(
    [property: Key(0)] string Isin,
    [property: Key(1)] double LastPrice,
    [property: Key(2)] long Volume,
    [property: Key(3)] float BuyerPower,
    [property: Key(4)] long Timestamp
);