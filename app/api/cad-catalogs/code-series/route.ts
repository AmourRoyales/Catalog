import { NextResponse } from "next/server";
import { getCurrentUser, unauthorized } from "@/lib/auth";
import { getCadCodeSeries } from "@/lib/cad-designs";

// Design code series (LRS, MR, ...) the catalog builder can build from.
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  return NextResponse.json({ series: getCadCodeSeries() });
}
