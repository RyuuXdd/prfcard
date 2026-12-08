import type {
  GameServer as PrismaGameServer,
  Prisma,
  PrismaClient,
} from "@/generated/prisma/client";
import { toPrismaGameServer } from "@/infrastructure/db/game-server.mapper";
import type { SellerNotificationService } from "@/modules/notifications/notification.service";
import type { Clock } from "@/shared/clock/clock";
import {
  activeStockReservationWhere,
  computeUnreservedGifts,
} from "@/shared/domain/stock-reservation";
import { entityIdSchema } from "@/shared/validation/id.schema";
import {
  createManualOrderSchema,
  extendReservationSchema,
  type CreateManualOrderInput,
  type ExtendReservationInput,
} from "./manual-order.schemas";
import { recordOrderEvent } from "./order-events";
import { RESERVATION_TTL_MS } from "./order.schemas";
import {
  generateOrderCode,
  generateTrackingToken,
  OrderError,
  type OrderService,
  type SellerOrderRecord,
} from "./order.service";

interface LockedCardInstanceRow {
  id: string;
  profileCardId: string;
  holderAccountId: string;
  gameServer: PrismaGameServer;
  remainingGifts: number;
}

export class ManualOrderService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
    private readonly orderService: OrderService,
    private readonly notificationService?: SellerNotificationService,
  ) {}

  private async reloadSellerOrderOrThrow(
    orderId: string,
  ): Promise<SellerOrderRecord> {
    const record = await this.orderService.getSellerOrderById(orderId);
    if (!record) {
      throw new OrderError("ORDER_NOT_FOUND", "Order not found.");
    }
    return record;
  }

  private async lockPendingManualOrder(
    tx: Prisma.TransactionClient,
    orderId: string,
    now: Date,
    notPendingErrorCode: "ORDER_NOT_PENDING_PAYMENT" | "ORDER_NOT_CANCELLABLE",
  ) {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "order"
      WHERE "id" = ${orderId}
      FOR UPDATE
    `;

    if (locked.length === 0) {
      throw new OrderError("ORDER_NOT_FOUND", "Order not found.");
    }

    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: {
        items: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
      },
    });

    if (order.salesChannel === "WEBSITE") {
      throw new OrderError(
        "MANUAL_ORDER_REQUIRED",
        `Order ${order.orderCode} is a WEBSITE Order, not a Manual Order.`,
      );
    }

    // Explicitly re-check TTL after acquiring FOR UPDATE so a row skipped by
    // concurrent SKIP LOCKED expiry can never be extended or marked Paid past expiresAt.
    if (
      order.status === "PENDING_PAYMENT" &&
      order.expiresAt.getTime() <= now.getTime()
    ) {
      await tx.stockReservation.updateMany({
        where: { orderId: order.id, status: "ACTIVE" },
        data: {
          status: "EXPIRED",
          releasedAt: now,
          updatedAt: now,
        },
      });
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: "EXPIRED",
          expiredAt: now,
          updatedAt: now,
        },
      });
      await recordOrderEvent(tx, {
        orderId: order.id,
        eventType: "ORDER_EXPIRED",
        createdAt: now,
      });
      throw new OrderError(
        notPendingErrorCode,
        `Manual Order ${order.orderCode} has expired and can no longer be modified.`,
      );
    }

    if (order.status !== "PENDING_PAYMENT") {
      throw new OrderError(
        notPendingErrorCode,
        `Manual Order ${order.orderCode} must be in Pending Payment (current status: ${order.status}).`,
      );
    }

    return order;
  }

  async createManualOrder(
    input: CreateManualOrderInput,
  ): Promise<SellerOrderRecord> {
    const parsed = createManualOrderSchema.parse(input);
    const now = this.clock.now();
    const expiresAt = new Date(now.getTime() + RESERVATION_TTL_MS);
    const prismaServer = toPrismaGameServer(parsed.gameServer);

    const createdId = await this.prisma.$transaction(async (tx) => {
      await this.orderService.expireOverdueOrders(tx);

      const card = await tx.profileCard.findFirst({
        where: {
          id: parsed.profileCardId,
          archivedAt: null,
        },
        select: { id: true, title: true },
      });

      if (!card) {
        throw new OrderError(
          "PROFILE_CARD_NOT_FOUND",
          "Selected Profile Card is not available.",
        );
      }

      const lockedInstances = await tx.$queryRaw<LockedCardInstanceRow[]>`
        SELECT ci."id", ci."profileCardId", ci."holderAccountId", ci."gameServer", ci."remainingGifts"
        FROM "card_instance" ci
        INNER JOIN "holder_account" ha ON ha."id" = ci."holderAccountId"
        INNER JOIN "profile_card" pc ON pc."id" = ci."profileCardId"
        WHERE ci."archivedAt" IS NULL
          AND ha."archivedAt" IS NULL
          AND pc."archivedAt" IS NULL
          AND ci."profileCardId" = ${parsed.profileCardId}
          AND ci."gameServer" = ${prismaServer}::"GameServer"
        ORDER BY ci."id" ASC
        FOR UPDATE OF ci
      `;

      const lockedIds = lockedInstances.map((row) => row.id);
      const activeCounts = new Map<string, number>();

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
          activeCounts.set(row.cardInstanceId, row._count._all);
        }
      }

      const availablePool = lockedInstances.map((inst) => ({
        ...inst,
        available: computeUnreservedGifts(
          inst.remainingGifts,
          activeCounts.get(inst.id) ?? 0,
        ),
      }));

      const allocations: Array<{
        cardInstanceId: string;
        holderAccountId: string;
        buyerIgn: string;
      }> = [];

      for (const buyerIgn of parsed.buyerIgns) {
        const match = availablePool.find(
          (candidate) => candidate.available > 0,
        );
        if (!match) {
          throw new OrderError(
            "OUT_OF_STOCK",
            `Out of Stock / Temporarily Unavailable for "${card.title}" on ${parsed.gameServer}.`,
          );
        }
        match.available -= 1;
        allocations.push({
          cardInstanceId: match.id,
          holderAccountId: match.holderAccountId,
          buyerIgn,
        });
      }

      const totalAmount = parsed.unitPrice * allocations.length;
      const orderCode = generateOrderCode(now);
      const trackingToken = generateTrackingToken();

      const order = await tx.order.create({
        data: {
          orderCode,
          trackingToken,
          salesChannel: parsed.salesChannel,
          userId: null,
          buyerEmail: parsed.buyerEmail,
          buyerName: parsed.buyerName,
          buyerDiscordId: parsed.buyerDiscordId,
          notes: parsed.notes,
          currency: parsed.currency,
          totalAmount,
          status: "PENDING_PAYMENT",
          paymentMethod: parsed.paymentMethod,
          expiresAt,
          createdAt: now,
          updatedAt: now,
        },
      });

      for (const alloc of allocations) {
        const orderItem = await tx.orderItem.create({
          data: {
            orderId: order.id,
            profileCardId: card.id,
            cardInstanceId: alloc.cardInstanceId,
            holderAccountId: alloc.holderAccountId,
            gameServer: prismaServer,
            cardTitleSnapshot: card.title,
            unitPrice: parsed.unitPrice,
            currency: parsed.currency,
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
        message: `${parsed.salesChannel} (${parsed.paymentMethod})`,
        createdAt: now,
      });

      return order.id;
    });

    return this.reloadSellerOrderOrThrow(createdId);
  }

  async extendManualOrderReservation(
    orderId: string,
    input?: ExtendReservationInput,
  ): Promise<SellerOrderRecord> {
    const validId = entityIdSchema.parse(orderId);
    const parsed = extendReservationSchema.parse(input ?? {});
    const now = this.clock.now();

    await this.prisma.$transaction(async (tx) => {
      await this.orderService.expireOverdueOrders(tx);
      const order = await this.lockPendingManualOrder(
        tx,
        validId,
        now,
        "ORDER_NOT_PENDING_PAYMENT",
      );

      const newExpiresAt = new Date(
        order.expiresAt.getTime() + parsed.additionalMinutes * 60 * 1000,
      );

      await tx.order.update({
        where: { id: order.id },
        data: {
          expiresAt: newExpiresAt,
          updatedAt: now,
        },
      });

      await tx.stockReservation.updateMany({
        where: { orderId: order.id, status: "ACTIVE" },
        data: {
          expiresAt: newExpiresAt,
          updatedAt: now,
        },
      });

      await recordOrderEvent(tx, {
        orderId: order.id,
        eventType: "RESERVATION_EXTENDED",
        message: `+${parsed.additionalMinutes}m`,
        createdAt: now,
      });
    });

    return this.reloadSellerOrderOrThrow(validId);
  }

  async cancelManualOrder(orderId: string): Promise<SellerOrderRecord> {
    const validId = entityIdSchema.parse(orderId);
    const now = this.clock.now();

    await this.prisma.$transaction(async (tx) => {
      await this.orderService.expireOverdueOrders(tx);
      const order = await this.lockPendingManualOrder(
        tx,
        validId,
        now,
        "ORDER_NOT_CANCELLABLE",
      );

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
          status: "CANCELLED",
          updatedAt: now,
        },
      });

      await tx.order.update({
        where: { id: order.id },
        data: {
          status: "CANCELLED",
          cancelledAt: now,
          updatedAt: now,
        },
      });

      await recordOrderEvent(tx, {
        orderId: order.id,
        eventType: "ORDER_CANCELLED",
        message: "Seller",
        createdAt: now,
      });
    });

    return this.reloadSellerOrderOrThrow(validId);
  }

  async confirmManualOrderPaid(orderId: string): Promise<SellerOrderRecord> {
    const validId = entityIdSchema.parse(orderId);
    const now = this.clock.now();

    const confirmedSummary = await this.prisma.$transaction(async (tx) => {
      await this.orderService.expireOverdueOrders(tx);
      const order = await this.lockPendingManualOrder(
        tx,
        validId,
        now,
        "ORDER_NOT_PENDING_PAYMENT",
      );

      const countByInstance = new Map<string, number>();
      for (const item of order.items) {
        countByInstance.set(
          item.cardInstanceId,
          (countByInstance.get(item.cardInstanceId) ?? 0) + 1,
        );
      }

      const sortedInstanceIds = [...countByInstance.keys()].sort();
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

      const instanceMap = new Map(lockedInstances.map((row) => [row.id, row]));
      for (const [instanceId, required] of countByInstance.entries()) {
        const inst = instanceMap.get(instanceId);
        if (!inst || !inst.isActive || inst.remainingGifts < required) {
          throw new OrderError(
            "OUT_OF_STOCK",
            `Allocated Card Instance no longer has enough remaining gifts to confirm Manual Order ${order.orderCode}.`,
          );
        }
      }

      for (const [instanceId, required] of countByInstance.entries()) {
        await tx.cardInstance.update({
          where: { id: instanceId },
          data: {
            remainingGifts: { decrement: required },
            updatedAt: now,
          },
        });
      }

      await tx.stockReservation.updateMany({
        where: { orderId: order.id, status: "ACTIVE" },
        data: {
          status: "SOLD",
          releasedAt: null,
          updatedAt: now,
        },
      });

      await tx.orderItem.updateMany({
        where: { orderId: order.id },
        data: {
          status: "WAITING_FOR_GIFT",
          updatedAt: now,
        },
      });

      await tx.order.update({
        where: { id: order.id },
        data: {
          status: "PAID",
          paidAt: now,
          updatedAt: now,
        },
      });

      await recordOrderEvent(tx, {
        orderId: order.id,
        eventType: "ORDER_PAID",
        message: order.paymentMethod,
        createdAt: now,
      });

      return {
        orderId: order.id,
        orderCode: order.orderCode,
        salesChannel: order.salesChannel,
        totalAmount: order.totalAmount,
        currency: order.currency,
        itemCount: order.items.length,
        paymentMethodLabel: order.paymentMethod,
      };
    });

    if (this.notificationService) {
      await this.notificationService.notifyOrderPaid(confirmedSummary);
    }

    return this.reloadSellerOrderOrThrow(validId);
  }
}
