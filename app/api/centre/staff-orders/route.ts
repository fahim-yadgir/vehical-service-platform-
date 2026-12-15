import { NextRequest } from "next/server";
import { listStaffOrders } from "@/backend/controllers/staffOrderController";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return listStaffOrders(request);
}
