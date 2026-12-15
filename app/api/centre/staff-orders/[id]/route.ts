import { NextRequest } from "next/server";
import { updateStaffOrder } from "@/backend/controllers/staffOrderController";

export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return updateStaffOrder(request, (await params).id);
}
