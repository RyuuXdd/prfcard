import type {
  GameServer as PrismaGameServer,
  PrismaClient,
} from "@/generated/prisma/client";
import {
  fromPrismaGameServer,
  toPrismaGameServer,
} from "@/infrastructure/db/game-server.mapper";
import type { Clock } from "@/shared/clock/clock";
import {
  MAX_CARDS_PER_HOLDER_ACCOUNT,
  type GameServer,
} from "@/shared/domain/game-server";
import { entityIdSchema } from "@/shared/validation/id.schema";
import {
  createHolderAccountSchema,
  refillCardInstanceSchema,
  updateCardInstanceStockSchema,
  updateHolderAccountSchema,
  upsertCardInstanceSchema,
  type CreateHolderAccountInput,
  type RefillCardInstanceInput,
  type UpdateCardInstanceStockInput,
  type UpdateHolderAccountInput,
  type UpsertCardInstanceInput,
} from "./inventory.schemas";

export type InventoryErrorCode =
  | "DUPLICATE_HOLDER_ACCOUNT"
  | "HOLDER_ACCOUNT_NOT_FOUND"
  | "HOLDER_ACCOUNT_ARCHIVED"
  | "HOLDER_SERVER_IMMUTABLE"
  | "HOLDER_CAPACITY_EXCEEDED"
  | "PROFILE_CARD_NOT_FOUND"
  | "PROFILE_CARD_ARCHIVED"
  | "CARD_INSTANCE_NOT_FOUND"
  | "CARD_INSTANCE_ARCHIVED"
  | "INVALID_REFILL_COUNT";

export class InventoryError extends Error {
  public readonly code: InventoryErrorCode;

  constructor(code: InventoryErrorCode, message: string) {
    super(message);
    this.name = "InventoryError";
    this.code = code;
  }
}

export interface HolderCardSummary {
  cardInstanceId: string;
  profileCardId: string;
  title: string;
  slug: string;
  previewImageUrl: string;
  archivedAt: Date | null;
  remainingGifts: number;
  isInStock: boolean;
}

export interface HolderAccountRecord {
  id: string;
  gameServer: GameServer;
  inGameName: string;
  notes: string;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  cardCount: number;
  maxCards: number;
  inStockCount: number;
  outOfStockCount: number;
  isInStock: boolean;
  cards: HolderCardSummary[];
}

