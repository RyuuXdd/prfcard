import { randomUUID } from "node:crypto";
import type {
  GameServer as PrismaGameServer,
  Prisma,
  PrismaClient,
} from "@/generated/prisma/client";
import {
  fromPrismaGameServer,
  toPrismaGameServer,
} from "@/infrastructure/db/game-server.mapper";
import type { Clock } from "@/shared/clock/clock";
import {
  createEmptyServerStockMap,
  getTotalServerStock,
  matchGameServersInQuery,
  MAX_CARDS_PER_HOLDER_ACCOUNT,
  type GameServer,
  type ServerStockMap,
} from "@/shared/domain/game-server";
import type {
  ObjectStoragePort,
  StoredObjectMeta,
} from "@/shared/ports/storage.port";
import {
  cardSlugSchema,
  catalogQuerySchema,
  createProfileCardSchema,
  createTagSchema,
  entityIdSchema,
  formatProfileCardCode,
  formatProfileCardSlug,
  slugify,
  updateProfileCardSchema,
  updateTagSchema,
  type CardAllocationInput,
  type CatalogQueryInput,
  type CreateProfileCardInput,
  type CreateTagInput,
  type UpdateProfileCardInput,
  type UpdateTagInput,
} from "./catalog.schemas";
import type { WatermarkService } from "./watermark.service";

export type CatalogErrorCode =
  | "DUPLICATE_TAG"
  | "TAG_NOT_FOUND"
  | "CARD_NOT_FOUND"
  | "HOLDER_ACCOUNT_NOT_FOUND"
  | "HOLDER_SERVER_MISMATCH"
  | "HOLDER_CAPACITY_EXCEEDED"
  | "DUPLICATE_ALLOCATION_HOLDER";

export class CatalogError extends Error {
  public readonly code: CatalogErrorCode;

  constructor(code: CatalogErrorCode, message: string) {
    super(message);
    this.name = "CatalogError";
    this.code = code;
  }
}

export interface TagRecord {
  id: string;
  name: string;
  slug: string;
}

export interface SellerCardInstanceSummary {
  id: string;
  gameServer: GameServer;
  holderAccountId: string;
  holderInGameName: string;
  remainingGifts: number;
}

export interface ProfileCardRecord {
  id: string;
  codeNumber: number;
  slug: string;
  title: string;
  description: string;
  priceUsdCents: number;
  priceVnd: number;
  previewImageKey: string;
  previewImageUrl: string;
  originalImageUrl?: string | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  tags: TagRecord[];
  serverStock: ServerStockMap;
  instances?: SellerCardInstanceSummary[];
}

interface PrismaCardWithTagsAndStock {
  id: string;
  codeNumber: number;
  slug: string;
  title: string;
  description: string;
  priceUsdCents: number;
  priceVnd: number;
  previewImageKey: string;
  previewImageUrl: string;
  originalImageKey?: string | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  tags: Array<{
    tag: {
      id: string;
      name: string;
      slug: string;
    };
  }>;
  cardInstances?: Array<{
    id: string;
    gameServer: PrismaGameServer;
    holderAccountId: string;
    remainingGifts: number;
    holderAccount?: {
      inGameName: string;
    };
  }>;
}

function buildServerStock(
  instances?: Array<{
    gameServer: PrismaGameServer;
    remainingGifts: number;
  }>,
): ServerStockMap {
  const stock = createEmptyServerStockMap();
  if (!instances) {
    return stock;
  }
  for (const instance of instances) {
    const server = fromPrismaGameServer(instance.gameServer);
    stock[server] += Math.max(0, instance.remainingGifts);
  }
  return stock;
}

