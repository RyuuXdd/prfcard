import { NextResponse } from "next/server";
import { createAuditLogService } from "@/modules/audit/audit-log.factory";
import { extractRequestClientInfo } from "@/modules/audit/audit-log.service";
import { createCatalogService } from "@/modules/catalog/catalog.factory";
import {
  assertOwnedStagingKey,
  assertRequestBodySize,
  parseProfileCardFormData,
  toHttpErrorResponse,
} from "@/infrastructure/http/catalog-http";
import { requireSameOrigin } from "@/infrastructure/http/csrf";
import { getObjectStorage } from "@/infrastructure/storage/storage.factory";
import { WatermarkError } from "@/modules/catalog/watermark.service";
import { createSellerAuthService } from "@/modules/identity/auth";
import { parseServerEnv } from "@/shared/env/env";

export async function GET(request: Request) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const cards = await createCatalogService().listSellerProfileCards({
      includeArchived: true,
    });
    return NextResponse.json({ cards });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}

export async function POST(request: Request) {
  const stagedKeysToCleanup: string[] = [];
  try {
    requireSameOrigin(request);
    const verified = await createSellerAuthService().requireSeller(
      request.headers,
    );
    assertRequestBodySize(request);
    const formData = await request.formData();
    const {
      input,
      imageBuffer: directImageBuffer,
      originalImageBuffer: directOriginalBuffer,
      stagedPreviewKey,
      stagedOriginalKey,
    } = await parseProfileCardFormData(formData);

    const storage = getObjectStorage();
    let imageBuffer = directImageBuffer;
    let originalImageBuffer = directOriginalBuffer;

    if (stagedPreviewKey) {
      const ownedKey = assertOwnedStagingKey(
        stagedPreviewKey,
        verified.seller.id,
      );
      stagedKeysToCleanup.push(ownedKey);
      const stored = await storage.get(ownedKey, { visibility: "private" });
      if (!stored) {
        throw new WatermarkError(
          "IMAGE_EMPTY",
          "Staged preview image was not found or has expired.",
        );
      }
      imageBuffer = stored.body;
    }

    if (stagedOriginalKey) {
      const ownedKey = assertOwnedStagingKey(
        stagedOriginalKey,
        verified.seller.id,
      );
      stagedKeysToCleanup.push(ownedKey);
      const stored = await storage.get(ownedKey, { visibility: "private" });
      if (!stored) {
        throw new WatermarkError(
          "IMAGE_EMPTY",
          "Staged original image was not found or has expired.",
        );
      }
      originalImageBuffer = stored.body;
    }

    if (!imageBuffer) {
      throw new WatermarkError(
        "IMAGE_EMPTY",
        "Preview image file is required.",
      );
    }

    const card = await createCatalogService().createProfileCard(
      input,
      imageBuffer,
      originalImageBuffer ?? undefined,
    );

    const client = extractRequestClientInfo(
      request.headers,
      parseServerEnv(process.env).TRUSTED_IP_HEADER,
    );
    await createAuditLogService().recordSafely({
      actorId: verified.seller.id,
      actorEmail: verified.seller.email,
      action: "CARD_CREATE",
      targetType: "profile_card",
      targetId: card.id,
      metadata: {
        slug: card.slug,
        hasOriginalImage: Boolean(originalImageBuffer),
        usedPresignedUpload: stagedKeysToCleanup.length > 0,
      },
      ipAddress: client.ipAddress,
      userAgent: client.userAgent,
    });

    return NextResponse.json({ card }, { status: 201 });
  } catch (error) {
    return toHttpErrorResponse(error);
  } finally {
    if (stagedKeysToCleanup.length > 0) {
      const storage = getObjectStorage();
      await Promise.all(
        stagedKeysToCleanup.map((key) =>
          storage.delete(key, { visibility: "private" }).catch(() => undefined),
        ),
      );
    }
  }
}
