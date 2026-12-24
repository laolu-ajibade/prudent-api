import type { CommodityMarketQuote } from "../../../types";

export interface MarketPricesResponseDto {
  quotes: CommodityMarketQuote[];
  lastSyncedAt: string;
}
