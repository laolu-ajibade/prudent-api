import {
  AlertSeverity,
  AlertStatus,
  type CommodityPriceCache,
  TransactionStatus,
} from "@prisma/client";
import {
  ALERT_TYPES,
  MARKET_CACHE_TTL_MS,
  PRICE_ADVERSE_DROP_THRESHOLD_PCT,
} from "../../../config/constants";
import { fetchExternalCommodityQuotes } from "../../../lib/commodityClient";
import { prisma } from "../../../lib/prisma";
import type { CommodityMarketQuote } from "../../../types";
import type { MarketPricesResponseDto } from "../dto/market.dto";

let activeRefreshPromise: Promise<CommodityMarketQuote[]> | null = null;

function mapCachedQuotes(
  cached: CommodityPriceCache[],
  isStale: boolean,
): MarketPricesResponseDto {
  return {
    quotes: cached.map((item) => ({
      commodity: item.commodity,
      symbol: item.symbol,
      priceUsd: item.priceUsd,
      priceNgn: item.priceNgn,
      fxRateNgn: item.fxRateNgn,
      unit: item.unit,
      currency: item.currency,
      source: item.source,
      isSimulated: item.isSimulated,
      isStale,
      fetchedAt: item.fetchedAt.toISOString(),
    })),
    lastSyncedAt: cached[0].fetchedAt.toISOString(),
  };
}

async function evaluateAdversePriceAlerts(
  quotes: CommodityMarketQuote[],
): Promise<void> {
  const quoteMap = new Map(
    quotes.map((q) => [q.commodity.toLowerCase(), q.priceNgn]),
  );

  const activeTransactions = await prisma.transaction.findMany({
    where: {
      status: { not: TransactionStatus.COMPLETED },
      procurementUnitPriceNgn: { not: null },
    },
    include: {
      riskAlerts: {
        where: {
          type: ALERT_TYPES.PRICE_MOVEMENT,
          status: AlertStatus.OPEN,
        },
        select: { id: true },
      },
    },
  });

  for (const txn of activeTransactions) {
    if (txn.riskAlerts.length > 0) continue;
    const marketNgn = quoteMap.get(txn.commodity.toLowerCase());
    const procNgn = txn.procurementUnitPriceNgn
      ? Number(txn.procurementUnitPriceNgn)
      : 0;
    if (!marketNgn || procNgn <= 0) continue;

    const dropPct = ((procNgn - marketNgn) / procNgn) * 100;
    if (dropPct > PRICE_ADVERSE_DROP_THRESHOLD_PCT) {
      await prisma.riskAlert.create({
        data: {
          transactionId: txn.id,
          type: ALERT_TYPES.PRICE_MOVEMENT,
          severity: dropPct >= 20 ? AlertSeverity.HIGH : AlertSeverity.MEDIUM,
          title: `Adverse ${txn.commodity} Price Movement (-${dropPct.toFixed(1)}%)`,
          message: `Prevailing market price (₦${marketNgn.toLocaleString()}/MT) is ${dropPct.toFixed(1)}% below contract procurement unit price (₦${procNgn.toLocaleString()}/MT).`,
          triggeredBy: "SYSTEM_MARKET_MONITOR",
        },
      });
    }
  }
}

async function syncMarketCache(): Promise<CommodityMarketQuote[]> {
  if (activeRefreshPromise) return activeRefreshPromise;

  activeRefreshPromise = (async () => {
    const freshQuotes = await fetchExternalCommodityQuotes();
    await prisma.$transaction(
      freshQuotes.map((quote) =>
        prisma.commodityPriceCache.upsert({
          where: { commodity: quote.commodity },
          update: {
            symbol: quote.symbol,
            priceUsd: quote.priceUsd,
            priceNgn: quote.priceNgn,
            fxRateNgn: quote.fxRateNgn,
            unit: quote.unit,
            currency: quote.currency,
            source: quote.source,
            isSimulated: quote.isSimulated,
            fetchedAt: new Date(quote.fetchedAt),
          },
          create: {
            commodity: quote.commodity,
            symbol: quote.symbol,
            priceUsd: quote.priceUsd,
            priceNgn: quote.priceNgn,
            fxRateNgn: quote.fxRateNgn,
            unit: quote.unit,
            currency: quote.currency,
            source: quote.source,
            isSimulated: quote.isSimulated,
            fetchedAt: new Date(quote.fetchedAt),
          },
        }),
      ),
    );

    await evaluateAdversePriceAlerts(freshQuotes);
    return freshQuotes;
  })();

  try {
    return await activeRefreshPromise;
  } finally {
    activeRefreshPromise = null;
  }
}

export async function getMarketPrices(
  forceRefresh = false,
): Promise<MarketPricesResponseDto> {
  const cached = await prisma.commodityPriceCache.findMany({
    orderBy: { commodity: "asc" },
  });

  const now = Date.now();
  const isFresh =
    cached.length >= 3 &&
    cached.every(
      (item) => now - item.fetchedAt.getTime() < MARKET_CACHE_TTL_MS,
    );

  if (!forceRefresh && isFresh) {
    return mapCachedQuotes(cached, false);
  }

  // Return stale cache immediately on normal loads and revalidate upstream in the background.
  if (!forceRefresh && cached.length >= 3) {
    void syncMarketCache().catch(() => {});
    return mapCachedQuotes(cached, true);
  }

  try {
    const freshQuotes = await syncMarketCache();
    return {
      quotes: freshQuotes,
      lastSyncedAt: freshQuotes[0]?.fetchedAt ?? new Date().toISOString(),
    };
  } catch {
    if (cached.length > 0) {
      return mapCachedQuotes(cached, true);
    }
    throw new Error("Unable to load market prices");
  }
}
