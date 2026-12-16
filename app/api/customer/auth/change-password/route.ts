import { NextRequest } from "next/server";
import { changeCustomerPassword } from "@/backend/controllers/customerDataController";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return changeCustomerPassword(request);
}
