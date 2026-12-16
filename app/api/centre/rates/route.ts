import { NextRequest } from "next/server";
import { createRate, listRates } from "@/backend/controllers/rateController";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return listRates(request);
}

export async function POST(request: NextRequest) {
  return createRate(request);
}