function mapCard(
  row: PrismaCardWithTagsAndStock,
  options: { includeSellerInstances: boolean },
): ProfileCardRecord {
  const base: ProfileCardRecord = {
    id: row.id,
    codeNumber: row.codeNumber,
    slug: row.slug,
    title: row.title,
    description: row.description,
    priceUsdCents: row.priceUsdCents,
    priceVnd: row.priceVnd,
    previewImageKey: row.previewImageKey,
    previewImageUrl: row.previewImageUrl,
    archivedAt: row.archivedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    tags: row.tags
      .map((entry) => ({
        id: entry.tag.id,
        name: entry.tag.name,
        slug: entry.tag.slug,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    serverStock: buildServerStock(row.cardInstances),
  };

  if (options.includeSellerInstances) {
    base.originalImageUrl = row.originalImageKey
      ? `/api/seller/cards/${row.id}/original-image?v=${row.updatedAt.getTime()}`
      : null;
    base.instances = (row.cardInstances ?? [])
      .map((instance) => ({
        id: instance.id,
        gameServer: fromPrismaGameServer(instance.gameServer),
        holderAccountId: instance.holderAccountId,
        holderInGameName: instance.holderAccount?.inGameName ?? "",
        remainingGifts: instance.remainingGifts,
      }))
      .sort(
        (a, b) =>
          a.gameServer.localeCompare(b.gameServer) ||
          a.holderInGameName.localeCompare(b.holderInGameName),
      );
  }

  return base;
}

function buildPublicCardInclude() {
  return {
    tags: { include: { tag: true } },
    cardInstances: {
      where: {
        archivedAt: null,
        holderAccount: { archivedAt: null },
      },
      select: {
        id: true,
        gameServer: true,
        holderAccountId: true,
        remainingGifts: true,
      },
    },
  };
}

function buildSellerCardInclude() {
  return {
    tags: { include: { tag: true } },
    cardInstances: {
      where: {
        archivedAt: null,
        holderAccount: { archivedAt: null },
      },
      select: {
        id: true,
        gameServer: true,
        holderAccountId: true,
        remainingGifts: true,
        holderAccount: {
          select: {
            inGameName: true,
          },
        },
      },
    },
  };
}

export class CatalogService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly storage: ObjectStoragePort,
    private readonly watermarker: WatermarkService,
    private readonly clock: Clock,
  ) {}

  async listTags(): Promise<TagRecord[]> {
    return this.prisma.tag.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, slug: true },
    });
  }

  async createTag(input: CreateTagInput): Promise<TagRecord> {
    const parsed = createTagSchema.parse(input);
    const slug = slugify(parsed.name);

    const existing = await this.prisma.tag.findUnique({ where: { slug } });
    if (existing) {
      throw new CatalogError(
        "DUPLICATE_TAG",
        `Tag "${parsed.name}" already exists.`,
      );
    }

    const now = this.clock.now();
    return this.prisma.tag.create({
      data: {
        name: parsed.name,
        slug,
        createdAt: now,
        updatedAt: now,
      },
      select: { id: true, name: true, slug: true },
    });
  }

  async updateTag(id: string, input: UpdateTagInput): Promise<TagRecord> {
    const validId = entityIdSchema.parse(id);
    const parsed = updateTagSchema.parse(input);
    const slug = slugify(parsed.name);

    const target = await this.prisma.tag.findUnique({ where: { id: validId } });
    if (!target) {
      throw new CatalogError("TAG_NOT_FOUND", "Tag not found.");
    }

    const conflict = await this.prisma.tag.findUnique({ where: { slug } });
    if (conflict && conflict.id !== validId) {
      throw new CatalogError(
        "DUPLICATE_TAG",
        `Tag "${parsed.name}" already exists.`,
      );
    }

    return this.prisma.tag.update({
      where: { id: validId },
      data: {
        name: parsed.name,
        slug,
        updatedAt: this.clock.now(),
      },
      select: { id: true, name: true, slug: true },
    });
  }

  async deleteTag(id: string): Promise<void> {
    const validId = entityIdSchema.parse(id);
    const target = await this.prisma.tag.findUnique({ where: { id: validId } });
    if (!target) {
      throw new CatalogError("TAG_NOT_FOUND", "Tag not found.");
    }
    await this.prisma.tag.delete({ where: { id: validId } });
  }

  private async watermarkAndStorePreview(
    imageBuffer: Buffer,
  ): Promise<StoredObjectMeta> {
    const watermarked =
      await this.watermarker.applyDiagonalWatermark(imageBuffer);
    const key = `cards/${randomUUID()}.${watermarked.extension}`;
    return this.storage.put({
      key,
      body: watermarked.buffer,
      contentType: watermarked.contentType,
      visibility: "public",
    });
  }

  private async storePrivateOriginal(
    imageBuffer: Buffer,
  ): Promise<StoredObjectMeta> {
    const prepared = await this.watermarker.preparePrivateOriginal(imageBuffer);
    const key = `originals/${randomUUID()}.${prepared.extension}`;
    return this.storage.put({
      key,
      body: prepared.buffer,
      contentType: prepared.contentType,
      visibility: "private",
    });
  }

  private async resolveTagIds(
    tx: Prisma.TransactionClient,
    existingTagIds: string[],
    newTagNames: string[],
    now: Date,
  ): Promise<string[]> {
    const resolved = new Set<string>();

    if (existingTagIds.length > 0) {
      const found = await tx.tag.findMany({
        where: { id: { in: existingTagIds } },
        select: { id: true },
      });
      for (const row of found) {
        resolved.add(row.id);
      }
    }

    for (const rawName of newTagNames) {
      const slug = slugify(rawName);
      if (!slug) {
        continue;
      }
      const tag = await tx.tag.upsert({
        where: { slug },
        update: {},
        create: {
          name: rawName,
          slug,
          createdAt: now,
          updatedAt: now,
        },
        select: { id: true },
      });
      resolved.add(tag.id);
    }

    return [...resolved];
  }

  private async allocateNextCardCodeNumber(
    tx: Prisma.TransactionClient,
  ): Promise<number> {
    const rows = await tx.$queryRaw<Array<{ nextCode: bigint | number }>>`
      SELECT nextval(pg_get_serial_sequence('profile_card', 'codeNumber')) AS "nextCode"
    `;
    const next = rows[0]?.nextCode;
    return Number(next ?? 1);
  }

  private async syncCardAllocations(
    tx: Prisma.TransactionClient,
    profileCardId: string,
    allocations: Array<ReturnType<typeof createProfileCardSchema.parse>["allocations"] extends (infer T)[] | undefined ? T : never>,
    now: Date,
  ): Promise<void> {
    const existingInstances = await tx.cardInstance.findMany({
      where: { profileCardId },
      select: {
        id: true,
        holderAccountId: true,
        remainingGifts: true,
      },
    });
    const existingByHolderId = new Map(
      existingInstances.map((row) => [row.holderAccountId, row]),
    );
    const previousHolderIds = new Set(
      existingInstances.map((row) => row.holderAccountId),
    );

    const resolvedAllocations: Array<{
      holderAccountId: string;
      gameServer: PrismaGameServer;
      remainingGifts: number;
    }> = [];
    const seenHolderIds = new Set<string>();

    for (const entry of allocations) {
      const prismaServer = toPrismaGameServer(entry.gameServer);
      let holderId: string;

      if (entry.holderAccountId) {
        const existingHolder = await tx.holderAccount.findUnique({
          where: { id: entry.holderAccountId },
          select: { id: true, gameServer: true, archivedAt: true },
        });
        if (!existingHolder || existingHolder.archivedAt !== null) {
          throw new CatalogError(
            "HOLDER_ACCOUNT_NOT_FOUND",
            "Selected Holder Account not found or archived.",
          );
        }
        if (existingHolder.gameServer !== prismaServer) {
          throw new CatalogError(
            "HOLDER_SERVER_MISMATCH",
            `Holder Account does not belong to Game Server ${entry.gameServer}.`,
          );
        }
        holderId = existingHolder.id;
      } else {
        const ign = entry.holderInGameName!.trim();
        const existingByName = await tx.holderAccount.findFirst({
          where: {
            gameServer: prismaServer,
            archivedAt: null,
            inGameName: { equals: ign, mode: "insensitive" },
          },
          select: { id: true },
        });
        if (existingByName) {
          holderId = existingByName.id;
        } else {
          const createdHolder = await tx.holderAccount.create({
            data: {
              gameServer: prismaServer,
              inGameName: ign,
              notes: "",
              createdAt: now,
              updatedAt: now,
            },
            select: { id: true },
          });
          holderId = createdHolder.id;
        }
      }

      if (seenHolderIds.has(holderId)) {
        throw new CatalogError(
          "DUPLICATE_ALLOCATION_HOLDER",
          "Cannot assign the same Holder Account twice to the same Profile Card.",
        );
      }
      seenHolderIds.add(holderId);

      if (!existingByHolderId.has(holderId)) {
        const currentCardCount = await tx.cardInstance.count({
          where: {
            holderAccountId: holderId,
            archivedAt: null,
          },
        });
        if (currentCardCount >= MAX_CARDS_PER_HOLDER_ACCOUNT) {
          throw new CatalogError(
            "HOLDER_CAPACITY_EXCEEDED",
            `Holder Account already holds the maximum of ${MAX_CARDS_PER_HOLDER_ACCOUNT} Profile Cards.`,
          );
        }
      }

      resolvedAllocations.push({
        holderAccountId: holderId,
        gameServer: prismaServer,
        remainingGifts: entry.remainingGifts,
      });
    }

    for (const item of resolvedAllocations) {
      const prior = existingByHolderId.get(item.holderAccountId);
      const isRefill = prior !== undefined && item.remainingGifts > prior.remainingGifts;
      await tx.cardInstance.upsert({
        where: {
          profileCardId_holderAccountId: {
            profileCardId,
            holderAccountId: item.holderAccountId,
          },
        },
        create: {
          profileCardId,
          holderAccountId: item.holderAccountId,
          gameServer: item.gameServer,
          remainingGifts: item.remainingGifts,
          lastRefilledAt: item.remainingGifts > 0 ? now : null,
          createdAt: now,
          updatedAt: now,
        },
        update: {
          gameServer: item.gameServer,
          remainingGifts: item.remainingGifts,
          archivedAt: null,
          ...(isRefill ? { lastRefilledAt: now } : {}),
          updatedAt: now,
        },
      });
    }

    const removedHolderIds: string[] = [];
    for (const prevHolderId of previousHolderIds) {
      if (!seenHolderIds.has(prevHolderId)) {
        removedHolderIds.push(prevHolderId);
      }
    }

    if (removedHolderIds.length > 0) {
      await tx.cardInstance.deleteMany({
        where: {
          profileCardId,
          holderAccountId: { in: removedHolderIds },
        },
      });

      await this.pruneOrphanHolderAccounts(tx, removedHolderIds);
    }
  }

  private async pruneOrphanHolderAccounts(
    tx: Prisma.TransactionClient,
    candidateHolderIds: string[],
  ): Promise<void> {
    const uniqueIds = [...new Set(candidateHolderIds)];
    for (const holderAccountId of uniqueIds) {
      const remainingInstances = await tx.cardInstance.count({
        where: { holderAccountId },
      });
      if (remainingInstances === 0) {
        await tx.holderAccount
          .delete({ where: { id: holderAccountId } })
          .catch(() => undefined);
      }
    }
  }

  async createProfileCard(
    input: CreateProfileCardInput,
    previewImageBuffer: Buffer,
    originalImageBuffer?: Buffer,
  ): Promise<ProfileCardRecord> {
    const parsed = createProfileCardSchema.parse(input);
    const storedPreview = await this.watermarkAndStorePreview(previewImageBuffer);
    const rawOriginal =
      originalImageBuffer && originalImageBuffer.byteLength > 0
        ? originalImageBuffer
        : previewImageBuffer;

    let storedOriginal: StoredObjectMeta;
    try {
      storedOriginal = await this.storePrivateOriginal(rawOriginal);
    } catch (error) {
      await this.storage
        .delete(storedPreview.key, { visibility: "public" })
        .catch(() => undefined);
      throw error;
    }

    try {
      const now = this.clock.now();
      const created = await this.prisma.$transaction(async (tx) => {
        const tagIds = await this.resolveTagIds(
          tx,
          parsed.tagIds,
          parsed.newTagNames,
          now,
        );
        const codeNumber = await this.allocateNextCardCodeNumber(tx);
        const title = formatProfileCardCode(codeNumber);
        const slug = formatProfileCardSlug(codeNumber);

        const card = await tx.profileCard.create({
          data: {
            codeNumber,
            slug,
            title,
            description: parsed.description,
            priceUsdCents: parsed.priceUsdCents,
            priceVnd: parsed.priceVnd,
            previewImageKey: storedPreview.key,
            previewImageUrl: storedPreview.publicUrl,
            originalImageKey: storedOriginal.key,
            createdAt: now,
            updatedAt: now,
            tags: {
              create: tagIds.map((tagId) => ({ tagId })),
            },
          },
          select: { id: true },
        });

        if (parsed.allocations && parsed.allocations.length > 0) {
          await this.syncCardAllocations(tx, card.id, parsed.allocations, now);
        }

        return tx.profileCard.findUniqueOrThrow({
          where: { id: card.id },
          include: buildSellerCardInclude(),
        });
      });

      return mapCard(created, { includeSellerInstances: true });
    } catch (error) {
      await this.storage
        .delete(storedPreview.key, { visibility: "public" })
        .catch(() => undefined);
      await this.storage
        .delete(storedOriginal.key, { visibility: "private" })
        .catch(() => undefined);
      throw error;
    }
  }

  async updateProfileCard(
    id: string,
    input: UpdateProfileCardInput,
    replacementImageBuffer?: Buffer,
    replacementOriginalImageBuffer?: Buffer,
  ): Promise<ProfileCardRecord> {
    const validId = entityIdSchema.parse(id);
    const parsed = updateProfileCardSchema.parse(input);
    const existing = await this.prisma.profileCard.findUnique({
      where: { id: validId },
    });
    if (!existing) {
      throw new CatalogError("CARD_NOT_FOUND", "Profile Card not found.");
    }

    let nextImageKey = existing.previewImageKey;
    let nextImageUrl = existing.previewImageUrl;
    let newlyStoredPreviewKey: string | null = null;

    let nextOriginalKey = existing.originalImageKey;
    let newlyStoredOriginalKey: string | null = null;

    if (replacementImageBuffer && replacementImageBuffer.byteLength > 0) {
      const stored = await this.watermarkAndStorePreview(
        replacementImageBuffer,
      );
      nextImageKey = stored.key;
      nextImageUrl = stored.publicUrl;
      newlyStoredPreviewKey = stored.key;
    }

    if (
      replacementOriginalImageBuffer &&
      replacementOriginalImageBuffer.byteLength > 0
    ) {
      try {
        const storedOriginal = await this.storePrivateOriginal(
          replacementOriginalImageBuffer,
        );
        nextOriginalKey = storedOriginal.key;
        newlyStoredOriginalKey = storedOriginal.key;
      } catch (error) {
        if (newlyStoredPreviewKey) {
          await this.storage
            .delete(newlyStoredPreviewKey, { visibility: "public" })
            .catch(() => undefined);
        }
        throw error;
      }
    }

    try {
      const now = this.clock.now();
      const updated = await this.prisma.$transaction(async (tx) => {
        const tagIds = await this.resolveTagIds(
          tx,
          parsed.tagIds,
          parsed.newTagNames,
          now,
        );

        await tx.profileCard.update({
          where: { id: validId },
          data: {
            description: parsed.description,
            priceUsdCents: parsed.priceUsdCents,
            priceVnd: parsed.priceVnd,
            previewImageKey: nextImageKey,
            previewImageUrl: nextImageUrl,
            originalImageKey: nextOriginalKey,
            updatedAt: now,
            tags: {
              deleteMany: {},
              create: tagIds.map((tagId) => ({ tagId })),
            },
          },
        });

        if (parsed.allocations !== undefined) {
          await this.syncCardAllocations(tx, validId, parsed.allocations, now);
        }

        return tx.profileCard.findUniqueOrThrow({
          where: { id: validId },
          include: buildSellerCardInclude(),
        });
      });

      if (
        newlyStoredPreviewKey &&
        existing.previewImageKey !== newlyStoredPreviewKey
      ) {
        await this.storage
          .delete(existing.previewImageKey, { visibility: "public" })
          .catch(() => undefined);
      }

      if (
        newlyStoredOriginalKey &&
        existing.originalImageKey &&
        existing.originalImageKey !== newlyStoredOriginalKey
      ) {
        await this.storage
          .delete(existing.originalImageKey, { visibility: "private" })
          .catch(() => undefined);
      }

      return mapCard(updated, { includeSellerInstances: true });
    } catch (error) {
      if (newlyStoredPreviewKey) {
        await this.storage
          .delete(newlyStoredPreviewKey, { visibility: "public" })
          .catch(() => undefined);
      }
      if (newlyStoredOriginalKey) {
        await this.storage
          .delete(newlyStoredOriginalKey, { visibility: "private" })
          .catch(() => undefined);
      }
      throw error;
    }
  }

  async getSellerCardOriginalImageAccess(
    id: string,
  ): Promise<
    | { mode: "presigned"; url: string; expiresAt: Date }
    | { mode: "direct"; body: Buffer; contentType: string }
    | null
  > {
    const validId = entityIdSchema.parse(id);
    const existing = await this.prisma.profileCard.findUnique({
      where: { id: validId },
      select: { originalImageKey: true },
    });
    if (!existing || !existing.originalImageKey) {
      return null;
    }

    const presigned = await this.storage.createPresignedDownloadUrl({
      key: existing.originalImageKey,
      visibility: "private",
      expiresInSeconds: 60,
    });
    if (presigned) {
      return {
        mode: "presigned",
        url: presigned.url,
        expiresAt: presigned.expiresAt,
      };
    }

    const stored = await this.storage.get(existing.originalImageKey, {
      visibility: "private",
    });
    if (!stored) {
      return null;
    }
    return {
      mode: "direct",
      body: stored.body,
      contentType: stored.contentType,
    };
  }

  async getSellerCardOriginalImage(
    id: string,
  ): Promise<{ body: Buffer; contentType: string } | null> {
    const validId = entityIdSchema.parse(id);
    const existing = await this.prisma.profileCard.findUnique({
      where: { id: validId },
      select: { originalImageKey: true },
    });
    if (!existing || !existing.originalImageKey) {
      return null;
    }
    const stored = await this.storage.get(existing.originalImageKey, {
      visibility: "private",
    });
    if (!stored) {
      return null;
    }
    return {
      body: stored.body,
      contentType: stored.contentType,
    };
  }

  async archiveProfileCard(id: string): Promise<ProfileCardRecord> {
    const validId = entityIdSchema.parse(id);
    const existing = await this.prisma.profileCard.findUnique({
      where: { id: validId },
    });
    if (!existing) {
      throw new CatalogError("CARD_NOT_FOUND", "Profile Card not found.");
    }

    const now = this.clock.now();
    const updated = await this.prisma.profileCard.update({
      where: { id: validId },
      data: {
        archivedAt: existing.archivedAt ?? now,
        updatedAt: now,
      },
      include: buildSellerCardInclude(),
    });

    return mapCard(updated, { includeSellerInstances: true });
  }

  async restoreProfileCard(id: string): Promise<ProfileCardRecord> {
    const validId = entityIdSchema.parse(id);
    const existing = await this.prisma.profileCard.findUnique({
      where: { id: validId },
    });
    if (!existing) {
      throw new CatalogError("CARD_NOT_FOUND", "Profile Card not found.");
    }

    const now = this.clock.now();
    const updated = await this.prisma.profileCard.update({
      where: { id: validId },
      data: {
        archivedAt: null,
        updatedAt: now,
      },
      include: buildSellerCardInclude(),
    });

    return mapCard(updated, { includeSellerInstances: true });
  }

  async deleteProfileCardPermanently(
    id: string,
  ): Promise<{ deletedId: string; removedHolderAccountIds: string[] }> {
    const validId = entityIdSchema.parse(id);
    const existing = await this.prisma.profileCard.findUnique({
      where: { id: validId },
      select: {
        id: true,
        previewImageKey: true,
        originalImageKey: true,
        cardInstances: {
          select: { holderAccountId: true },
        },
      },
    });
    if (!existing) {
      throw new CatalogError("CARD_NOT_FOUND", "Profile Card not found.");
    }

    const candidateHolderIds = [
      ...new Set(existing.cardInstances.map((ci) => ci.holderAccountId)),
    ];

    const removedHolderAccountIds = await this.prisma.$transaction(
      async (tx) => {
        await tx.profileCard.delete({ where: { id: validId } });

        const removed: string[] = [];
        for (const holderAccountId of candidateHolderIds) {
          const remainingCount = await tx.cardInstance.count({
            where: { holderAccountId },
          });
          if (remainingCount === 0) {
            await tx.holderAccount.delete({ where: { id: holderAccountId } });
            removed.push(holderAccountId);
          }
        }
        return removed;
      },
    );

    await this.storage
      .delete(existing.previewImageKey, { visibility: "public" })
      .catch(() => undefined);
    if (existing.originalImageKey) {
      await this.storage
        .delete(existing.originalImageKey, { visibility: "private" })
        .catch(() => undefined);
    }

    return { deletedId: validId, removedHolderAccountIds };
  }

  async listPublicProfileCardsPage(
    query: CatalogQueryInput = {},
  ): Promise<{
    cards: ProfileCardRecord[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
      hasMore: boolean;
    };
  }> {
    const parsed = catalogQuerySchema.parse(query);
    const matchedServersInQuery = parsed.q
      ? matchGameServersInQuery(parsed.q)
      : [];

    const prismaServer = parsed.server
      ? toPrismaGameServer(parsed.server)
      : undefined;

    const where: Prisma.ProfileCardWhereInput = {
      archivedAt: null,
      ...(parsed.stock === "in_stock"
        ? {
            cardInstances: {
              some: {
                ...(prismaServer ? { gameServer: prismaServer } : {}),
                remainingGifts: { gt: 0 },
                archivedAt: null,
                holderAccount: { archivedAt: null },
              },
            },
          }
        : parsed.stock === "out_of_stock"
          ? {
              NOT: {
                cardInstances: {
                  some: {
                    ...(prismaServer ? { gameServer: prismaServer } : {}),
                    remainingGifts: { gt: 0 },
                    archivedAt: null,
                    holderAccount: { archivedAt: null },
                  },
                },
              },
            }
          : prismaServer
            ? {
                cardInstances: {
                  some: {
                    gameServer: prismaServer,
                    archivedAt: null,
                    holderAccount: { archivedAt: null },
                  },
                },
              }
            : {}),
      ...(parsed.tagSlug
        ? {
            tags: {
              some: {
                tag: {
                  slug: parsed.tagSlug,
                },
              },
            },
          }
        : {}),
      ...(parsed.q
        ? {
            OR: [
              { title: { contains: parsed.q, mode: "insensitive" } },
              { description: { contains: parsed.q, mode: "insensitive" } },
              {
                tags: {
                  some: {
                    tag: {
                      name: { contains: parsed.q, mode: "insensitive" },
                    },
                  },
                },
              },
              ...(matchedServersInQuery.length > 0
                ? [
                    {
                      cardInstances: {
                        some: {
                          gameServer: {
                            in: matchedServersInQuery.map(toPrismaGameServer),
                          },
                          remainingGifts: { gt: 0 },
                          archivedAt: null,
                          holderAccount: { archivedAt: null },
                        },
                      },
                    },
                  ]
                : []),
            ],
          }
        : {}),
    };

    const orderBy: Prisma.ProfileCardOrderByWithRelationInput[] =
      parsed.sort === "oldest"
        ? [{ createdAt: "asc" }]
        : parsed.sort === "price_asc"
          ? [{ priceUsdCents: "asc" }, { createdAt: "desc" }]
          : parsed.sort === "price_desc"
            ? [{ priceUsdCents: "desc" }, { createdAt: "desc" }]
            : [{ createdAt: "desc" }];

    const skip = (parsed.page - 1) * parsed.limit;

    const [total, rows] = await Promise.all([
      this.prisma.profileCard.count({ where }),
      this.prisma.profileCard.findMany({
        where,
        include: buildPublicCardInclude(),
        orderBy,
        skip,
        take: parsed.limit,
      }),
    ]);

    const cards = rows.map((row) =>
      mapCard(row, { includeSellerInstances: false }),
    );
    const totalPages = Math.max(1, Math.ceil(total / parsed.limit));

    return {
      cards,
      pagination: {
        page: parsed.page,
        limit: parsed.limit,
        total,
        totalPages,
        hasMore: parsed.page < totalPages,
      },
    };
  }

  async listPublicProfileCards(
    query: CatalogQueryInput = {},
  ): Promise<ProfileCardRecord[]> {
    const result = await this.listPublicProfileCardsPage(query);
    return result.cards;
  }

  async getPublicProfileCardBySlug(
    slug: string,
  ): Promise<ProfileCardRecord | null> {
    const parsedSlug = cardSlugSchema.safeParse(slug);
    if (!parsedSlug.success) {
      return null;
    }

    const row = await this.prisma.profileCard.findFirst({
      where: {
        slug: parsedSlug.data,
        archivedAt: null,
      },
      include: buildPublicCardInclude(),
    });

    return row ? mapCard(row, { includeSellerInstances: false }) : null;
  }

  async listSellerProfileCards(options?: {
    includeArchived?: boolean;
  }): Promise<ProfileCardRecord[]> {
    const rows = await this.prisma.profileCard.findMany({
      where: options?.includeArchived ? {} : { archivedAt: null },
      include: buildSellerCardInclude(),
      orderBy: [{ archivedAt: "asc" }, { createdAt: "desc" }],
    });

    return rows.map((row) => mapCard(row, { includeSellerInstances: true }));
  }
}

export type { CardAllocationInput };
