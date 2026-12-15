import { NextRequest } from "next/server";
import { resetStaffPassword } from "@/backend/controllers/staffController";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: Context) {
  const { id } = await params;
  return resetStaffPassword(request, id);
}