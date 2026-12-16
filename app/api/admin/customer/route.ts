import { NextRequest } from "next/server";
import { listCustomers } from "@/backend/controllers/customerController";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return listCustomers(request);
}