import { NextRequest } from "next/server";
import { deleteCustomer, getCustomerById, updateCustomer } from "@/backend/controllers/customerController";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  const { id } = await params;
  return getCustomerById(request, id);
}

export async function PATCH(request: NextRequest, { params }: Context) {
  const { id } = await params;
  return updateCustomer(request, id);
}

export async function DELETE(request: NextRequest, { params }: Context) {
  const { id } = await params;
  return deleteCustomer(request, id);
}