import { NextRequest } from "next/server";
import { customerLoginController } from "@/backend/controllers/customerAuthController";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return customerLoginController(request);
}