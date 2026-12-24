import {
  COMMODITIES,
  COMMODITY_SYMBOLS,
  DEFAULT_FX_NGN_PER_USD,
  OUTBOUND_HTTP_TIMEOUT_MS,
} from "../config/constants";
import { env } from "../config/env";
import type { CommodityMarketQuote } from "../types";
import { logger } from "./logger";

interface CommodityPriceApiResponse {
  success?: boolean;
  timestamp?: number;
  base?: string;
  rates?: Record<string, number>;
}

interface FxApiResponse {
  result?: string;
  rates?: Record<string, number>;
}

const SIMULATED_QUOTES: Record<
  string,
  { symbol: string; priceUsd: number; unit: string; source: string }
> = {
  [COMMODITIES.SESAME]: {
    symbol: COMMODITY_SYMBOLS.SESAME,
    priceUsd: 1620,
    unit: "USD / Metric Tonne",
    source: "Simulated Regional Reference Feed",
  },
  [COMMODITIES.SOYBEANS]: {
    symbol: COMMODITY_SYMBOLS.SOYBEANS,
    priceUsd: 462.5,
    unit: "USD / Metric Tonne",
    source: "Simulated Reference Feed (Fallback)",
  },
  [COMMODITIES.LITHIUM]: {
    symbol: COMMODITY_SYMBOLS.LITHIUM,
    priceUsd: 11250,
    unit: "USD / Metric Tonne",
    source: "Simulated Reference Feed (Fallback)",
  },
};

export async function fetchUsdToNgnRate(): Promise<number> {
  try {
    const response = await fetch(env.FX_API_URL, {
      signal: AbortSignal.timeout(OUTBOUND_HTTP_TIMEOUT_MS),
    });
    if (!response.ok) return DEFAULT_FX_NGN_PER_USD;
    const payload = (await response.json()) as FxApiResponse;
    const ngn = payload.rates?.NGN;
    return typeof ngn === "number" && ngn > 0 ? ngn : DEFAULT_FX_NGN_PER_USD;
  } catch (err: unknown) {
    logger.warn(
      { err: err instanceof Error ? err.message : "FX fetch failed" },
      "fx_fallback",
    );
    return DEFAULT_FX_NGN_PER_USD;
  }
}

export async function fetchExternalCommodityQuotes(): Promise<
  CommodityMarketQuote[]
> {
  const fxRateNgn = await fetchUsdToNgnRate();
  const nowIso = new Date().toISOString();

  let liveRates: Record<string, number> = {};
  let liveFetched = false;

  if (env.COMMODITY_PRICE_API_KEY) {
    try {
      const url = `${env.COMMODITY_PRICE_API_URL}?symbols=${COMMODITY_SYMBOLS.SOYBEANS},${COMMODITY_SYMBOLS.LITHIUM}`;
      const response = await fetch(url, {
        headers: { "x-api-key": env.COMMODITY_PRICE_API_KEY },
        signal: AbortSignal.timeout(OUTBOUND_HTTP_TIMEOUT_MS),
      });

      if (response.ok) {
        const data = (await response.json()) as CommodityPriceApiResponse;
        logger.info(
          { status: response.status, success: data.success, rates: data.rates },
          "commodity_api_response",
        );
        if (data.success && data.rates) {
          liveRates = data.rates;
          liveFetched = true;
        }
      } else {
        logger.warn({ status: response.status }, "commodity_api_http_error");
      }
    } catch (err: unknown) {
      logger.warn(
        {
          err: err instanceof Error ? err.message : "CommodityPriceAPI failed",
        },
        "commodity_api_fallback",
      );
    }
  }

  const soybeanLive = liveRates[COMMODITY_SYMBOLS.SOYBEANS];
  const lithiumLive = liveRates[COMMODITY_SYMBOLS.LITHIUM];

  const soybeanUsd =
    liveFetched && typeof soybeanLive === "number" && soybeanLive > 0
      ? Number((soybeanLive * 0.367437).toFixed(2))
      : SIMULATED_QUOTES[COMMODITIES.SOYBEANS].priceUsd;

  const lithiumUsd =
    liveFetched && typeof lithiumLive === "number" && lithiumLive > 0
      ? Number(lithiumLive.toFixed(2))
      : SIMULATED_QUOTES[COMMODITIES.LITHIUM].priceUsd;

  const sesameUsd = SIMULATED_QUOTES[COMMODITIES.SESAME].priceUsd;

  return [
    {
      commodity: COMMODITIES.SESAME,
      symbol: COMMODITY_SYMBOLS.SESAME,
      priceUsd: sesameUsd,
      priceNgn: Math.round(sesameUsd * fxRateNgn),
      fxRateNgn,
      unit: SIMULATED_QUOTES[COMMODITIES.SESAME].unit,
      currency: "USD / NGN",
      source: SIMULATED_QUOTES[COMMODITIES.SESAME].source,
      isSimulated: true,
      isStale: false,
      fetchedAt: nowIso,
    },
    {
      commodity: COMMODITIES.SOYBEANS,
      symbol: COMMODITY_SYMBOLS.SOYBEANS,
      priceUsd: soybeanUsd,
      priceNgn: Math.round(soybeanUsd * fxRateNgn),
      fxRateNgn,
      unit: SIMULATED_QUOTES[COMMODITIES.SOYBEANS].unit,
      currency: "USD / NGN",
      source:
        liveFetched && typeof soybeanLive === "number"
          ? "CommodityPriceAPI"
          : SIMULATED_QUOTES[COMMODITIES.SOYBEANS].source,
      isSimulated: !(liveFetched && typeof soybeanLive === "number"),
      isStale: false,
      fetchedAt: nowIso,
    },
    {
      commodity: COMMODITIES.LITHIUM,
      symbol: COMMODITY_SYMBOLS.LITHIUM,
      priceUsd: lithiumUsd,
      priceNgn: Math.round(lithiumUsd * fxRateNgn),
      fxRateNgn,
      unit: SIMULATED_QUOTES[COMMODITIES.LITHIUM].unit,
      currency: "USD / NGN",
      source:
        liveFetched && typeof lithiumLive === "number"
          ? "CommodityPriceAPI"
          : SIMULATED_QUOTES[COMMODITIES.LITHIUM].source,
      isSimulated: !(liveFetched && typeof lithiumLive === "number"),
      isStale: false,
      fetchedAt: nowIso,
    },
  ];
}
