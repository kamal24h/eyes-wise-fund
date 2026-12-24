import * as signalR from '@microsoft/signalr';
import { MessagePackHubProtocol } from '@microsoft/signalr-protocol-msgpack';
import { useMarketStore } from '@/store/useMarketStore';
import { MarketTick, OrderBookLevel } from '@/types/market';

function resolveHubUrl(): string {
  if (process.env.NEXT_PUBLIC_HUB_URL) {
    return process.env.NEXT_PUBLIC_HUB_URL;
  }
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/hubs/market`;
  }
  return 'http://localhost:5000/hubs/market';
}

class MarketSignalRService {
  private connection: signalR.HubConnection | null = null;
  private subscribedIsins = new Set<string>();

  public async start(): Promise<void> {
    if (this.connection) return;

    const hubUrl = resolveHubUrl();

    this.connection = new signalR.HubConnectionBuilder()
      .withUrl(hubUrl, {
        skipNegotiation: true, // اتصال مستقیم با WebSocket برای کاهش تاخیر
        transport: signalR.HttpTransportType.WebSockets,
      })
      .withHubProtocol(new MessagePackHubProtocol()) // فعال‌سازی پروتکل باینری
      .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
      .configureLogging(signalR.LogLevel.Warning)
      .build();

    // دریافت پیام باینری از سرور (آرایه مرتب طبق [Key(0..4)] در C#)
    this.connection.on('ReceiveTick', (rawPayload: unknown) => {
      const tick = this.parsePayload(rawPayload);
      if (tick) {
        useMarketStore.getState().upsertTick(tick);
      }
    });

    this.connection.on('ReceiveOrderBook', (rawPayload: unknown) => {
      if (!Array.isArray(rawPayload) || rawPayload.length < 3) return;

      const mapLevels = (rows: unknown): OrderBookLevel[] =>
        Array.isArray(rows)
          ? rows.map((r) => ({
              count: Number(r[0]),
              volume: Number(r[1]),
              price: Number(r[2]),
            }))
          : [];

      useMarketStore.getState().upsertOrderBook({
        isin: String(rawPayload[0]),
        bids: mapLevels(rawPayload[1]),
        asks: mapLevels(rawPayload[2]),
      });
    });

    this.connection.onreconnecting(() => {
      useMarketStore.getState().setConnectionStatus(false);
    });

    this.connection.onreconnected(async () => {
      useMarketStore.getState().setConnectionStatus(true);
      // عضویت مجدد در گروه‌های قبلی پس از قطع و وصل شدن شبکه
      if (this.subscribedIsins.size > 0) {
        const current = Array.from(this.subscribedIsins);
        for (let i = 0; i < current.length; i += 50) {
          await this.connection!.invoke('SubscribeToWatchlist', current.slice(i, i + 50));
        }
      }
    });

    this.connection.onclose(() => {
      useMarketStore.getState().setConnectionStatus(false);
    });

    try {
      await this.connection.start();
      useMarketStore.getState().setConnectionStatus(true);
    } catch (err) {
      console.error('خطا در اتصال به SignalR Hub:', err);
    }
  }

  public async subscribeToSymbol(isin: string): Promise<void> {
    this.subscribedIsins.add(isin);
    if (this.connection?.state === signalR.HubConnectionState.Connected) {
      await this.connection.invoke('SubscribeToSymbol', isin);
    }
  }

  public async unsubscribeFromSymbol(isin: string): Promise<void> {
    this.subscribedIsins.delete(isin);
    if (this.connection?.state === signalR.HubConnectionState.Connected) {
      await this.connection.invoke('UnsubscribeFromSymbol', isin);
    }
  }

  public async subscribeToWatchlist(isins: string[]): Promise<void> {
    isins.forEach((id) => this.subscribedIsins.add(id));
    if (this.connection?.state === signalR.HubConnectionState.Connected) {
      for (let i = 0; i < isins.length; i += 50) {
        const batch = isins.slice(i, i + 50).filter(id => this.subscribedIsins.has(id));
        if (batch.length) await this.connection.invoke('SubscribeToWatchlist', batch);
      }
    }
  }

  public async unsubscribeWatchlist(isins: string[]): Promise<void> {
    isins.forEach(id => this.subscribedIsins.delete(id));
    if (this.connection?.state === signalR.HubConnectionState.Connected) {
      for (let i = 0; i < isins.length; i += 50) {
        const batch = isins.slice(i, i + 50).filter(id => !this.subscribedIsins.has(id));
        if (batch.length) await this.connection.invoke('UnsubscribeFromWatchlist', batch);
      }
    }
  }

  // تبدیل آرایه باینری MessagePack به آبجکت استاندارد
  private parsePayload(payload: unknown): MarketTick | null {
    if (Array.isArray(payload) && payload.length >= 5) {
      return {
        isin: String(payload[0]),
        lastPrice: Number(payload[1]),
        volume: Number(payload[2]),
        buyerPower: Number(payload[3]),
        timestamp: Number(payload[4]),
      };
    }
    return null;
  }
}

// خروجی Singleton برای استفاده در کل اپلیکیشن
export const marketSignalR = new MarketSignalRService();