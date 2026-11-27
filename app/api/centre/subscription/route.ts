import { NextRequest } from "next/server";
import { getSubscription } from "@/backend/controllers/centreSubscriptionController";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return getSubscription(request);
}