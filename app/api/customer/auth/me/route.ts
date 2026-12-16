import { NextRequest } from "next/server";
import { customerMeController } from "@/backend/controllers/customerAuthController";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return customerMeController(request);
}