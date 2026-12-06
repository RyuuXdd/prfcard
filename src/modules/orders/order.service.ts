import { randomBytes } from "node:crypto";
import type {
  GameServer as PrismaGameServer,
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
import type { Clock } from "@/shared/clock/clock";
import type { GameServer } from "@/shared/domain/game-server";
import {
  activeStockReservationWhere,
  computeUnreservedGifts,
} from "@/shared/domain/stock-reservation";
import type { EmailPort } from "@/shared/ports/email.port";
import {
  buildVietQrPaymentInstructions,
  guestCheckoutSchema,
  RESERVATION_TTL_MS,
  trackingTokenSchema,
  type GuestCheckoutInput,
  type VietQrBankConfig,
  type VietQrPaymentInstructions,
} from "./order.schemas";

export type OrderErrorCode =
  | "OUT_OF_STOCK"
  | "PROFILE_CARD_NOT_FOUND"
  | "ORDER_NOT_FOUND"
  | "ORDER_NOT_CANCELLABLE";

export class OrderError extends Error {
  public readonly code: OrderErrorCode;

  constructor(code: OrderErrorCode, message: string) {
    super(message);
    this.name = "OrderError";
    this.code = code;
  }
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
  items: PublicOrderItemRecord[];
  paymentInstructions: VietQrPaymentInstructions | null;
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

function generateOrderCode(now: Date): string {
  const yy = String(now.getUTCFullYear()).slice(-2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");
  const rand = randomBytes(3).toString("hex").toUpperCase();
  return `PRF-${yy}${mm}${dd}-${rand}`;
}

function generateTrackingToken(): string {
  return randomBytes(24).toString("hex");
}

function mapPublicOrder(
  row: {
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
    items: Array<{
      id: string;
      profileCardId: string;
      cardTitleSnapshot: string;
      gameServer: PrismaGameServer;
      unitPrice: number;
      currency: string;
      buyerIgn: string;
      status: OrderItemStatus;
    }>;
  },
  vietqrConfig: VietQrBankConfig,
): PublicOrderRecord {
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
    items: row.items.map((item) => ({
      id: item.id,
      profileCardId: item.profileCardId,
      cardTitleSnapshot: item.cardTitleSnapshot,
      gameServer: fromPrismaGameServer(item.gameServer),
      unitPrice: item.unitPrice,
      currency: item.currency,
      buyerIgn: item.buyerIgn,
      status: item.status,
    })),
    paymentInstructions:
      row.status === "PENDING_PAYMENT" && row.paymentMethod === "VIETQR"
        ? buildVietQrPaymentInstructions(
            { orderCode: row.orderCode, amountVnd: row.totalAmount },
            vietqrConfig,
          )
        : null,
  };
}

export class OrderService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
    private readonly emailPort: EmailPort,
    private readonly config: OrderServiceConfig,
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

    return updated.count;
  }

  async createWebsiteGuestOrder(
    input: GuestCheckoutInput,
  ): Promise<PublicOrderRecord> {
    const parsed = guestCheckoutSchema.parse(input);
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

      // Compute mutable in-transaction unreserved gifts per locked CardInstance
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
          userId: null,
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

      const createdItems = [];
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

        createdItems.push(orderItem);
      }

      return {
        ...order,
        items: createdItems,
      };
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
      include: {
        items: {
          orderBy: { createdAt: "asc" },
        },
      },
    });

    return row ? mapPublicOrder(row, this.config.vietqr) : null;
  }

  async cancelUnpaidOrderByTrackingToken(
    token: string,
  ): Promise<PublicOrderRecord> {
    const validToken = trackingTokenSchema.parse(token);
    const now = this.clock.now();

    const updated = await this.prisma.$transaction(async (tx) => {
      await this.expireOverdueOrders(tx);

      const existing = await tx.order.findUnique({
        where: { trackingToken: validToken },
        include: { items: { orderBy: { createdAt: "asc" } } },
      });

      if (!existing) {
        throw new OrderError("ORDER_NOT_FOUND", "Order not found.");
      }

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

      return tx.order.update({
        where: { id: existing.id },
        data: {
          status: "CANCELLED",
          cancelledAt: now,
          updatedAt: now,
        },
        include: {
          items: { orderBy: { createdAt: "asc" } },
        },
      });
    });

    return mapPublicOrder(updated, this.config.vietqr);
  }
}
