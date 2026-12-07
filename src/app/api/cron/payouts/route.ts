import { NextResponse } from "next/server";
import { getActiveCaisseSession, isCronAuthorized } from "@/lib/auth";
import { processDuePayouts } from "@/lib/data";

async function handleCron(req: Request) {
  const cronOk = isCronAuthorized(req);
  const caisseSession = cronOk ? null : await getActiveCaisseSession();
  if (!cronOk && !caisseSession) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await processDuePayouts();
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("Cron payout error:", err);
    return NextResponse.json(
      { error: "Failed to process due payouts" },
      { status: 500 }
    );
  }
}

export async function GET(req: Request) {
  return handleCron(req);
}

export async function POST(req: Request) {
  return handleCron(req);
}
