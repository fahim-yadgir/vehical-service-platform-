import { NextRequest } from "next/server";
import { createBill, getBill } from "@/backend/controllers/billController";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  return getBill(request, (await params).id);
}

export async function POST(request: NextRequest, { params }: Context) {
  return createBill(request, (await params).id);
}