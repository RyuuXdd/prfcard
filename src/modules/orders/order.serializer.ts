import type {
  OrderEventRecord,
  OrderItemIgnHistoryRecord,
  PublicOrderItemRecord,
  PublicOrderRecord,
  RefundRecordDto,
  SellerOrderItemRecord,
  SellerOrderRecord,
} from "./order.service";

export interface SerializedRefundRecord
  extends Omit<RefundRecordDto, "createdAt"> {
  createdAt: string;
}

export interface SerializedIgnHistory
  extends Omit<OrderItemIgnHistoryRecord, "changedAt"> {
  changedAt: string;
}

export interface SerializedOrderEvent
  extends Omit<OrderEventRecord, "createdAt"> {
  createdAt: string;
}

export interface SerializedPublicOrderItem
  extends Omit<PublicOrderItemRecord, "ignHistory"> {
  ignHistory: SerializedIgnHistory[];
}

export interface SerializedPublicOrder
  extends Omit<
    PublicOrderRecord,
    | "expiresAt"
    | "paidAt"
    | "cancelledAt"
    | "expiredAt"
    | "createdAt"
    | "items"
    | "events"
    | "refundRecords"
  > {
  expiresAt: string;
  paidAt: string | null;
  cancelledAt: string | null;
  expiredAt: string | null;
  createdAt: string;
  items: SerializedPublicOrderItem[];
  events: SerializedOrderEvent[];
  refundRecords: SerializedRefundRecord[];
}

export interface SerializedSellerOrderItem
  extends Omit<SellerOrderItemRecord, "ignHistory"> {
  ignHistory: SerializedIgnHistory[];
}

export interface SerializedSellerOrder
  extends Omit<
    SellerOrderRecord,
    | "expiresAt"
    | "paidAt"
    | "cancelledAt"
    | "expiredAt"
    | "createdAt"
    | "items"
    | "events"
    | "refundRecords"
  > {
  expiresAt: string;
  paidAt: string | null;
  cancelledAt: string | null;
  expiredAt: string | null;
  createdAt: string;
  items: SerializedSellerOrderItem[];
  events: SerializedOrderEvent[];
  refundRecords: SerializedRefundRecord[];
}

function serializeIgnHistory(
  entries: OrderItemIgnHistoryRecord[],
): SerializedIgnHistory[] {
  return entries.map((entry) => ({
    ...entry,
    changedAt: entry.changedAt.toISOString(),
  }));
}

function serializeEvents(events: OrderEventRecord[]): SerializedOrderEvent[] {
  return events.map((event) => ({
    ...event,
    createdAt: event.createdAt.toISOString(),
  }));
}

function serializeOrderTimestamps(order: {
  expiresAt: Date;
  paidAt: Date | null;
  cancelledAt: Date | null;
  expiredAt: Date | null;
  createdAt: Date;
}) {
  return {
    expiresAt: order.expiresAt.toISOString(),
    paidAt: order.paidAt ? order.paidAt.toISOString() : null,
    cancelledAt: order.cancelledAt ? order.cancelledAt.toISOString() : null,
    expiredAt: order.expiredAt ? order.expiredAt.toISOString() : null,
    createdAt: order.createdAt.toISOString(),
  };
}

function serializeRefundRecords(
  records: RefundRecordDto[],
): SerializedRefundRecord[] {
  return records.map((rec) => ({
    ...rec,
    createdAt: rec.createdAt.toISOString(),
  }));
}

export function serializePublicOrder(
  order: PublicOrderRecord,
): SerializedPublicOrder {
  return {
    ...order,
    ...serializeOrderTimestamps(order),
    items: order.items.map((item) => ({
      ...item,
      ignHistory: serializeIgnHistory(item.ignHistory),
    })),
    events: serializeEvents(order.events),
    refundRecords: serializeRefundRecords(order.refundRecords),
  };
}

export function serializeSellerOrder(
  order: SellerOrderRecord,
): SerializedSellerOrder {
  return {
    ...order,
    ...serializeOrderTimestamps(order),
    items: order.items.map((item) => ({
      ...item,
      ignHistory: serializeIgnHistory(item.ignHistory),
    })),
    events: serializeEvents(order.events),
    refundRecords: serializeRefundRecords(order.refundRecords),
  };
}
