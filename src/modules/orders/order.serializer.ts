import type {
  OrderEventRecord,
  OrderItemIgnHistoryRecord,
  PublicOrderItemRecord,
  PublicOrderRecord,
  PublicRefundRecordDto,
  RefundRecordDto,
  SellerOrderItemRecord,
  SellerOrderRecord,
} from "./order.service";

export interface SerializedPublicRefundRecord
  extends Omit<PublicRefundRecordDto, "createdAt"> {
  createdAt: string;
}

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
  refundRecords: SerializedPublicRefundRecord[];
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

export function serializeRefundRecord(
  record: RefundRecordDto,
): SerializedRefundRecord {
  return {
    ...record,
    createdAt: record.createdAt.toISOString(),
  };
}

function serializePublicRefundRecord(
  record: PublicRefundRecordDto,
): SerializedPublicRefundRecord {
  return {
    ...record,
    createdAt: record.createdAt.toISOString(),
  };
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
    refundRecords: order.refundRecords.map(serializePublicRefundRecord),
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
    refundRecords: order.refundRecords.map(serializeRefundRecord),
  };
}
