import type {
  GameServer as PrismaGameServer,
  OrderStatus,
  PaymentReconciliationOutcome,
  PaymentReviewReason,
  PaymentReviewResolution,
  Prisma,
  PrismaClient,
} from "@/generated/prisma/client";
import { fromPrismaGameServer } from "@/infrastructure/db/game-server.mapper";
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
  status: string;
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
  ) {}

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

    try {
      return await this.prisma.$transaction(async (tx) => {
        const existingTx = await tx.paymentTransaction.findUnique({
          where: { uniqueTransactionId: parsed.transactionId },
          include: {
            order: {
              select: { id: true, orderCode: true, status: true },
            },
          },
        });

        if (existingTx) {
          return {
            duplicate: true,
            outcome: existingTx.outcome,
            reviewReason: existingTx.reviewReason,
            orderId: existingTx.order?.id ?? existingTx.orderId,
            orderCode:
              existingTx.order?.orderCode ?? existingTx.matchedOrderCode,
            orderStatus: existingTx.order?.status ?? null,
            transaction: mapTransactionRecord(existingTx),
          };
        }

        await this.orderService.expireOverdueOrders(tx);

        if (!matchedOrderCode) {
          const unmatched = await tx.paymentTransaction.create({
            data: {
              uniqueTransactionId: parsed.transactionId,
              orderId: null,
              matchedOrderCode: null,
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
            orderCode: null,
            orderStatus: null,
            transaction: mapTransactionRecord(unmatched),
          };
        }

        const lockedOrders = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "order"
          WHERE "orderCode" = ${matchedOrderCode}
          FOR UPDATE
        `;

        if (lockedOrders.length === 0) {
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

        const order = await tx.order.findUniqueOrThrow({
          where: { id: lockedOrders[0]!.id },
          include: {
            items: {
              orderBy: { createdAt: "asc" },
            },
          },
        });

        const exactAmount = parsed.amountVnd === order.totalAmount;
        let outcome: PaymentReconciliationOutcome;
        let reviewReason: PaymentReviewReason | null = null;
        let nextOrderStatus: OrderStatus = order.status;

        if (order.status === "PENDING_PAYMENT") {
          if (!exactAmount) {
            outcome = "PAYMENT_REVIEW";
            reviewReason = "AMOUNT_MISMATCH";
            nextOrderStatus = "PAYMENT_REVIEW";

            await tx.stockReservation.updateMany({
              where: { orderId: order.id, status: "ACTIVE" },
              data: {
                status: "RELEASED",
                releasedAt: now,
                updatedAt: now,
              },
            });

            await tx.order.update({
              where: { id: order.id },
              data: {
                status: "PAYMENT_REVIEW",
                paymentReviewReason: "AMOUNT_MISMATCH",
                updatedAt: now,
              },
            });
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
            } else {
              outcome = "PAYMENT_REVIEW";
              reviewReason = "STOCK_CONFLICT";
              nextOrderStatus = "PAYMENT_REVIEW";

              await tx.stockReservation.updateMany({
                where: { orderId: order.id, status: "ACTIVE" },
                data: {
                  status: "RELEASED",
                  releasedAt: now,
                  updatedAt: now,
                },
              });

              await tx.order.update({
                where: { id: order.id },
                data: {
                  status: "PAYMENT_REVIEW",
                  paymentReviewReason: "STOCK_CONFLICT",
                  updatedAt: now,
                },
              });
            }
          }
        } else if (order.status === "EXPIRED") {
          const paidWithinWindow =
            parsed.transactionDate.getTime() <= order.expiresAt.getTime();

          if (!paidWithinWindow) {
            outcome = "PAYMENT_REVIEW";
            reviewReason = "LATE_TRANSFER";
            nextOrderStatus = "PAYMENT_REVIEW";

            await tx.order.update({
              where: { id: order.id },
              data: {
                status: "PAYMENT_REVIEW",
                paymentReviewReason: "LATE_TRANSFER",
                updatedAt: now,
              },
            });
          } else if (!exactAmount) {
            outcome = "PAYMENT_REVIEW";
            reviewReason = "AMOUNT_MISMATCH";
            nextOrderStatus = "PAYMENT_REVIEW";

            await tx.order.update({
              where: { id: order.id },
              data: {
                status: "PAYMENT_REVIEW",
                paymentReviewReason: "AMOUNT_MISMATCH",
                updatedAt: now,
              },
            });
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
            } else {
              outcome = "PAYMENT_REVIEW";
              reviewReason = "STOCK_CONFLICT";
              nextOrderStatus = "PAYMENT_REVIEW";

              await tx.order.update({
                where: { id: order.id },
                data: {
                  status: "PAYMENT_REVIEW",
                  paymentReviewReason: "STOCK_CONFLICT",
                  updatedAt: now,
                },
              });
            }
          }
        } else if (order.status === "CANCELLED") {
          outcome = "PAYMENT_REVIEW";
          reviewReason = "ORDER_CANCELLED";
          nextOrderStatus = "PAYMENT_REVIEW";

          await tx.order.update({
            where: { id: order.id },
            data: {
              status: "PAYMENT_REVIEW",
              paymentReviewReason: "ORDER_CANCELLED",
              updatedAt: now,
            },
          });
        } else {
          // Order is already PAYMENT_REVIEW or in a post-payment / settled state:
          // capture transaction for auditability without regressing settled order state.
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

        return {
          duplicate: false,
          outcome,
          reviewReason,
          orderId: order.id,
          orderCode: order.orderCode,
          orderStatus: nextOrderStatus,
          transaction: mapTransactionRecord(createdTx),
        };
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const existingTx = await this.prisma.paymentTransaction.findUnique({
          where: { uniqueTransactionId: parsed.transactionId },
          include: {
            order: {
              select: { id: true, orderCode: true, status: true },
            },
          },
        });

        if (existingTx) {
          return {
            duplicate: true,
            outcome: existingTx.outcome,
            reviewReason: existingTx.reviewReason,
            orderId: existingTx.order?.id ?? existingTx.orderId,
            orderCode:
              existingTx.order?.orderCode ?? existingTx.matchedOrderCode,
            orderStatus: existingTx.order?.status ?? null,
            transaction: mapTransactionRecord(existingTx),
          };
        }
      }

      throw error;
    }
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
        const key = `${inst.profileCardId}::${inst.gameServer}`;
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
        const key = `${item.profileCardId}::${item.gameServer}`;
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
        amountDiscrepancyVnd: totalReceivedVnd - order.totalAmount,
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
          const key = `${item.profileCardId}::${item.gameServer}`;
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

  async approvePaymentReviewOrder(
    orderId: string,
    input?: ResolvePaymentReviewInput,
  ): Promise<PaymentReviewOrderRecord> {
    const validOrderId = entityIdSchema.parse(orderId);
    const parsed = resolvePaymentReviewSchema.parse(input ?? {});
    const now = this.clock.now();

    await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "order"
        WHERE "id" = ${validOrderId}
        FOR UPDATE
      `;

      if (locked.length === 0) {
        throw new PaymentError("ORDER_NOT_FOUND", "Order not found.");
      }

      const order = await tx.order.findUniqueOrThrow({
        where: { id: validOrderId },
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
    });

    const refreshed = await this.listPaymentReviewOrders({
      includeResolved: true,
    });
    const record = refreshed.find((entry) => entry.id === validOrderId);
    if (!record) {
      throw new PaymentError("ORDER_NOT_FOUND", "Order not found.");
    }
    return record;
  }

  async routePaymentReviewToRefund(
    orderId: string,
    input?: ResolvePaymentReviewInput,
  ): Promise<PaymentReviewOrderRecord> {
    const validOrderId = entityIdSchema.parse(orderId);
    const parsed = resolvePaymentReviewSchema.parse(input ?? {});
    const now = this.clock.now();

    await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "order"
        WHERE "id" = ${validOrderId}
        FOR UPDATE
      `;

      if (locked.length === 0) {
        throw new PaymentError("ORDER_NOT_FOUND", "Order not found.");
      }

      const order = await tx.order.findUniqueOrThrow({
        where: { id: validOrderId },
      });

      if (order.status !== "PAYMENT_REVIEW") {
        throw new PaymentError(
          "ORDER_NOT_IN_PAYMENT_REVIEW",
          `Order ${order.orderCode} is not in Payment Review (current status: ${order.status}).`,
        );
      }

      await tx.stockReservation.updateMany({
        where: { orderId: order.id, status: "ACTIVE" },
        data: {
          status: "RELEASED",
          releasedAt: now,
          updatedAt: now,
        },
      });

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
    });

    const refreshed = await this.listPaymentReviewOrders({
      includeResolved: true,
    });
    const record = refreshed.find((entry) => entry.id === validOrderId);
    if (!record) {
      throw new PaymentError("ORDER_NOT_FOUND", "Order not found.");
    }
    return record;
  }
}