export interface CardInstanceRecord {
  id: string;
  profileCardId: string;
  profileCardTitle: string;
  profileCardSlug: string;
  holderAccountId: string;
  holderInGameName: string;
  holderArchived: boolean;
  gameServer: GameServer;
  remainingGifts: number;
  lastRefilledAt: Date | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const HOLDER_ACCOUNT_INCLUDE = {
  cardInstances: {
    where: { archivedAt: null },
    include: {
      profileCard: {
        select: {
          id: true,
          codeNumber: true,
          title: true,
          slug: true,
          previewImageUrl: true,
          archivedAt: true,
        },
      },
    },
    orderBy: { profileCard: { codeNumber: "asc" as const } },
  },
};

const CARD_INSTANCE_INCLUDE = {
  profileCard: { select: { title: true, slug: true } },
  holderAccount: { select: { inGameName: true, archivedAt: true } },
} as const;

function mapHolderAccount(row: {
  id: string;
  gameServer: PrismaGameServer;
  inGameName: string;
  notes: string;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  cardInstances?: Array<{
    id: string;
    remainingGifts: number;
    profileCard: {
      id: string;
      codeNumber: number;
      title: string;
      slug: string;
      previewImageUrl: string;
      archivedAt: Date | null;
    };
  }>;
}): HolderAccountRecord {
  const cards: HolderCardSummary[] = (row.cardInstances ?? []).map((inst) => ({
    cardInstanceId: inst.id,
    profileCardId: inst.profileCard.id,
    title: inst.profileCard.title,
    slug: inst.profileCard.slug,
    previewImageUrl: inst.profileCard.previewImageUrl,
    archivedAt: inst.profileCard.archivedAt,
    remainingGifts: inst.remainingGifts,
    isInStock: inst.remainingGifts > 0,
  }));

  const inStockCount = cards.filter((card) => card.isInStock).length;
  const outOfStockCount = cards.length - inStockCount;

  return {
    id: row.id,
    gameServer: fromPrismaGameServer(row.gameServer),
    inGameName: row.inGameName,
    notes: row.notes,
    archivedAt: row.archivedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    cardCount: cards.length,
    maxCards: MAX_CARDS_PER_HOLDER_ACCOUNT,
    inStockCount,
    outOfStockCount,
    isInStock: inStockCount > 0,
    cards,
  };
}

function mapCardInstance(row: {
  id: string;
  profileCardId: string;
  holderAccountId: string;
  gameServer: PrismaGameServer;
  remainingGifts: number;
  lastRefilledAt: Date | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  profileCard: { title: string; slug: string };
  holderAccount: { inGameName: string; archivedAt: Date | null };
}): CardInstanceRecord {
  return {
    id: row.id,
    profileCardId: row.profileCardId,
    profileCardTitle: row.profileCard.title,
    profileCardSlug: row.profileCard.slug,
    holderAccountId: row.holderAccountId,
    holderInGameName: row.holderAccount.inGameName,
    holderArchived: row.holderAccount.archivedAt !== null,
    gameServer: fromPrismaGameServer(row.gameServer),
    remainingGifts: row.remainingGifts,
    lastRefilledAt: row.lastRefilledAt,
    archivedAt: row.archivedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export class InventoryService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
  ) {}

  async listHolderAccounts(options?: {
    includeArchived?: boolean;
  }): Promise<HolderAccountRecord[]> {
    const rows = await this.prisma.holderAccount.findMany({
      where: options?.includeArchived ? {} : { archivedAt: null },
      include: HOLDER_ACCOUNT_INCLUDE,
      orderBy: [
        { archivedAt: "asc" },
        { gameServer: "asc" },
        { inGameName: "asc" },
      ],
    });
    return rows.map(mapHolderAccount);
  }

  async createHolderAccount(
    input: CreateHolderAccountInput,
  ): Promise<HolderAccountRecord> {
    const parsed = createHolderAccountSchema.parse(input);
    const prismaServer = toPrismaGameServer(parsed.gameServer);

    const existing = await this.prisma.holderAccount.findFirst({
      where: {
        gameServer: prismaServer,
        archivedAt: null,
        inGameName: { equals: parsed.inGameName, mode: "insensitive" },
      },
    });
    if (existing) {
      throw new InventoryError(
        "DUPLICATE_HOLDER_ACCOUNT",
        `Active Holder Account "${parsed.inGameName}" already exists on ${parsed.gameServer}.`,
      );
    }

    const now = this.clock.now();
    const created = await this.prisma.holderAccount.create({
      data: {
        gameServer: prismaServer,
        inGameName: parsed.inGameName,
        notes: parsed.notes,
        createdAt: now,
        updatedAt: now,
      },
      include: HOLDER_ACCOUNT_INCLUDE,
    });

    return mapHolderAccount(created);
  }

  async updateHolderAccount(
    id: string,
    input: UpdateHolderAccountInput,
  ): Promise<HolderAccountRecord> {
    const validId = entityIdSchema.parse(id);
    const parsed = updateHolderAccountSchema.parse(input);
    const prismaServer = toPrismaGameServer(parsed.gameServer);

    const existing = await this.prisma.holderAccount.findUnique({
      where: { id: validId },
      include: { _count: { select: { cardInstances: true } } },
    });
    if (!existing) {
      throw new InventoryError(
        "HOLDER_ACCOUNT_NOT_FOUND",
        "Holder Account not found.",
      );
    }

    if (
      existing.gameServer !== prismaServer &&
      existing._count.cardInstances > 0
    ) {
      throw new InventoryError(
        "HOLDER_SERVER_IMMUTABLE",
        "Cannot change Game Server for a Holder Account that already owns Card Instances.",
      );
    }

    const duplicate = await this.prisma.holderAccount.findFirst({
      where: {
        id: { not: validId },
        gameServer: prismaServer,
        archivedAt: null,
        inGameName: { equals: parsed.inGameName, mode: "insensitive" },
      },
    });
    if (duplicate) {
      throw new InventoryError(
        "DUPLICATE_HOLDER_ACCOUNT",
        `Active Holder Account "${parsed.inGameName}" already exists on ${parsed.gameServer}.`,
      );
    }

    const updated = await this.prisma.holderAccount.update({
      where: { id: validId },
      data: {
        gameServer: prismaServer,
        inGameName: parsed.inGameName,
        notes: parsed.notes,
        updatedAt: this.clock.now(),
      },
      include: HOLDER_ACCOUNT_INCLUDE,
    });

    return mapHolderAccount(updated);
  }

  async archiveHolderAccount(id: string): Promise<HolderAccountRecord> {
    const validId = entityIdSchema.parse(id);
    const existing = await this.prisma.holderAccount.findUnique({
      where: { id: validId },
    });
    if (!existing) {
      throw new InventoryError(
        "HOLDER_ACCOUNT_NOT_FOUND",
        "Holder Account not found.",
      );
    }

    const now = this.clock.now();
    const updated = await this.prisma.holderAccount.update({
      where: { id: validId },
      data: {
        archivedAt: existing.archivedAt ?? now,
        updatedAt: now,
      },
      include: HOLDER_ACCOUNT_INCLUDE,
    });

    return mapHolderAccount(updated);
  }

  async listCardInstances(options?: {
    profileCardId?: string;
    includeArchived?: boolean;
  }): Promise<CardInstanceRecord[]> {
    const profileCardId = options?.profileCardId
      ? entityIdSchema.parse(options.profileCardId)
      : undefined;

    const rows = await this.prisma.cardInstance.findMany({
      where: {
        ...(profileCardId ? { profileCardId } : {}),
        ...(options?.includeArchived
          ? {}
          : {
              archivedAt: null,
              holderAccount: { archivedAt: null },
            }),
      },
      include: CARD_INSTANCE_INCLUDE,
      orderBy: [
        { gameServer: "asc" },
        { profileCard: { title: "asc" } },
        { holderAccount: { inGameName: "asc" } },
      ],
    });

    return rows.map(mapCardInstance);
  }

  async upsertCardInstance(
    input: UpsertCardInstanceInput,
  ): Promise<CardInstanceRecord> {
    const parsed = upsertCardInstanceSchema.parse(input);

    const [card, holder] = await Promise.all([
      this.prisma.profileCard.findUnique({
        where: { id: parsed.profileCardId },
      }),
      this.prisma.holderAccount.findUnique({
        where: { id: parsed.holderAccountId },
      }),
    ]);

    if (!card) {
      throw new InventoryError(
        "PROFILE_CARD_NOT_FOUND",
        "Profile Card not found.",
      );
    }
    if (card.archivedAt !== null) {
      throw new InventoryError(
        "PROFILE_CARD_ARCHIVED",
        "Cannot allocate a Card Instance to an archived Profile Card.",
      );
    }
    if (!holder) {
      throw new InventoryError(
        "HOLDER_ACCOUNT_NOT_FOUND",
        "Holder Account not found.",
      );
    }
    if (holder.archivedAt !== null) {
      throw new InventoryError(
        "HOLDER_ACCOUNT_ARCHIVED",
        "Cannot allocate a Card Instance to an archived Holder Account.",
      );
    }

    const existing = await this.prisma.cardInstance.findUnique({
      where: {
        profileCardId_holderAccountId: {
          profileCardId: card.id,
          holderAccountId: holder.id,
        },
      },
      select: { id: true, archivedAt: true },
    });

    if (!existing || existing.archivedAt !== null) {
      const activeCount = await this.prisma.cardInstance.count({
        where: {
          holderAccountId: holder.id,
          archivedAt: null,
        },
      });
      if (activeCount >= MAX_CARDS_PER_HOLDER_ACCOUNT) {
        throw new InventoryError(
          "HOLDER_CAPACITY_EXCEEDED",
          `Holder Account already holds the maximum of ${MAX_CARDS_PER_HOLDER_ACCOUNT} Profile Cards.`,
        );
      }
    }

    const now = this.clock.now();
    const record = await this.prisma.cardInstance.upsert({
      where: {
        profileCardId_holderAccountId: {
          profileCardId: card.id,
          holderAccountId: holder.id,
        },
      },
      create: {
        profileCardId: card.id,
        holderAccountId: holder.id,
        gameServer: holder.gameServer,
        remainingGifts: parsed.remainingGifts,
        createdAt: now,
        updatedAt: now,
      },
      update: {
        gameServer: holder.gameServer,
        remainingGifts: parsed.remainingGifts,
        archivedAt: null,
        updatedAt: now,
      },
      include: CARD_INSTANCE_INCLUDE,
    });

    return mapCardInstance(record);
  }

  async updateCardInstanceStock(
    id: string,
    input: UpdateCardInstanceStockInput,
  ): Promise<CardInstanceRecord> {
    const validId = entityIdSchema.parse(id);
    const parsed = updateCardInstanceStockSchema.parse(input);

    const existing = await this.prisma.cardInstance.findUnique({
      where: { id: validId },
      include: { holderAccount: true, profileCard: true },
    });
    if (!existing) {
      throw new InventoryError(
        "CARD_INSTANCE_NOT_FOUND",
        "Card Instance not found.",
      );
    }
    if (existing.archivedAt !== null) {
      throw new InventoryError(
        "CARD_INSTANCE_ARCHIVED",
        "Cannot update stock on an archived Card Instance.",
      );
    }
    if (existing.profileCard.archivedAt !== null) {
      throw new InventoryError(
        "PROFILE_CARD_ARCHIVED",
        "Cannot update stock on an archived Profile Card.",
      );
    }
    if (existing.holderAccount.archivedAt !== null) {
      throw new InventoryError(
        "HOLDER_ACCOUNT_ARCHIVED",
        "Cannot update stock on an archived Holder Account.",
      );
    }

    const updated = await this.prisma.cardInstance.update({
      where: { id: validId },
      data: {
        remainingGifts: parsed.remainingGifts,
        updatedAt: this.clock.now(),
      },
      include: CARD_INSTANCE_INCLUDE,
    });

    return mapCardInstance(updated);
  }

  async refillCardInstance(
    id: string,
    input: RefillCardInstanceInput = {},
  ): Promise<CardInstanceRecord> {
    const validId = entityIdSchema.parse(id);
    const parsed = refillCardInstanceSchema.parse(input);

    const existing = await this.prisma.cardInstance.findUnique({
      where: { id: validId },
      include: { holderAccount: true, profileCard: true },
    });
    if (!existing) {
      throw new InventoryError(
        "CARD_INSTANCE_NOT_FOUND",
        "Card Instance not found.",
      );
    }
    if (existing.profileCard.archivedAt !== null) {
      throw new InventoryError(
        "PROFILE_CARD_ARCHIVED",
        "Cannot Refill an archived Profile Card.",
      );
    }
    if (existing.holderAccount.archivedAt !== null) {
      throw new InventoryError(
        "HOLDER_ACCOUNT_ARCHIVED",
        "Cannot Refill on an archived Holder Account.",
      );
    }
    if (parsed.remainingGifts < existing.remainingGifts) {
      throw new InventoryError(
        "INVALID_REFILL_COUNT",
        "Refill cannot reduce remaining gifts below the current count.",
      );
    }

    const now = this.clock.now();
    const updated = await this.prisma.cardInstance.update({
      where: { id: validId },
      data: {
        remainingGifts: parsed.remainingGifts,
        lastRefilledAt: now,
        archivedAt: null,
        updatedAt: now,
      },
      include: CARD_INSTANCE_INCLUDE,
    });

    return mapCardInstance(updated);
  }
}
