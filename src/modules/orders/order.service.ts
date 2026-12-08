import { randomBytes } from "node:crypto";
import type {
  GameServer as PrismaGameServer,
  OrderEventType,
  OrderItemStatus,
  OrderStatus,
  Prisma,
  PrismaClient,
  SalesChannel,
} from "@/generated/prisma/client";
import {
  fromPrismaGameServer,
  toPrismaGameServer,
} from "@/infrastructure/db/game-server.mapper";
import type { BuyerIgnUpdatedNotificationInput } from "@/modules/notifications/notification.schemas";
import type { SellerNotificationService } from "@/modules/notifications/notification.service";
import type { Clock } from "@/shared/clock/clock";
import type { GameServer } from "@/shared/domain/game-server";
import {
  activeStockReservationWhere,
  computeUnreservedGifts,
} from "@/shared/domain/stock-reservation";
import type { EmailPort } from "@/shared/ports/email.port";
import { entityIdSchema } from "@/shared/validation/id.schema";
import { recordOrderEvent, recordOrderEventsMany } from "./order-events";
import {
  buildVietQrPaymentInstructions,
  guestCheckoutSchema,
  guestOrderLookupSchema,
  isBuyerIgnEditable,
  isHolderAccountRevealAllowed,
  RESERVATION_TTL_MS,
  trackingTokenSchema,
  updateBuyerIgnSchema,
  type GuestCheckoutInput,
  type GuestOrderLookupInput,
  type UpdateBuyerIgnInput,
  type VietQrBankConfig,
  type VietQrPaymentInstructions,
} from "./order.schemas";

export type OrderErrorCode =
  | "OUT_OF_STOCK"
  | "PROFILE_CARD_NOT_FOUND"
  | "ORDER_NOT_FOUND"
  | "ORDER_ITEM_NOT_FOUND"
  | "ORDER_NOT_CANCELLABLE"
  | "ORDER_NOT_PENDING_PAYMENT"
  | "MANUAL_ORDER_REQUIRED"
  | "BUYER_IGN_LOCKED";

export class OrderError extends Error {
  public readonly code: OrderErrorCode;

  constructor(code: OrderErrorCode, message: string) {
    super(message);
    this.name = "OrderError";
    this.code = code;
  }
}

export interface OrderItemIgnHistoryRecord {
  id: string;
  previousIgn: string;
  newIgn: string;
  changedAt: Date;
}

export interface OrderEventRecord {
  id: string;
  orderItemId: string | null;
  eventType: OrderEventType;
  message: string;
  createdAt: Date;
}

export interface PublicRefundRecordDto {
  id: string;
  orderId: string;
  orderItemId: string | null;
  amount: number;
  currency: string;
  refundTransactionRef: string;
  reason: string;
  createdAt: Date;
}

export interface RefundRecordDto extends PublicRefundRecordDto {
  stockRestored: boolean;
  restoredCopies: number;
}

export interface PublicOrderItemRecord {
  id: string;
  profileCardId: string;
  cardTitleSnapshot: string;
  gameServer: GameServer;
  unitPrice: number;
  currency: string;
  buyerIgn: string;
  status: OrderItemStatus;
  holderAccountIgn: string | null;
  canEditBuyerIgn: boolean;
  ignHistory: OrderItemIgnHistoryRecord[];
}

export interface PublicOrderRecord {
  id: string;
  orderCode: string;
  trackingToken: string;
  salesChannel: SalesChannel;
  buyerEmail: string | null;
  notes: string;
  currency: string;
  totalAmount: number;
  status: OrderStatus;
  paymentMethod: string;
  expiresAt: Date;
  paidAt: Date | null;
  cancelledAt: Date | null;
  expiredAt: Date | null;
  createdAt: Date;
  holderAccountsRevealed: boolean;
  items: PublicOrderItemRecord[];
  events: OrderEventRecord[];
  refundRecords: PublicRefundRecordDto[];
  paymentInstructions: VietQrPaymentInstructions | null;
}

export interface SellerOrderItemRecord {
  id: string;
  profileCardId: string;
  cardInstanceId: string;
  holderAccountId: string;
  holderAccountIgn: string;
  cardTitleSnapshot: string;
  gameServer: GameServer;
  unitPrice: number;
  currency: string;
  buyerIgn: string;
  status: OrderItemStatus;
  ignHistory: OrderItemIgnHistoryRecord[];
}

