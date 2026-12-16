import { NextRequest } from "next/server";
import { resetCustomerPassword } from "@/backend/controllers/customerController";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return resetCustomerPassword(request, (await params).id);
}