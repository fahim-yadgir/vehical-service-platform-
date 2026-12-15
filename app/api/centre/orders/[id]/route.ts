import { NextRequest } from "next/server";
import { updateOrder } from "@/backend/controllers/centreOrderController";

export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return updateOrder(request, (await params).id);
}
