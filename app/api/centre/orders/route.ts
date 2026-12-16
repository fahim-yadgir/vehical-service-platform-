import { NextRequest } from "next/server";
import { createCentreOrder, listOrders } from "@/backend/controllers/centreOrderController";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return listOrders(request);
}

export async function POST(request: NextRequest) {
  return createCentreOrder(request);
}
