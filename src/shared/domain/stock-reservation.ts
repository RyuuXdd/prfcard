export function activeStockReservationWhere(now: Date) {
  return {
    status: "ACTIVE" as const,
    expiresAt: { gt: now },
  };
}

export function computeUnreservedGifts(
  remainingGifts: number,
  activeReservedCount: number,
): number {
  return Math.max(0, remainingGifts - activeReservedCount);
}
