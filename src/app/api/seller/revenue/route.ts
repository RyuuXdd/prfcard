import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/http-error";
import { createSellerAuthService } from "@/modules/identity/auth";
import { createRevenueReportingService } from "@/modules/reporting/revenue.factory";
import { serializeRevenueReport } from "@/modules/reporting/revenue.serializer";

export async function GET(request: Request) {
  try {
    await createSellerAuthService().requireSeller(request.headers);

    const { searchParams } = new URL(request.url);
    const from = searchParams.get("from") ?? undefined;
    const to = searchParams.get("to") ?? undefined;
    const salesChannel = searchParams.get("salesChannel") ?? undefined;

    const report = await createRevenueReportingService().getRevenueReport({
      from,
      to,
      salesChannel: salesChannel as
        | "ALL"
        | "WEBSITE"
        | "DISCORD"
        | "OTHER"
        | undefined,
    });

    return NextResponse.json({ report: serializeRevenueReport(report) });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