export interface SellerOrderRecord {
  id: string;
  orderCode: string;
  trackingToken: string;
  salesChannel: SalesChannel;
  buyerEmail: string | null;
  buyerName: string | null;
  buyerDiscordId: string | null;
  notes: string;
  currency: string;
  totalAmount: number;
  status: OrderStatus;
  paymentMethod: string;
  expiresAt: Date;
  paidAt: Date | null;
  cancelledAt: Date | null;
  expiredAt: Date | null;
  createdAt: Date;
  items: SellerOrderItemRecord[];
  events: OrderEventRecord[];
  refundRecords: RefundRecordDto[];
}

export interface OrderServiceConfig {
  publicBaseUrl: string;
  vietqr: VietQrBankConfig;
}

interface LockedCardInstanceRow {
  id: string;
  profileCardId: string;
  holderAccountId: string;
  gameServer: PrismaGameServer;
  remainingGifts: number;
}

const ORDER_DETAIL_INCLUDE = {
  items: {
    orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }],
    include: {
      holderAccount: {
        select: { inGameName: true },
      },
      ignHistory: {
        orderBy: [{ changedAt: "asc" as const }, { id: "asc" as const }],
      },
    },
  },
  events: {
    orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }],
  },
  refundRecords: {
    orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }],
  },
} satisfies Prisma.OrderInclude;

type PrismaOrderDetail = Prisma.OrderGetPayload<{
  include: typeof ORDER_DETAIL_INCLUDE;
}>;

