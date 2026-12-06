import { NextResponse } from "next/server";
import { systemClock } from "@/shared/clock/clock";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "prfcard",
    timestamp: systemClock.now().toISOString(),
  });
}
