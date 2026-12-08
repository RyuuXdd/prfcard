import type {
  OrderStatus,
  Prisma,
  PrismaClient,
} from "@/generated/prisma/client";
import { fromPrismaGameServer } from "@/infrastructure/db/game-server.mapper";
import { recordOrderEvent } from "@/modules/orders/order-events";
import type {
  OrderService,
  RefundRecordDto,
  SellerOrderRecord,
} from "@/modules/orders/order.service";
import type { Clock } from "@/shared/clock/clock";
import type { EmailPort } from "@/shared/ports/email.port";
import { entityIdSchema } from "@/shared/validation/id.schema";
import {
  computeRestoredRemainingGifts,
  computeRolledUpOrderStatus,
  fulfillOrderItemSchema,
  isValidFulfillmentTransition,
  refundOrderSchema,
  type FulfillOrderItemInput,
  type RefundOrderInput,
} from "./fulfillment.schemas";

export type FulfillmentErrorCode =
  | "ORDER_NOT_FOUND"
  | "ORDER_ITEM_NOT_FOUND"
  | "ORDER_NOT_FULFILLABLE"
  | "INVALID_FULFILLMENT_TRANSITION"
  | "ITEM_ALREADY_GIFTED"
  | "ITEM_NOT_REFUNDABLE"
  | "ORDER_NOT_REFUNDABLE";

export class FulfillmentError extends Error {
  public readonly code: FulfillmentErrorCode;

  constructor(code: FulfillmentErrorCode, message: string) {
    super(message);
    this.name = "FulfillmentError";
    this.code = code;
  }
}

const FULFILLABLE_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set([
  "PAID",
  "PARTIALLY_FULFILLED",
  "PARTIALLY_REFUNDED",
]);

export interface FulfillmentServiceConfig {
  publicBaseUrl: string;
}

type OrderForRefund = Prisma.OrderGetPayload<{
  include: {
    items: true;
    paymentTransactions: true;
  };
}>;

