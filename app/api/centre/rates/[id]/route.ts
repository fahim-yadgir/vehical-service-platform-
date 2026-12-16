import { NextRequest } from "next/server";
import { deleteRate, updateRate } from "@/backend/controllers/rateController";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, { params }: Context) {
  const { id } = await params;
  return updateRate(request, id);
}

export async function DELETE(request: NextRequest, { params }: Context) {
  const { id } = await params;
  return deleteRate(request, id);
}