export function generateOrderCode(now: Date): string {
  const yy = String(now.getUTCFullYear()).slice(-2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");
  const rand = randomBytes(3).toString("hex").toUpperCase();
  return `PRF-${yy}${mm}${dd}-${rand}`;
}

export function generateTrackingToken(): string {
  return randomBytes(24).toString("hex");
}

function mapEvents(
  events: PrismaOrderDetail["events"],
): OrderEventRecord[] {
  return events.map((event) => ({
    id: event.id,
    orderItemId: event.orderItemId,
    eventType: event.eventType,
    message: event.message,
    createdAt: event.createdAt,
  }));
}

function mapIgnHistory(
  entries: PrismaOrderDetail["items"][number]["ignHistory"],
): OrderItemIgnHistoryRecord[] {
  return entries.map((entry) => ({
    id: entry.id,
    previousIgn: entry.previousIgn,
    newIgn: entry.newIgn,
    changedAt: entry.changedAt,
  }));
}

function mapPublicRefundRecords(
  records: PrismaOrderDetail["refundRecords"],
): PublicRefundRecordDto[] {
  return records.map((rec) => ({
    id: rec.id,
    orderId: rec.orderId,
    orderItemId: rec.orderItemId,
    amount: rec.amount,
    currency: rec.currency,
    refundTransactionRef: rec.refundTransactionRef,
    reason: rec.reason,
    createdAt: rec.createdAt,
  }));
}

function mapSellerRefundRecords(
  records: PrismaOrderDetail["refundRecords"],
): RefundRecordDto[] {
  return records.map((rec) => ({
    id: rec.id,
    orderId: rec.orderId,
    orderItemId: rec.orderItemId,
    amount: rec.amount,
    currency: rec.currency,
    refundTransactionRef: rec.refundTransactionRef,
    reason: rec.reason,
    stockRestored: rec.stockRestored,
    restoredCopies: rec.restoredCopies,
    createdAt: rec.createdAt,
  }));
}

function mapOrderBase(row: PrismaOrderDetail) {
  return {
    id: row.id,
    orderCode: row.orderCode,
    trackingToken: row.trackingToken,
    salesChannel: row.salesChannel,
    buyerEmail: row.buyerEmail,
    notes: row.notes,
    currency: row.currency,
    totalAmount: row.totalAmount,
    status: row.status,
    paymentMethod: row.paymentMethod,
    expiresAt: row.expiresAt,
    paidAt: row.paidAt,
    cancelledAt: row.cancelledAt,
    expiredAt: row.expiredAt,
    createdAt: row.createdAt,
    events: mapEvents(row.events),
  };
}

function mapPublicOrder(
  row: PrismaOrderDetail,
  vietqrConfig: VietQrBankConfig,
): PublicOrderRecord {
  const revealHolders = isHolderAccountRevealAllowed(row.status);

  return {
    ...mapOrderBase(row),
    holderAccountsRevealed: revealHolders,
    refundRecords: mapPublicRefundRecords(row.refundRecords),
    items: row.items.map((item) => {
      const revealItemHolder = isHolderAccountRevealAllowed(
        row.status,
        item.status,
      );
      return {
        id: item.id,
        profileCardId: item.profileCardId,
        cardTitleSnapshot: item.cardTitleSnapshot,
        gameServer: fromPrismaGameServer(item.gameServer),
        unitPrice: item.unitPrice,
        currency: item.currency,
        buyerIgn: item.buyerIgn,
        status: item.status,
        holderAccountIgn: revealItemHolder
          ? item.holderAccount.inGameName
          : null,
        canEditBuyerIgn: isBuyerIgnEditable(row.status, item.status),
        ignHistory: mapIgnHistory(item.ignHistory),
      };
    }),
    paymentInstructions:
      row.status === "PENDING_PAYMENT" && row.paymentMethod === "VIETQR"
        ? buildVietQrPaymentInstructions(
            { orderCode: row.orderCode, amountVnd: row.totalAmount },
            vietqrConfig,
          )
        : null,
  };
}

function mapSellerOrder(row: PrismaOrderDetail): SellerOrderRecord {
  return {
    ...mapOrderBase(row),
    buyerName: row.buyerName,
    buyerDiscordId: row.buyerDiscordId,
    refundRecords: mapSellerRefundRecords(row.refundRecords),
    items: row.items.map((item) => ({
      id: item.id,
      profileCardId: item.profileCardId,
      cardInstanceId: item.cardInstanceId,
      holderAccountId: item.holderAccountId,
      holderAccountIgn: item.holderAccount.inGameName,
      cardTitleSnapshot: item.cardTitleSnapshot,
      gameServer: fromPrismaGameServer(item.gameServer),
      unitPrice: item.unitPrice,
      currency: item.currency,
      buyerIgn: item.buyerIgn,
      status: item.status,
      ignHistory: mapIgnHistory(item.ignHistory),
    })),
  };
}

export class OrderService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
    private readonly emailPort: EmailPort,
    private readonly config: OrderServiceConfig,
    private readonly notificationService?: SellerNotificationService,
  ) {}

  async expireOverdueOrders(
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    if (tx) {
      return this.expireOverdueOrdersInTx(tx);
    }
    return this.prisma.$transaction((innerTx) =>
      this.expireOverdueOrdersInTx(innerTx),
    );
  }

  private async expireOverdueOrdersInTx(
    tx: Prisma.TransactionClient,
  ): Promise<number> {
    const now = this.clock.now();

    const overdueOrders = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "order"
      WHERE "status" = 'PENDING_PAYMENT'
        AND "expiresAt" <= ${now}
      FOR UPDATE SKIP LOCKED
    `;

    if (overdueOrders.length === 0) {
      return 0;
    }

    const orderIds = overdueOrders.map((o) => o.id);

    await tx.stockReservation.updateMany({
      where: {
        orderId: { in: orderIds },
        status: "ACTIVE",
      },
      data: {
        status: "EXPIRED",
        releasedAt: now,
        updatedAt: now,
      },
    });

    const updated = await tx.order.updateMany({
      where: {
        id: { in: orderIds },
        status: "PENDING_PAYMENT",
      },
      data: {
        status: "EXPIRED",
        expiredAt: now,
        updatedAt: now,
      },
    });

    await recordOrderEventsMany(
      tx,
      orderIds.map((orderId) => ({
        orderId,
        eventType: "ORDER_EXPIRED",
        createdAt: now,
      })),
    );

    return updated.count;
  }

  async createWebsiteGuestOrder(
    input: GuestCheckoutInput,
    options?: { buyerUserId?: string | null },
  ): Promise<PublicOrderRecord> {
    const parsed = guestCheckoutSchema.parse(input);
    const linkedBuyerUserId = options?.buyerUserId
      ? entityIdSchema.parse(options.buyerUserId)
      : null;
    const now = this.clock.now();
    const expiresAt = new Date(now.getTime() + RESERVATION_TTL_MS);

    const uniqueCardIds = [
      ...new Set(parsed.items.map((item) => item.profileCardId)),
    ].sort();

    const createdOrder = await this.prisma.$transaction(async (tx) => {
      await this.expireOverdueOrders(tx);

      const cards = await tx.profileCard.findMany({
        where: {
          id: { in: uniqueCardIds },
          archivedAt: null,
        },
        select: {
          id: true,
          title: true,
          priceVnd: true,
        },
      });

      const cardMap = new Map(cards.map((c) => [c.id, c]));
      for (const cardId of uniqueCardIds) {
        if (!cardMap.has(cardId)) {
          throw new OrderError(
            "PROFILE_CARD_NOT_FOUND",
            "One or more selected Profile Cards are no longer available.",
          );
        }
      }

      // Lock all active CardInstances for requested cards in deterministic ID order (prevents deadlocks)
      const lockedInstances = await tx.$queryRaw<LockedCardInstanceRow[]>`
        SELECT ci."id", ci."profileCardId", ci."holderAccountId", ci."gameServer", ci."remainingGifts"
        FROM "card_instance" ci
        INNER JOIN "holder_account" ha ON ha."id" = ci."holderAccountId"
        INNER JOIN "profile_card" pc ON pc."id" = ci."profileCardId"
        WHERE ci."archivedAt" IS NULL
          AND ha."archivedAt" IS NULL
          AND pc."archivedAt" IS NULL
          AND ci."profileCardId" = ANY(${uniqueCardIds}::text[])
        ORDER BY ci."id" ASC
        FOR UPDATE OF ci
      `;

      const lockedIds = lockedInstances.map((row) => row.id);
      const activeReservationCounts = new Map<string, number>();

      if (lockedIds.length > 0) {
        const grouped = await tx.stockReservation.groupBy({
          by: ["cardInstanceId"],
          where: {
            cardInstanceId: { in: lockedIds },
            ...activeStockReservationWhere(now),
          },
          _count: { _all: true },
        });
        for (const row of grouped) {
          activeReservationCounts.set(row.cardInstanceId, row._count._all);
        }
      }

      const availablePool = lockedInstances.map((inst) => ({
        ...inst,
        available: computeUnreservedGifts(
          inst.remainingGifts,
          activeReservationCounts.get(inst.id) ?? 0,
        ),
      }));

      const allocations: Array<{
        profileCardId: string;
        cardTitleSnapshot: string;
        cardInstanceId: string;
        holderAccountId: string;
        gameServer: PrismaGameServer;
        unitPrice: number;
        buyerIgn: string;
      }> = [];

      for (const item of parsed.items) {
        const card = cardMap.get(item.profileCardId)!;
        const prismaServer = toPrismaGameServer(item.gameServer);
        const match = availablePool.find(
          (candidate) =>
            candidate.profileCardId === item.profileCardId &&
            candidate.gameServer === prismaServer &&
            candidate.available > 0,
        );

        if (!match) {
          throw new OrderError(
            "OUT_OF_STOCK",
            `Out of Stock / Temporarily Unavailable for "${card.title}" on ${item.gameServer}.`,
          );
        }

        match.available -= 1;
        allocations.push({
          profileCardId: card.id,
          cardTitleSnapshot: card.title,
          cardInstanceId: match.id,
          holderAccountId: match.holderAccountId,
          gameServer: prismaServer,
          unitPrice: card.priceVnd,
          buyerIgn: item.buyerIgn,
        });
      }

      const totalAmount = allocations.reduce(
        (sum, entry) => sum + entry.unitPrice,
        0,
      );
      const orderCode = generateOrderCode(now);
      const trackingToken = generateTrackingToken();

      const order = await tx.order.create({
        data: {
          orderCode,
          trackingToken,
          salesChannel: "WEBSITE",
          userId: linkedBuyerUserId,
          buyerEmail: parsed.email,
          notes: parsed.notes,
          currency: "VND",
          totalAmount,
          status: "PENDING_PAYMENT",
          paymentMethod: "VIETQR",
          expiresAt,
          createdAt: now,
          updatedAt: now,
        },
      });

      for (const alloc of allocations) {
        const orderItem = await tx.orderItem.create({
          data: {
            orderId: order.id,
            profileCardId: alloc.profileCardId,
            cardInstanceId: alloc.cardInstanceId,
            holderAccountId: alloc.holderAccountId,
            gameServer: alloc.gameServer,
            cardTitleSnapshot: alloc.cardTitleSnapshot,
            unitPrice: alloc.unitPrice,
            currency: "VND",
            buyerIgn: alloc.buyerIgn,
            status: "PENDING_PAYMENT",
            createdAt: now,
            updatedAt: now,
          },
        });

        await tx.stockReservation.create({
          data: {
            orderId: order.id,
            orderItemId: orderItem.id,
            cardInstanceId: alloc.cardInstanceId,
            status: "ACTIVE",
            expiresAt,
            createdAt: now,
            updatedAt: now,
          },
        });
      }

      await recordOrderEvent(tx, {
        orderId: order.id,
        eventType: "ORDER_CREATED",
        createdAt: now,
      });

      return tx.order.findUniqueOrThrow({
        where: { id: order.id },
        include: ORDER_DETAIL_INCLUDE,
      });
    });

    const trackingUrl = `${this.config.publicBaseUrl.replace(/\/+$/, "")}/orders/${createdOrder.trackingToken}`;
    await this.emailPort
      .send({
        to: parsed.email,
        subject: `[prfcard] Order ${createdOrder.orderCode} — Tracking Link & VietQR Payment`,
        text: [
          `Thank you for ordering from prfcard!`,
          `Order Code: ${createdOrder.orderCode}`,
          `Total: ${createdOrder.totalAmount} VND (VietQR)`,
          `Reservation expires at: ${createdOrder.expiresAt.toISOString()}`,
          `Track your order here: ${trackingUrl}`,
        ].join("\n"),
      })
      .catch((error: unknown) => {
        console.warn(
          "[orders] Failed to send Order Tracking Link email:",
          error,
        );
      });

    return mapPublicOrder(createdOrder, this.config.vietqr);
  }

  async getOrderByTrackingToken(
    token: string,
  ): Promise<PublicOrderRecord | null> {
    const parsedToken = trackingTokenSchema.safeParse(token);
    if (!parsedToken.success) {
      return null;
    }

    await this.expireOverdueOrders();

    const row = await this.prisma.order.findUnique({
      where: { trackingToken: parsedToken.data },
      include: ORDER_DETAIL_INCLUDE,
    });

    return row ? mapPublicOrder(row, this.config.vietqr) : null;
  }

  async lookupOrderByEmailAndCode(
    input: GuestOrderLookupInput,
  ): Promise<PublicOrderRecord | null> {
    const parsed = guestOrderLookupSchema.parse(input);
    await this.expireOverdueOrders();

    const row = await this.prisma.order.findUnique({
      where: { orderCode: parsed.orderCode },
      include: ORDER_DETAIL_INCLUDE,
    });

    if (!row || !row.buyerEmail) {
      return null;
    }

    if (row.buyerEmail.toLowerCase() !== parsed.email) {
      return null;
    }

    return mapPublicOrder(row, this.config.vietqr);
  }

  private async lockOrderIdByTrackingToken(
    tx: Prisma.TransactionClient,
    validToken: string,
  ): Promise<string> {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "order"
      WHERE "trackingToken" = ${validToken}
      FOR UPDATE
    `;

    if (locked.length === 0) {
      throw new OrderError("ORDER_NOT_FOUND", "Order not found.");
    }

    return locked[0]!.id;
  }

  async updateOrderItemBuyerIgnByTrackingToken(
    token: string,
    orderItemId: string,
    input: UpdateBuyerIgnInput,
  ): Promise<PublicOrderRecord> {
    const validToken = trackingTokenSchema.parse(token);
    const validItemId = entityIdSchema.parse(orderItemId);
    const parsed = updateBuyerIgnSchema.parse(input);
    const now = this.clock.now();

    const txResult = await this.prisma.$transaction(async (tx) => {
      await this.expireOverdueOrders(tx);

      const lockedOrderId = await this.lockOrderIdByTrackingToken(
        tx,
        validToken,
      );

      const order = await tx.order.findUniqueOrThrow({
        where: { id: lockedOrderId },
        include: ORDER_DETAIL_INCLUDE,
      });

      const targetItem = order.items.find((item) => item.id === validItemId);
      if (!targetItem) {
        throw new OrderError(
          "ORDER_ITEM_NOT_FOUND",
          "Order Item not found in this Order.",
        );
      }

      if (!isBuyerIgnEditable(order.status, targetItem.status)) {
        const reason =
          order.status === "CANCELLED" || order.status === "REFUNDED"
            ? `Buyer IGN cannot be edited because this Order is ${order.status}.`
            : `Buyer IGN cannot be edited once an Order Item is ${targetItem.status}.`;
        throw new OrderError("BUYER_IGN_LOCKED", reason);
      }

      if (targetItem.buyerIgn === parsed.buyerIgn) {
        return {
          updatedOrder: order,
          notificationPayload: null as BuyerIgnUpdatedNotificationInput | null,
        };
      }

      const previousIgn = targetItem.buyerIgn;
      const serverName = fromPrismaGameServer(targetItem.gameServer);

      await tx.orderItem.update({
        where: { id: targetItem.id },
        data: {
          buyerIgn: parsed.buyerIgn,
          updatedAt: now,
        },
      });

      await tx.orderItemIgnHistory.create({
        data: {
          orderId: order.id,
          orderItemId: targetItem.id,
          previousIgn,
          newIgn: parsed.buyerIgn,
          changedAt: now,
        },
      });

      await recordOrderEvent(tx, {
        orderId: order.id,
        orderItemId: targetItem.id,
        eventType: "BUYER_IGN_UPDATED",
        message: `${targetItem.cardTitleSnapshot} (${serverName}): ${previousIgn} → ${parsed.buyerIgn}`,
        createdAt: now,
      });

      const updatedOrder = await tx.order.findUniqueOrThrow({
        where: { id: order.id },
        include: ORDER_DETAIL_INCLUDE,
      });

      return {
        updatedOrder,
        notificationPayload: {
          orderId: order.id,
          orderCode: order.orderCode,
          cardTitle: targetItem.cardTitleSnapshot,
          gameServer: serverName,
          previousIgn,
          newIgn: parsed.buyerIgn,
        } satisfies BuyerIgnUpdatedNotificationInput,
      };
    });

    if (this.notificationService && txResult.notificationPayload) {
      await this.notificationService.notifyBuyerIgnUpdated(
        txResult.notificationPayload,
      );
    }

    return mapPublicOrder(txResult.updatedOrder, this.config.vietqr);
  }

  async cancelUnpaidOrderByTrackingToken(
    token: string,
  ): Promise<PublicOrderRecord> {
    const validToken = trackingTokenSchema.parse(token);
    const now = this.clock.now();

    const updated = await this.prisma.$transaction(async (tx) => {
      await this.expireOverdueOrders(tx);

      const lockedOrderId = await this.lockOrderIdByTrackingToken(
        tx,
        validToken,
      );

      const existing = await tx.order.findUniqueOrThrow({
        where: { id: lockedOrderId },
      });

      if (existing.status !== "PENDING_PAYMENT") {
        throw new OrderError(
          "ORDER_NOT_CANCELLABLE",
          `Only unpaid Pending Payment orders can be cancelled immediately (current status: ${existing.status}).`,
        );
      }

      await tx.stockReservation.updateMany({
        where: { orderId: existing.id, status: "ACTIVE" },
        data: {
          status: "RELEASED",
          releasedAt: now,
          updatedAt: now,
        },
      });

      await tx.orderItem.updateMany({
        where: { orderId: existing.id },
        data: {
          status: "CANCELLED",
          updatedAt: now,
        },
      });

      await recordOrderEvent(tx, {
        orderId: existing.id,
        eventType: "ORDER_CANCELLED",
        message: "Buyer",
        createdAt: now,
      });

      return tx.order.update({
        where: { id: existing.id },
        data: {
          status: "CANCELLED",
          cancelledAt: now,
          updatedAt: now,
        },
        include: ORDER_DETAIL_INCLUDE,
      });
    });

    return mapPublicOrder(updated, this.config.vietqr);
  }

  async listOrdersForBuyer(userId: string): Promise<PublicOrderRecord[]> {
    const validUserId = entityIdSchema.parse(userId);
    await this.expireOverdueOrders();

    // Strictly query by linked userId (never by unverified buyerEmail) to prevent order hijacking.
    const rows = await this.prisma.order.findMany({
      where: { userId: validUserId },
      include: ORDER_DETAIL_INCLUDE,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });

    return rows.map((row) => mapPublicOrder(row, this.config.vietqr));
  }

  async listSellerOrders(): Promise<SellerOrderRecord[]> {
    await this.expireOverdueOrders();

    const rows = await this.prisma.order.findMany({
      include: ORDER_DETAIL_INCLUDE,
      orderBy: { createdAt: "desc" },
    });

    return rows.map(mapSellerOrder);
  }

  async getSellerOrderById(orderId: string): Promise<SellerOrderRecord | null> {
    const validId = entityIdSchema.parse(orderId);
    await this.expireOverdueOrders();

    const row = await this.prisma.order.findUnique({
      where: { id: validId },
      include: ORDER_DETAIL_INCLUDE,
    });

    return row ? mapSellerOrder(row) : null;
  }
}
