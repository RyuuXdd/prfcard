import type {
  GameServer as PrismaGameServer,
  OrderItemStatus,
  OrderStatus,
  PaymentReconciliationOutcome,
  PaymentReviewReason,
  PaymentReviewResolution,
  Prisma,
  PrismaClient,
} from "@/generated/prisma/client";
import { fromPrismaGameServer } from "@/infrastructure/db/game-server.mapper";
import type {
  OrderPaidNotificationInput,
  PaymentReviewNotificationInput,
} from "@/modules/notifications/notification.schemas";
import type { SellerNotificationService } from "@/modules/notifications/notification.service";
import { recordOrderEvent } from "@/modules/orders/order-events";
import type { OrderService } from "@/modules/orders/order.service";
import type { Clock } from "@/shared/clock/clock";
import type { GameServer } from "@/shared/domain/game-server";
import {
  activeStockReservationWhere,
  computeUnreservedGifts,
} from "@/shared/domain/stock-reservation";
import { entityIdSchema } from "@/shared/validation/id.schema";
import {
  extractOrderCodeFromMemo,
  resolvePaymentReviewSchema,
  vietQrWebhookPayloadSchema,
  type ResolvePaymentReviewInput,
  type VietQrWebhookPayloadInput,
} from "./payment.schemas";

export type PaymentErrorCode =
  | "INVALID_WEBHOOK_SIGNATURE"
  | "ORDER_NOT_FOUND"
  | "ORDER_NOT_IN_PAYMENT_REVIEW"
  | "OUT_OF_STOCK";

export class PaymentError extends Error {
  public readonly code: PaymentErrorCode;

  constructor(code: PaymentErrorCode, message: string) {
    super(message);
    this.name = "PaymentError";
    this.code = code;
  }
}

export interface PaymentTransactionRecord {
  id: string;
  uniqueTransactionId: string;
  orderId: string | null;
  matchedOrderCode: string | null;
  amountVnd: number;
  transferContent: string;
  transactionDate: Date;
  bankAccountNo: string | null;
  outcome: PaymentReconciliationOutcome;
  reviewReason: PaymentReviewReason | null;
  receivedAt: Date;
}

export interface WebhookReconciliationResult {
  duplicate: boolean;
  outcome: PaymentReconciliationOutcome;
  reviewReason: PaymentReviewReason | null;
  orderId: string | null;
  orderCode: string | null;
  orderStatus: OrderStatus | null;
  transaction: PaymentTransactionRecord;
}

export interface PaymentReviewItemRecord {
  id: string;
  profileCardId: string;
  cardTitleSnapshot: string;
  gameServer: GameServer;
  unitPrice: number;
  currency: string;
  buyerIgn: string;
  status: OrderItemStatus;
  availableServerStock: number;
}

export interface PaymentReviewOrderRecord {
  id: string;
  orderCode: string;
  buyerEmail: string | null;
  currency: string;
  totalAmount: number;
  totalReceivedVnd: number;
  amountDiscrepancyVnd: number;
  status: OrderStatus;
  expiresAt: Date;
  paidAt: Date | null;
  createdAt: Date;
  paymentReviewReason: PaymentReviewReason | null;
  paymentReviewResolution: PaymentReviewResolution | null;
  paymentReviewResolutionNotes: string | null;
  paymentReviewResolvedAt: Date | null;
  canApproveWithCurrentStock: boolean;
  items: PaymentReviewItemRecord[];
  transactions: PaymentTransactionRecord[];
}

interface LockedCardInstanceRow {
  id: string;
  profileCardId: string;
  holderAccountId: string;
  gameServer: PrismaGameServer;
  remainingGifts: number;
}

interface OrderItemAllocationTarget {
  id: string;
  profileCardId: string;
  cardInstanceId: string;
  holderAccountId: string;
  gameServer: PrismaGameServer;
  cardTitleSnapshot: string;
}

interface ParsedWebhookPayload {
  transactionId: string;
  amountVnd: number;
  transferContent: string;
  transactionDate: Date;
  bankAccountNo: string | undefined;
}

type PrismaOrderWithReviewRelations = Prisma.OrderGetPayload<{
  include: {
    items: true;
    paymentTransactions: true;
  };
}>;

