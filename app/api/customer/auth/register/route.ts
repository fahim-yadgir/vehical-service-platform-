import { NextRequest } from "next/server";
import { customerRegisterController } from "@/backend/controllers/customerAuthController";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return customerRegisterController(request);
}