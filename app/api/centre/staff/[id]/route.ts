import { NextRequest } from "next/server";
import { deleteStaff, updateStaff } from "@/backend/controllers/staffController";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, { params }: Context) {
  const { id } = await params;
  return updateStaff(request, id);
}

export async function DELETE(request: NextRequest, { params }: Context) {
  const { id } = await params;
  return deleteStaff(request, id);
}