import type { OrderEventType, Prisma } from "@/generated/prisma/client";

export interface RecordOrderEventInput {
  orderId: string;
  orderItemId?: string | null;
  eventType: OrderEventType;
  message?: string;
  createdAt: Date;
}

export async function recordOrderEvent(
  tx: Prisma.TransactionClient,
  input: RecordOrderEventInput,
): Promise<void> {
  await tx.orderEvent.create({
    data: {
      orderId: input.orderId,
      orderItemId: input.orderItemId ?? null,
      eventType: input.eventType,
      message: input.message ?? "",
      createdAt: input.createdAt,
    },
  });
}

export async function recordOrderEventsMany(
  tx: Prisma.TransactionClient,
  inputs: RecordOrderEventInput[],
): Promise<void> {
  if (inputs.length === 0) {
    return;
  }
  await tx.orderEvent.createMany({
    data: inputs.map((input) => ({
      orderId: input.orderId,
      orderItemId: input.orderItemId ?? null,
      eventType: input.eventType,
      message: input.message ?? "",
      createdAt: input.createdAt,
    })),
  });
}
