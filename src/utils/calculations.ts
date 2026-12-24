export function calculateOutstandingPrincipal(
  capitalDeployedNgn: number,
  totalRepaidNgn: number,
): number {
  return Math.max(0, Number((capitalDeployedNgn - totalRepaidNgn).toFixed(2)));
}

export function calculateProcurementDeviationPct(
  expectedMt: number,
  verifiedActualMt: number,
): number {
  if (expectedMt <= 0) return 0;
  return Number(
    (((expectedMt - verifiedActualMt) / expectedMt) * 100).toFixed(2),
  );
}

export function calculateEstimatedMarginPct(
  procurementUnitPriceNgn: number | null,
  referenceSellingPriceNgn: number | null,
): number | null {
  if (
    !procurementUnitPriceNgn ||
    !referenceSellingPriceNgn ||
    procurementUnitPriceNgn <= 0
  ) {
    return null;
  }
  return Number(
    (
      ((referenceSellingPriceNgn - procurementUnitPriceNgn) /
        referenceSellingPriceNgn) *
      100
    ).toFixed(2),
  );
}
