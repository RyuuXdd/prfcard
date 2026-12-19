import { randomUUID } from "node:crypto";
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
  createEmptyServerStockMap,
  matchGameServersInQuery,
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
  slugify,
  updateProfileCardSchema,
  updateTagSchema,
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
  | "CARD_NOT_FOUND";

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

export interface ProfileCardRecord {
  id: string;
  slug: string;
  title: string;
  description: string;
  priceUsdCents: number;
  priceVnd: number;
  previewImageKey: string;
  previewImageUrl: string;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  tags: TagRecord[];
  serverStock: ServerStockMap;
}

interface PrismaCardWithTagsAndStock {
  id: string;
  slug: string;
  title: string;
  description: string;
  priceUsdCents: number;
  priceVnd: number;
  previewImageKey: string;
  previewImageUrl: string;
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
    gameServer: PrismaGameServer;
    remainingGifts: number;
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

function mapCard(row: PrismaCardWithTagsAndStock): ProfileCardRecord {
  return {
    id: row.id,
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
}

function buildCardInclude() {
  return {
    tags: { include: { tag: true } },
    cardInstances: {
      where: {
        archivedAt: null,
        holderAccount: { archivedAt: null },
      },
      select: {
        gameServer: true,
        remainingGifts: true,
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
    });
  }

  private async resolveTagIds(
    existingTagIds: string[],
    newTagNames: string[],
  ): Promise<string[]> {
    const resolved = new Set<string>();

    if (existingTagIds.length > 0) {
      const found = await this.prisma.tag.findMany({
        where: { id: { in: existingTagIds } },
        select: { id: true },
      });
      for (const row of found) {
        resolved.add(row.id);
      }
    }

    const now = this.clock.now();
    for (const rawName of newTagNames) {
      const slug = slugify(rawName);
      if (!slug) {
        continue;
      }
      const tag = await this.prisma.tag.upsert({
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

  private async generateUniqueCardSlug(
    title: string,
    excludeId?: string,
  ): Promise<string> {
    const base = slugify(title) || "profile-card";
    let candidate = base;
    let suffix = 2;

    while (true) {
      const existing = await this.prisma.profileCard.findUnique({
        where: { slug: candidate },
        select: { id: true },
      });
      if (!existing || existing.id === excludeId) {
        return candidate;
      }
      candidate = `${base}-${suffix}`;
      suffix += 1;
    }
  }

  async createProfileCard(
    input: CreateProfileCardInput,
    previewImageBuffer: Buffer,
  ): Promise<ProfileCardRecord> {
    const parsed = createProfileCardSchema.parse(input);
    const stored = await this.watermarkAndStorePreview(previewImageBuffer);

    try {
      const tagIds = await this.resolveTagIds(parsed.tagIds, parsed.newTagNames);
      const slug = await this.generateUniqueCardSlug(parsed.title);
      const now = this.clock.now();

      const created = await this.prisma.profileCard.create({
        data: {
          slug,
          title: parsed.title,
          description: parsed.description,
          priceUsdCents: parsed.priceUsdCents,
          priceVnd: parsed.priceVnd,
          previewImageKey: stored.key,
          previewImageUrl: stored.publicUrl,
          createdAt: now,
          updatedAt: now,
          tags: {
            create: tagIds.map((tagId) => ({ tagId })),
          },
        },
        include: buildCardInclude(),
      });

      return mapCard(created);
    } catch (error) {
      await this.storage.delete(stored.key).catch(() => undefined);
      throw error;
    }
  }

  async updateProfileCard(
    id: string,
    input: UpdateProfileCardInput,
    replacementImageBuffer?: Buffer,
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
    let newlyStoredKey: string | null = null;

    if (replacementImageBuffer && replacementImageBuffer.byteLength > 0) {
      const stored = await this.watermarkAndStorePreview(
        replacementImageBuffer,
      );
      nextImageKey = stored.key;
      nextImageUrl = stored.publicUrl;
      newlyStoredKey = stored.key;
    }

    try {
      const tagIds = await this.resolveTagIds(parsed.tagIds, parsed.newTagNames);
      const nextSlug =
        existing.title === parsed.title
          ? existing.slug
          : await this.generateUniqueCardSlug(parsed.title, validId);

      const updated = await this.prisma.profileCard.update({
        where: { id: validId },
        data: {
          slug: nextSlug,
          title: parsed.title,
          description: parsed.description,
          priceUsdCents: parsed.priceUsdCents,
          priceVnd: parsed.priceVnd,
          previewImageKey: nextImageKey,
          previewImageUrl: nextImageUrl,
          updatedAt: this.clock.now(),
          tags: {
            deleteMany: {},
            create: tagIds.map((tagId) => ({ tagId })),
          },
        },
        include: buildCardInclude(),
      });

      if (newlyStoredKey && existing.previewImageKey !== newlyStoredKey) {
        await this.storage
          .delete(existing.previewImageKey)
          .catch(() => undefined);
      }

      return mapCard(updated);
    } catch (error) {
      if (newlyStoredKey) {
        await this.storage.delete(newlyStoredKey).catch(() => undefined);
      }
      throw error;
    }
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
      include: buildCardInclude(),
    });

    return mapCard(updated);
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
      include: buildCardInclude(),
    });

    return mapCard(updated);
  }

  async listPublicProfileCards(
    query: CatalogQueryInput = {},
  ): Promise<ProfileCardRecord[]> {
    const parsed = catalogQuerySchema.parse(query);
    const matchedServersInQuery = parsed.q
      ? matchGameServersInQuery(parsed.q)
      : [];

    const rows = await this.prisma.profileCard.findMany({
      where: {
        archivedAt: null,
        ...(parsed.server
          ? {
              cardInstances: {
                some: {
                  gameServer: toPrismaGameServer(parsed.server),
                  remainingGifts: { gt: 0 },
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
      },
      include: buildCardInclude(),
      orderBy:
        parsed.sort === "oldest"
          ? { createdAt: "asc" }
          : parsed.sort === "price_asc"
            ? [{ priceUsdCents: "asc" }, { createdAt: "desc" }]
            : parsed.sort === "price_desc"
              ? [{ priceUsdCents: "desc" }, { createdAt: "desc" }]
              : { createdAt: "desc" },
    });

    const mapped = rows.map(mapCard);
    if (parsed.server) {
      const targetServer = parsed.server;
      return mapped.filter((card) => card.serverStock[targetServer] > 0);
    }
    return mapped;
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
      include: buildCardInclude(),
    });

    return row ? mapCard(row) : null;
  }

  async listSellerProfileCards(options?: {
    includeArchived?: boolean;
  }): Promise<ProfileCardRecord[]> {
    const rows = await this.prisma.profileCard.findMany({
      where: options?.includeArchived ? {} : { archivedAt: null },
      include: buildCardInclude(),
      orderBy: [{ archivedAt: "asc" }, { createdAt: "desc" }],
    });

    return rows.map(mapCard);
  }
}
