# src/analytics-python/app/core/config.py
import os
from dataclasses import dataclass

REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379")
STREAM_KEY = "stream:market:raw"
CONSUMER_GROUP = "eyeswise_analytics_group"
PUBSUB_CHANNEL = "market:updates"

ORDERBOOK_CHANNEL = "market:orderbook"

@dataclass
class SymbolSeed:
    isin: str
    ticker: str
    base_price: float
    base_volume: int

# منطبق با نمادهای تزریق‌شده در DatabaseSeeder سمت دات‌نت
SEED_SYMBOLS = [
    SymbolSeed("IRO1FOLD0001", "فولاد", 4200.0, 45_000_000),
    SymbolSeed("IRO1IKCO0001", "خودرو", 2850.0, 120_000_000),
    SymbolSeed("IRO1PNES0001", "شپنا", 6100.0, 38_000_000),
    SymbolSeed("IRO1BMLT0001", "وبملت", 3400.0, 65_000_000),
    SymbolSeed("IRO1MSMI0001", "فملی", 7500.0, 30_000_000),
]