function cardServerKey(
  profileCardId: string,
  gameServer: PrismaGameServer,
): string {
  return `${profileCardId}::${gameServer}`;
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

function mapTransactionRecord(row: {
  id: string;
  uniqueTransactionId: string;
  orderId: string | null;
  matchedOrderCode: string | null;
  amountVnd: number;
  transferContent: string;
  transactionDate: Date;
  bankAccountNo: string | null;
  outcome: PaymentReconciliationOutcome;
  reviewReason: PaymentReviewReason | null;
  receivedAt: Date;
}): PaymentTransactionRecord {
  return {
    id: row.id,
    uniqueTransactionId: row.uniqueTransactionId,
    orderId: row.orderId,
    matchedOrderCode: row.matchedOrderCode,
    amountVnd: row.amountVnd,
    transferContent: row.transferContent,
    transactionDate: row.transactionDate,
    bankAccountNo: row.bankAccountNo,
    outcome: row.outcome,
    reviewReason: row.reviewReason,
    receivedAt: row.receivedAt,
  };
}

export class PaymentService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
    private readonly orderService: OrderService,
    private readonly notificationService?: SellerNotificationService,
  ) {}

  private async findDuplicateResult(
    client: PrismaClient | Prisma.TransactionClient,
    uniqueTransactionId: string,
  ): Promise<WebhookReconciliationResult | null> {
    const existingTx = await client.paymentTransaction.findUnique({
      where: { uniqueTransactionId },
      include: {
        order: {
          select: { id: true, orderCode: true, status: true },
        },
      },
    });

    if (!existingTx) {
      return null;
    }

    return {
      duplicate: true,
      outcome: existingTx.outcome,
      reviewReason: existingTx.reviewReason,
      orderId: existingTx.order?.id ?? existingTx.orderId,
      orderCode: existingTx.order?.orderCode ?? existingTx.matchedOrderCode,
      orderStatus: existingTx.order?.status ?? null,
      transaction: mapTransactionRecord(existingTx),
    };
  }

  private async recordUnmatchedTransaction(
    tx: Prisma.TransactionClient,
    parsed: ParsedWebhookPayload,
    matchedOrderCode: string | null,
    rawPayloadJson: Prisma.InputJsonValue,
    now: Date,
  ): Promise<WebhookReconciliationResult> {
    const unmatched = await tx.paymentTransaction.create({
      data: {
        uniqueTransactionId: parsed.transactionId,
        orderId: null,
        matchedOrderCode,
        amountVnd: parsed.amountVnd,
        transferContent: parsed.transferContent,
        transactionDate: parsed.transactionDate,
        bankAccountNo: parsed.bankAccountNo ?? null,
        outcome: "UNMATCHED",
        reviewReason: null,
        rawPayload: rawPayloadJson,
        receivedAt: now,
        createdAt: now,
      },
    });

    return {
      duplicate: false,
      outcome: "UNMATCHED",
      reviewReason: null,
      orderId: null,
      orderCode: matchedOrderCode,
      orderStatus: null,
      transaction: mapTransactionRecord(unmatched),
    };
  }

  private async releaseActiveReservations(
    tx: Prisma.TransactionClient,
    orderId: string,
    now: Date,
  ): Promise<void> {
    await tx.stockReservation.updateMany({
      where: { orderId, status: "ACTIVE" },
      data: {
        status: "RELEASED",
        releasedAt: now,
        updatedAt: now,
      },
    });
  }

  private async flagOrderForPaymentReview(
    tx: Prisma.TransactionClient,
    orderId: string,
    reason: PaymentReviewReason,
    now: Date,
    releaseReservations: boolean,
  ): Promise<void> {
    if (releaseReservations) {
      await this.releaseActiveReservations(tx, orderId, now);
    }
    await tx.order.update({
      where: { id: orderId },
      data: {
        status: "PAYMENT_REVIEW",
        paymentReviewReason: reason,
        updatedAt: now,
      },
    });
    await recordOrderEvent(tx, {
      orderId,
      eventType: "ORDER_PAYMENT_REVIEW",
      message: reason,
      createdAt: now,
    });
  }

  private async acquireAndConsumeCardInstances(
    tx: Prisma.TransactionClient,
    orderId: string,
    items: OrderItemAllocationTarget[],
    now: Date,
  ): Promise<
    | { acquired: true }
    | { acquired: false; missingItem: OrderItemAllocationTarget }
  > {
    const uniqueCardIds = [
      ...new Set(items.map((item) => item.profileCardId)),
    ].sort();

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
    const otherActiveCounts = new Map<string, number>();

    if (lockedIds.length > 0) {
      const grouped = await tx.stockReservation.groupBy({
        by: ["cardInstanceId"],
        where: {
          cardInstanceId: { in: lockedIds },
          orderId: { not: orderId },
          ...activeStockReservationWhere(now),
        },
        _count: { _all: true },
      });
      for (const row of grouped) {
        otherActiveCounts.set(row.cardInstanceId, row._count._all);
      }
    }

    const availablePool = lockedInstances.map((inst) => ({
      ...inst,
      available: computeUnreservedGifts(
        inst.remainingGifts,
        otherActiveCounts.get(inst.id) ?? 0,
      ),
    }));

    const allocations: Array<{
      orderItemId: string;
      cardInstanceId: string;
      holderAccountId: string;
    }> = [];

    for (const item of items) {
      const preferred = availablePool.find(
        (candidate) =>
          candidate.id === item.cardInstanceId &&
          candidate.profileCardId === item.profileCardId &&
          candidate.gameServer === item.gameServer &&
          candidate.available > 0,
      );

      const chosen =
        preferred ??
        availablePool.find(
          (candidate) =>
            candidate.profileCardId === item.profileCardId &&
            candidate.gameServer === item.gameServer &&
            candidate.available > 0,
        );

      if (!chosen) {
        return { acquired: false, missingItem: item };
      }

      chosen.available -= 1;
      allocations.push({
        orderItemId: item.id,
        cardInstanceId: chosen.id,
        holderAccountId: chosen.holderAccountId,
      });
    }

    const decrementByInstance = new Map<string, number>();
    for (const alloc of allocations) {
      decrementByInstance.set(
        alloc.cardInstanceId,
        (decrementByInstance.get(alloc.cardInstanceId) ?? 0) + 1,
      );
    }

    for (const [cardInstanceId, count] of decrementByInstance.entries()) {
      await tx.cardInstance.update({
        where: { id: cardInstanceId },
        data: {
          remainingGifts: { decrement: count },
          updatedAt: now,
        },
      });
    }

    for (const alloc of allocations) {
      await tx.orderItem.update({
        where: { id: alloc.orderItemId },
        data: {
          cardInstanceId: alloc.cardInstanceId,
          holderAccountId: alloc.holderAccountId,
          status: "WAITING_FOR_GIFT",
          updatedAt: now,
        },
      });

      await tx.stockReservation.upsert({
        where: { orderItemId: alloc.orderItemId },
        update: {
          cardInstanceId: alloc.cardInstanceId,
          status: "SOLD",
          releasedAt: null,
          updatedAt: now,
        },
        create: {
          orderId,
          orderItemId: alloc.orderItemId,
          cardInstanceId: alloc.cardInstanceId,
          status: "SOLD",
          expiresAt: now,
          createdAt: now,
          updatedAt: now,
        },
      });
    }

    return { acquired: true };
  }

  private async lockPaymentReviewOrder(
    tx: Prisma.TransactionClient,
    orderId: string,
  ) {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "order"
      WHERE "id" = ${orderId}
      FOR UPDATE
    `;

    if (locked.length === 0) {
      throw new PaymentError("ORDER_NOT_FOUND", "Order not found.");
    }

    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: {
        items: { orderBy: { createdAt: "asc" } },
      },
    });

    if (order.status !== "PAYMENT_REVIEW") {
      throw new PaymentError(
        "ORDER_NOT_IN_PAYMENT_REVIEW",
        `Order ${order.orderCode} is not in Payment Review (current status: ${order.status}).`,
      );
    }

    return order;
  }

  private async hydratePaymentReviewOrders(
    orders: PrismaOrderWithReviewRelations[],
    now: Date,
  ): Promise<PaymentReviewOrderRecord[]> {
    const cardIds = [
      ...new Set(
        orders.flatMap((order) => order.items.map((item) => item.profileCardId)),
      ),
    ];

    const availableStockByKey = new Map<string, number>();

    if (cardIds.length > 0) {
      const instances = await this.prisma.cardInstance.findMany({
        where: {
          profileCardId: { in: cardIds },
          archivedAt: null,
          holderAccount: { archivedAt: null },
          profileCard: { archivedAt: null },
        },
        select: {
          profileCardId: true,
          gameServer: true,
          remainingGifts: true,
          reservations: {
            where: activeStockReservationWhere(now),
            select: { id: true },
          },
        },
      });

      for (const inst of instances) {
        const key = cardServerKey(inst.profileCardId, inst.gameServer);
        const unreserved = computeUnreservedGifts(
          inst.remainingGifts,
          inst.reservations.length,
        );
        availableStockByKey.set(
          key,
          (availableStockByKey.get(key) ?? 0) + unreserved,
        );
      }
    }

    return orders.map((order) => {
      const totalReceivedVnd = order.paymentTransactions.reduce(
        (sum, entry) => sum + entry.amountVnd,
        0,
      );

      const requiredByKey = new Map<string, number>();
      for (const item of order.items) {
        const key = cardServerKey(item.profileCardId, item.gameServer);
        requiredByKey.set(key, (requiredByKey.get(key) ?? 0) + 1);
      }

      let canApproveWithCurrentStock = order.status === "PAYMENT_REVIEW";
      if (canApproveWithCurrentStock) {
        for (const [key, required] of requiredByKey.entries()) {
          if ((availableStockByKey.get(key) ?? 0) < required) {
            canApproveWithCurrentStock = false;
            break;
          }
        }
      }

      return {
        id: order.id,
        orderCode: order.orderCode,
        buyerEmail: order.buyerEmail,
        currency: order.currency,
        totalAmount: order.totalAmount,
        totalReceivedVnd,
        amountDiscrepancyVnd:
          order.currency === "VND"
            ? totalReceivedVnd - order.totalAmount
            : totalReceivedVnd,
        status: order.status,
        expiresAt: order.expiresAt,
        paidAt: order.paidAt,
        createdAt: order.createdAt,
        paymentReviewReason: order.paymentReviewReason,
        paymentReviewResolution: order.paymentReviewResolution,
        paymentReviewResolutionNotes: order.paymentReviewResolutionNotes,
        paymentReviewResolvedAt: order.paymentReviewResolvedAt,
        canApproveWithCurrentStock,
        items: order.items.map((item) => {
          const key = cardServerKey(item.profileCardId, item.gameServer);
          return {
            id: item.id,
            profileCardId: item.profileCardId,
            cardTitleSnapshot: item.cardTitleSnapshot,
            gameServer: fromPrismaGameServer(item.gameServer),
            unitPrice: item.unitPrice,
            currency: item.currency,
            buyerIgn: item.buyerIgn,
            status: item.status,
            availableServerStock: availableStockByKey.get(key) ?? 0,
          };
        }),
        transactions: order.paymentTransactions.map(mapTransactionRecord),
      };
    });
  }

  private async getPaymentReviewOrderById(
    orderId: string,
  ): Promise<PaymentReviewOrderRecord> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: { orderBy: { createdAt: "asc" } },
        paymentTransactions: { orderBy: { receivedAt: "desc" } },
      },
    });
    if (!order) {
      throw new PaymentError("ORDER_NOT_FOUND", "Order not found.");
    }
    const hydrated = await this.hydratePaymentReviewOrders(
      [order],
      this.clock.now(),
    );
    return hydrated[0]!;
  }

  async processVietQrWebhook(
    input: VietQrWebhookPayloadInput,
  ): Promise<WebhookReconciliationResult> {
    const parsed = vietQrWebhookPayloadSchema.parse(input);
    const now = this.clock.now();
    const matchedOrderCode = extractOrderCodeFromMemo(parsed.transferContent);
    const rawPayloadJson: Prisma.InputJsonValue = {
      transactionId: parsed.transactionId,
      amountVnd: parsed.amountVnd,
      transferContent: parsed.transferContent,
      transactionDate: parsed.transactionDate.toISOString(),
      ...(parsed.bankAccountNo ? { bankAccountNo: parsed.bankAccountNo } : {}),
    };

    type PostTxNotification =
      | { kind: "ORDER_PAID"; payload: OrderPaidNotificationInput }
      | { kind: "ORDER_PAYMENT_REVIEW"; payload: PaymentReviewNotificationInput };

    let txResult: {
      reconciliation: WebhookReconciliationResult;
      notification: PostTxNotification | null;
    };

    try {
      txResult = await this.prisma.$transaction(async (tx) => {
        const duplicate = await this.findDuplicateResult(
          tx,
          parsed.transactionId,
        );
        if (duplicate) {
          return { reconciliation: duplicate, notification: null };
        }

        await this.orderService.expireOverdueOrders(tx);

        if (!matchedOrderCode) {
          return {
            reconciliation: await this.recordUnmatchedTransaction(
              tx,
              parsed,
              null,
              rawPayloadJson,
              now,
            ),
            notification: null,
          };
        }

        const lockedOrders = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "order"
          WHERE "orderCode" = ${matchedOrderCode}
          FOR UPDATE
        `;

        if (lockedOrders.length === 0) {
          return {
            reconciliation: await this.recordUnmatchedTransaction(
              tx,
              parsed,
              matchedOrderCode,
              rawPayloadJson,
              now,
            ),
            notification: null,
          };
        }

        const order = await tx.order.findUniqueOrThrow({
          where: { id: lockedOrders[0]!.id },
          include: {
            items: {
              orderBy: { createdAt: "asc" },
            },
          },
        });

        const exactVndAmount =
          order.currency === "VND" && parsed.amountVnd === order.totalAmount;
        let outcome: PaymentReconciliationOutcome;
        let reviewReason: PaymentReviewReason | null = null;
        let nextOrderStatus: OrderStatus = order.status;

        if (order.status === "PENDING_PAYMENT") {
          if (!exactVndAmount) {
            outcome = "PAYMENT_REVIEW";
            reviewReason = "AMOUNT_MISMATCH";
            nextOrderStatus = "PAYMENT_REVIEW";
            await this.flagOrderForPaymentReview(
              tx,
              order.id,
              "AMOUNT_MISMATCH",
              now,
              true,
            );
          } else {
            const acquired = await this.acquireAndConsumeCardInstances(
              tx,
              order.id,
              order.items,
              now,
            );

            if (acquired.acquired) {
              outcome = "PAID_ON_TIME";
              nextOrderStatus = "PAID";
              await tx.order.update({
                where: { id: order.id },
                data: {
                  status: "PAID",
                  paidAt: now,
                  paymentReviewReason: null,
                  updatedAt: now,
                },
              });
              await recordOrderEvent(tx, {
                orderId: order.id,
                eventType: "ORDER_PAID",
                createdAt: now,
              });
            } else {
              outcome = "PAYMENT_REVIEW";
              reviewReason = "STOCK_CONFLICT";
              nextOrderStatus = "PAYMENT_REVIEW";
              await this.flagOrderForPaymentReview(
                tx,
                order.id,
                "STOCK_CONFLICT",
                now,
                true,
              );
            }
          }
        } else if (order.status === "EXPIRED") {
          const paidWithinWindow =
            parsed.transactionDate.getTime() <= order.expiresAt.getTime();

          if (!paidWithinWindow) {
            outcome = "PAYMENT_REVIEW";
            reviewReason = "LATE_TRANSFER";
            nextOrderStatus = "PAYMENT_REVIEW";
            await this.flagOrderForPaymentReview(
              tx,
              order.id,
              "LATE_TRANSFER",
              now,
              false,
            );
          } else if (!exactVndAmount) {
            outcome = "PAYMENT_REVIEW";
            reviewReason = "AMOUNT_MISMATCH";
            nextOrderStatus = "PAYMENT_REVIEW";
            await this.flagOrderForPaymentReview(
              tx,
              order.id,
              "AMOUNT_MISMATCH",
              now,
              false,
            );
          } else {
            const recovered = await this.acquireAndConsumeCardInstances(
              tx,
              order.id,
              order.items,
              now,
            );

            if (recovered.acquired) {
              outcome = "AUTO_RECOVERED";
              nextOrderStatus = "PAID";
              await tx.order.update({
                where: { id: order.id },
                data: {
                  status: "PAID",
                  paidAt: now,
                  paymentReviewReason: null,
                  updatedAt: now,
                },
              });
              await recordOrderEvent(tx, {
                orderId: order.id,
                eventType: "ORDER_PAID",
                createdAt: now,
              });
            } else {
              outcome = "PAYMENT_REVIEW";
              reviewReason = "STOCK_CONFLICT";
              nextOrderStatus = "PAYMENT_REVIEW";
              await this.flagOrderForPaymentReview(
                tx,
                order.id,
                "STOCK_CONFLICT",
                now,
                false,
              );
            }
          }
        } else if (order.status === "CANCELLED") {
          outcome = "PAYMENT_REVIEW";
          reviewReason = "ORDER_CANCELLED";
          nextOrderStatus = "PAYMENT_REVIEW";
          await this.flagOrderForPaymentReview(
            tx,
            order.id,
            "ORDER_CANCELLED",
            now,
            false,
          );
        } else {
          // Order is already PAYMENT_REVIEW or in a post-payment/settled state:
          // capture transaction for auditability without regressing settled order status.
          outcome = "PAYMENT_REVIEW";
          reviewReason = order.paymentReviewReason ?? "AMOUNT_MISMATCH";
          nextOrderStatus = order.status;
        }

        const createdTx = await tx.paymentTransaction.create({
          data: {
            uniqueTransactionId: parsed.transactionId,
            orderId: order.id,
            matchedOrderCode: order.orderCode,
            amountVnd: parsed.amountVnd,
            transferContent: parsed.transferContent,
            transactionDate: parsed.transactionDate,
            bankAccountNo: parsed.bankAccountNo ?? null,
            outcome,
            reviewReason,
            rawPayload: rawPayloadJson,
            receivedAt: now,
            createdAt: now,
          },
        });

        let notification: PostTxNotification | null = null;
        if (outcome === "PAID_ON_TIME" || outcome === "AUTO_RECOVERED") {
          notification = {
            kind: "ORDER_PAID",
            payload: {
              orderId: order.id,
              orderCode: order.orderCode,
              salesChannel: order.salesChannel,
              totalAmount: order.totalAmount,
              currency: order.currency,
              itemCount: order.items.length,
              paymentMethodLabel:
                outcome === "AUTO_RECOVERED"
                  ? "VietQR (Auto-Recovered)"
                  : "VietQR",
            },
          };
        } else if (
          outcome === "PAYMENT_REVIEW" &&
          nextOrderStatus === "PAYMENT_REVIEW" &&
          reviewReason
        ) {
          notification = {
            kind: "ORDER_PAYMENT_REVIEW",
            payload: {
              orderId: order.id,
              orderCode: order.orderCode,
              reason: reviewReason,
              expectedAmountVnd: order.totalAmount,
              receivedAmountVnd: parsed.amountVnd,
              uniqueTransactionId: parsed.transactionId,
            },
          };
        }

        return {
          reconciliation: {
            duplicate: false,
            outcome,
            reviewReason,
            orderId: order.id,
            orderCode: order.orderCode,
            orderStatus: nextOrderStatus,
            transaction: mapTransactionRecord(createdTx),
          },
          notification,
        };
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const duplicate = await this.findDuplicateResult(
          this.prisma,
          parsed.transactionId,
        );
        if (duplicate) {
          return duplicate;
        }
      }

      throw error;
    }

    if (
      this.notificationService &&
      !txResult.reconciliation.duplicate &&
      txResult.notification
    ) {
      if (txResult.notification.kind === "ORDER_PAID") {
        await this.notificationService.notifyOrderPaid(
          txResult.notification.payload,
        );
      } else {
        await this.notificationService.notifyPaymentReview(
          txResult.notification.payload,
        );
      }
    }

    return txResult.reconciliation;
  }

  async listPaymentReviewOrders(options?: {
    includeResolved?: boolean;
  }): Promise<PaymentReviewOrderRecord[]> {
    const now = this.clock.now();
    await this.orderService.expireOverdueOrders();

    const orders = await this.prisma.order.findMany({
      where: options?.includeResolved
        ? {
            OR: [
              { status: "PAYMENT_REVIEW" },
              { paymentReviewResolvedAt: { not: null } },
              {
                paymentTransactions: {
                  some: { outcome: "PAYMENT_REVIEW" },
                },
              },
            ],
          }
        : {
            status: "PAYMENT_REVIEW",
          },
      include: {
        items: {
          orderBy: { createdAt: "asc" },
        },
        paymentTransactions: {
          orderBy: { receivedAt: "desc" },
        },
      },
      orderBy: [{ createdAt: "desc" }],
    });

    return this.hydratePaymentReviewOrders(orders, now);
  }

  async approvePaymentReviewOrder(
    orderId: string,
    input?: ResolvePaymentReviewInput,
  ): Promise<PaymentReviewOrderRecord> {
    const validOrderId = entityIdSchema.parse(orderId);
    const parsed = resolvePaymentReviewSchema.parse(input ?? {});
    const now = this.clock.now();

    const approvedSummary = await this.prisma.$transaction(async (tx) => {
      const order = await this.lockPaymentReviewOrder(tx, validOrderId);
      const acquired = await this.acquireAndConsumeCardInstances(
        tx,
        order.id,
        order.items,
        now,
      );

      if (!acquired.acquired) {
        const missingServer = fromPrismaGameServer(
          acquired.missingItem.gameServer,
        );
        throw new PaymentError(
          "OUT_OF_STOCK",
          `Insufficient available Server Stock for "${acquired.missingItem.cardTitleSnapshot}" on ${missingServer}. Perform a Refill first or route this Order to refund.`,
        );
      }

      await tx.order.update({
        where: { id: order.id },
        data: {
          status: "PAID",
          paidAt: now,
          paymentReviewResolution: "APPROVED_PAID",
          paymentReviewResolutionNotes: parsed.notes || null,
          paymentReviewResolvedAt: now,
          updatedAt: now,
        },
      });
      await recordOrderEvent(tx, {
        orderId: order.id,
        eventType: "ORDER_PAID",
        createdAt: now,
      });

      return {
        orderId: order.id,
        orderCode: order.orderCode,
        salesChannel: order.salesChannel,
        totalAmount: order.totalAmount,
        currency: order.currency,
        itemCount: order.items.length,
      };
    });

    if (this.notificationService) {
      await this.notificationService.notifyOrderPaid({
        ...approvedSummary,
        paymentMethodLabel: "Payment Review Approved",
      });
    }

    return this.getPaymentReviewOrderById(validOrderId);
  }

  async routePaymentReviewToRefund(
    orderId: string,
    input?: ResolvePaymentReviewInput,
  ): Promise<PaymentReviewOrderRecord> {
    const validOrderId = entityIdSchema.parse(orderId);
    const parsed = resolvePaymentReviewSchema.parse(input ?? {});
    const now = this.clock.now();

    await this.prisma.$transaction(async (tx) => {
      const order = await this.lockPaymentReviewOrder(tx, validOrderId);
      await this.releaseActiveReservations(tx, order.id, now);

      await tx.orderItem.updateMany({
        where: { orderId: order.id },
        data: {
          status: "REFUNDED",
          updatedAt: now,
        },
      });

      await tx.order.update({
        where: { id: order.id },
        data: {
          status: "REFUNDED",
          paymentReviewResolution: "ROUTED_TO_REFUND",
          paymentReviewResolutionNotes: parsed.notes || null,
          paymentReviewResolvedAt: now,
          updatedAt: now,
        },
      });

      const txRows = await tx.paymentTransaction.findMany({
        where: { orderId: order.id },
        select: { amountVnd: true },
      });
      const totalReceived = txRows.reduce((sum, r) => sum + r.amountVnd, 0);

      await tx.refundRecord.create({
        data: {
          orderId: order.id,
          orderItemId: null,
          amount: totalReceived > 0 ? totalReceived : order.totalAmount,
          currency: order.currency,
          refundTransactionRef:
            parsed.notes || `REVIEW-REFUND-${order.orderCode}`,
          reason: parsed.notes || "Payment Review routed to refund",
          stockRestored: false,
          restoredCopies: 0,
          createdAt: now,
        },
      });

      await recordOrderEvent(tx, {
        orderId: order.id,
        eventType: "ORDER_REFUNDED",
        createdAt: now,
      });
    });

    return this.getPaymentReviewOrderById(validOrderId);
  }
}