export class FulfillmentService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
    private readonly emailPort: EmailPort,
    private readonly orderService: OrderService,
    private readonly config: FulfillmentServiceConfig,
  ) {}

  private async lockOrderForUpdate(
    tx: Prisma.TransactionClient,
    orderId: string,
  ): Promise<void> {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "order"
      WHERE "id" = ${orderId}
      FOR UPDATE
    `;

    if (locked.length === 0) {
      throw new FulfillmentError("ORDER_NOT_FOUND", "Order not found.");
    }
  }

  private async restoreCardInstanceGifts(
    tx: Prisma.TransactionClient,
    countByInstance: Map<string, number>,
    now: Date,
  ): Promise<number> {
    const sortedInstanceIds = [...countByInstance.keys()].sort();
    if (sortedInstanceIds.length === 0) {
      return 0;
    }

    const lockedInstances = await tx.$queryRaw<
      Array<{ id: string; remainingGifts: number; isActive: boolean }>
    >`
      SELECT ci."id",
             ci."remainingGifts",
             (ci."archivedAt" IS NULL AND ha."archivedAt" IS NULL AND pc."archivedAt" IS NULL) AS "isActive"
      FROM "card_instance" ci
      INNER JOIN "holder_account" ha ON ha."id" = ci."holderAccountId"
      INNER JOIN "profile_card" pc ON pc."id" = ci."profileCardId"
      WHERE ci."id" = ANY(${sortedInstanceIds}::text[])
      ORDER BY ci."id" ASC
      FOR UPDATE OF ci
    `;

    let totalRestoredCopies = 0;
    for (const inst of lockedInstances) {
      if (!inst.isActive) {
        continue;
      }
      const restoreCount = countByInstance.get(inst.id) ?? 0;
      const calc = computeRestoredRemainingGifts(
        inst.remainingGifts,
        restoreCount,
      );
      if (calc.restoredCopies > 0) {
        totalRestoredCopies += calc.restoredCopies;
        await tx.cardInstance.update({
          where: { id: inst.id },
          data: {
            remainingGifts: calc.nextRemaining,
            updatedAt: now,
          },
        });
      }
    }

    return totalRestoredCopies;
  }

  async transitionOrderItemStatus(
    orderId: string,
    orderItemId: string,
    input: FulfillOrderItemInput,
  ): Promise<SellerOrderRecord> {
    const validOrderId = entityIdSchema.parse(orderId);
    const validItemId = entityIdSchema.parse(orderItemId);
    const parsed = fulfillOrderItemSchema.parse(input);
    const now = this.clock.now();

    const emailContext = await this.prisma.$transaction(async (tx) => {
      await this.lockOrderForUpdate(tx, validOrderId);

      const order = await tx.order.findUniqueOrThrow({
        where: { id: validOrderId },
        include: {
          items: {
            include: {
              holderAccount: { select: { inGameName: true } },
            },
          },
        },
      });

      if (!FULFILLABLE_ORDER_STATUSES.has(order.status)) {
        throw new FulfillmentError(
          "ORDER_NOT_FULFILLABLE",
          `Order ${order.orderCode} cannot be fulfilled in status ${order.status}.`,
        );
      }

      const targetItem = order.items.find((item) => item.id === validItemId);
      if (!targetItem) {
        throw new FulfillmentError(
          "ORDER_ITEM_NOT_FOUND",
          "Order Item not found in this Order.",
        );
      }

      if (!isValidFulfillmentTransition(targetItem.status, parsed.status)) {
        throw new FulfillmentError(
          "INVALID_FULFILLMENT_TRANSITION",
          `Cannot transition Order Item from ${targetItem.status} to ${parsed.status}.`,
        );
      }

      await tx.orderItem.update({
        where: { id: targetItem.id },
        data: {
          status: parsed.status,
          updatedAt: now,
        },
      });

      const nextStatuses = order.items.map((item) =>
        item.id === targetItem.id ? parsed.status : item.status,
      );
      const rolledUpStatus = computeRolledUpOrderStatus(nextStatuses);

      await tx.order.update({
        where: { id: order.id },
        data: {
          status: rolledUpStatus,
          updatedAt: now,
        },
      });

      const serverName = fromPrismaGameServer(targetItem.gameServer);
      await recordOrderEvent(tx, {
        orderId: order.id,
        orderItemId: targetItem.id,
        eventType:
          parsed.status === "FRIEND_REQUEST_SENT"
            ? "ITEM_FRIEND_REQUEST_SENT"
            : "ITEM_GIFTED",
        message: `${targetItem.cardTitleSnapshot} (${serverName}) — ${targetItem.buyerIgn}`,
        createdAt: now,
      });

      if (parsed.status === "FRIEND_REQUEST_SENT" && order.buyerEmail) {
        return {
          to: order.buyerEmail,
          orderCode: order.orderCode,
          trackingToken: order.trackingToken,
          cardTitle: targetItem.cardTitleSnapshot,
          gameServer: serverName,
          buyerIgn: targetItem.buyerIgn,
          holderAccountIgn: targetItem.holderAccount.inGameName,
        };
      }

      return null;
    });

    if (emailContext) {
      const trackingUrl = `${this.config.publicBaseUrl.replace(/\/+$/, "")}/orders/${emailContext.trackingToken}`;
      await this.emailPort
        .send({
          to: emailContext.to,
          subject: `[prfcard] Friend Request Sent for ${emailContext.cardTitle} (${emailContext.orderCode})`,
          text: [
            `Good news! The Seller has sent an in-game friend request for your Epic Seven Profile Card.`,
            `Order Code: ${emailContext.orderCode}`,
            `Profile Card: ${emailContext.cardTitle}`,
            `Game Server: ${emailContext.gameServer}`,
            `Your Buyer IGN: ${emailContext.buyerIgn}`,
            `Holder Account IGN: ${emailContext.holderAccountIgn}`,
            `Please accept the friend request in Epic Seven so we can send your In-Game Gift right away.`,
            `Track your order: ${trackingUrl}`,
          ].join("\n"),
        })
        .catch((error: unknown) => {
          console.warn(
            "[fulfillment] Failed to send Friend Request Sent reminder email:",
            error,
          );
        });
    }

    const updatedOrder = await this.orderService.getSellerOrderById(validOrderId);
    if (!updatedOrder) {
      throw new FulfillmentError("ORDER_NOT_FOUND", "Order not found.");
    }
    return updatedOrder;
  }

  private async refundSingleItemInTx(
    tx: Prisma.TransactionClient,
    order: OrderForRefund,
    orderItemId: string,
    refundTransactionRef: string,
    reason: string,
    now: Date,
  ) {
    if (!FULFILLABLE_ORDER_STATUSES.has(order.status)) {
      throw new FulfillmentError(
        "ORDER_NOT_REFUNDABLE",
        `Per-item refunds are only allowed on Paid or Partially Fulfilled/Refunded orders (current status: ${order.status}).`,
      );
    }

    const targetItem = order.items.find((item) => item.id === orderItemId);
    if (!targetItem) {
      throw new FulfillmentError(
        "ORDER_ITEM_NOT_FOUND",
        "Order Item not found in this Order.",
      );
    }

    if (targetItem.status === "GIFTED") {
      throw new FulfillmentError(
        "ITEM_ALREADY_GIFTED",
        "Cannot refund an Order Item that has already been Gifted.",
      );
    }

    if (
      targetItem.status !== "WAITING_FOR_GIFT" &&
      targetItem.status !== "FRIEND_REQUEST_SENT"
    ) {
      throw new FulfillmentError(
        "ITEM_NOT_REFUNDABLE",
        `Order Item is not refundable in status ${targetItem.status}.`,
      );
    }

    const restoredCopies = await this.restoreCardInstanceGifts(
      tx,
      new Map([[targetItem.cardInstanceId, 1]]),
      now,
    );

    await tx.stockReservation.updateMany({
      where: { orderItemId: targetItem.id },
      data: {
        status: "RELEASED",
        releasedAt: now,
        updatedAt: now,
      },
    });

    await tx.orderItem.update({
      where: { id: targetItem.id },
      data: {
        status: "REFUNDED",
        updatedAt: now,
      },
    });

    const nextStatuses = order.items.map((item) =>
      item.id === targetItem.id ? ("REFUNDED" as const) : item.status,
    );
    const rolledUpStatus = computeRolledUpOrderStatus(nextStatuses);

    await tx.order.update({
      where: { id: order.id },
      data: {
        status: rolledUpStatus,
        updatedAt: now,
      },
    });

    const refundRow = await tx.refundRecord.create({
      data: {
        orderId: order.id,
        orderItemId: targetItem.id,
        amount: targetItem.unitPrice,
        currency: targetItem.currency,
        refundTransactionRef,
        reason,
        stockRestored: restoredCopies > 0,
        restoredCopies,
        createdAt: now,
      },
    });

    const serverName = fromPrismaGameServer(targetItem.gameServer);
    await recordOrderEvent(tx, {
      orderId: order.id,
      orderItemId: targetItem.id,
      eventType: "ITEM_REFUNDED",
      message: `${targetItem.cardTitleSnapshot} (${serverName}) — ${refundTransactionRef}`,
      createdAt: now,
    });

    return refundRow;
  }

  private async refundPaymentReviewOrderInTx(
    tx: Prisma.TransactionClient,
    order: OrderForRefund,
    refundTransactionRef: string,
    reason: string,
    now: Date,
  ) {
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
        paymentReviewResolutionNotes: reason || refundTransactionRef,
        paymentReviewResolvedAt: now,
        updatedAt: now,
      },
    });

    const totalReceived = order.paymentTransactions.reduce(
      (sum, entry) => sum + entry.amountVnd,
      0,
    );
    const refundAmount = totalReceived > 0 ? totalReceived : order.totalAmount;

    const refundRow = await tx.refundRecord.create({
      data: {
        orderId: order.id,
        orderItemId: null,
        amount: refundAmount,
        currency: order.currency,
        refundTransactionRef,
        reason,
        stockRestored: false,
        restoredCopies: 0,
        createdAt: now,
      },
    });

    await recordOrderEvent(tx, {
      orderId: order.id,
      eventType: "ORDER_REFUNDED",
      message: refundTransactionRef,
      createdAt: now,
    });

    return refundRow;
  }

  private async refundFullPaidOrderInTx(
    tx: Prisma.TransactionClient,
    order: OrderForRefund,
    refundTransactionRef: string,
    reason: string,
    now: Date,
  ) {
    if (!FULFILLABLE_ORDER_STATUSES.has(order.status)) {
      throw new FulfillmentError(
        "ORDER_NOT_REFUNDABLE",
        `Order ${order.orderCode} cannot be refunded in status ${order.status}.`,
      );
    }

    if (order.items.some((item) => item.status === "GIFTED")) {
      throw new FulfillmentError(
        "ITEM_ALREADY_GIFTED",
        "Cannot perform a full Order refund because one or more Order Items have already been Gifted. Refund remaining ungifted items individually.",
      );
    }

    const refundableItems = order.items.filter(
      (item) =>
        item.status === "WAITING_FOR_GIFT" ||
        item.status === "FRIEND_REQUEST_SENT",
    );

    if (refundableItems.length === 0) {
      throw new FulfillmentError(
        "ORDER_NOT_REFUNDABLE",
        "No refundable ungifted Order Items remain on this Order.",
      );
    }

    const countByInstance = new Map<string, number>();
    for (const item of refundableItems) {
      countByInstance.set(
        item.cardInstanceId,
        (countByInstance.get(item.cardInstanceId) ?? 0) + 1,
      );
    }

    const totalRestoredCopies = await this.restoreCardInstanceGifts(
      tx,
      countByInstance,
      now,
    );

    const refundableItemIds = refundableItems.map((item) => item.id);

    await tx.stockReservation.updateMany({
      where: { orderItemId: { in: refundableItemIds } },
      data: {
        status: "RELEASED",
        releasedAt: now,
        updatedAt: now,
      },
    });

    await tx.orderItem.updateMany({
      where: { id: { in: refundableItemIds } },
      data: {
        status: "REFUNDED",
        updatedAt: now,
      },
    });

    await tx.order.update({
      where: { id: order.id },
      data: {
        status: "REFUNDED",
        updatedAt: now,
      },
    });

    const refundAmount = refundableItems.reduce(
      (sum, item) => sum + item.unitPrice,
      0,
    );

    const refundRow = await tx.refundRecord.create({
      data: {
        orderId: order.id,
        orderItemId: null,
        amount: refundAmount,
        currency: order.currency,
        refundTransactionRef,
        reason,
        stockRestored: totalRestoredCopies > 0,
        restoredCopies: totalRestoredCopies,
        createdAt: now,
      },
    });

    await recordOrderEvent(tx, {
      orderId: order.id,
      eventType: "ORDER_REFUNDED",
      message: refundTransactionRef,
      createdAt: now,
    });

    return refundRow;
  }

  async processRefund(
    orderId: string,
    input: RefundOrderInput,
  ): Promise<{ order: SellerOrderRecord; refundRecord: RefundRecordDto }> {
    const validOrderId = entityIdSchema.parse(orderId);
    const parsed = refundOrderSchema.parse(input);
    const now = this.clock.now();

    const createdRefund = await this.prisma.$transaction(async (tx) => {
      await this.lockOrderForUpdate(tx, validOrderId);

      const order = await tx.order.findUniqueOrThrow({
        where: { id: validOrderId },
        include: {
          items: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
          paymentTransactions: true,
        },
      });

      if (parsed.orderItemId) {
        return this.refundSingleItemInTx(
          tx,
          order,
          parsed.orderItemId,
          parsed.refundTransactionRef,
          parsed.reason,
          now,
        );
      }

      if (order.status === "PAYMENT_REVIEW") {
        return this.refundPaymentReviewOrderInTx(
          tx,
          order,
          parsed.refundTransactionRef,
          parsed.reason,
          now,
        );
      }

      return this.refundFullPaidOrderInTx(
        tx,
        order,
        parsed.refundTransactionRef,
        parsed.reason,
        now,
      );
    });

    const updatedOrder = await this.orderService.getSellerOrderById(validOrderId);
    if (!updatedOrder) {
      throw new FulfillmentError("ORDER_NOT_FOUND", "Order not found.");
    }

    return {
      order: updatedOrder,
      refundRecord: {
        id: createdRefund.id,
        orderId: createdRefund.orderId,
        orderItemId: createdRefund.orderItemId,
        amount: createdRefund.amount,
        currency: createdRefund.currency,
        refundTransactionRef: createdRefund.refundTransactionRef,
        reason: createdRefund.reason,
        stockRestored: createdRefund.stockRestored,
        restoredCopies: createdRefund.restoredCopies,
        createdAt: createdRefund.createdAt,
      },
    };
  }
}
