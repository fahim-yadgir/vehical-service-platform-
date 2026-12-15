import { NextRequest } from "next/server";
import { requestPasswordReset } from "@/backend/controllers/customerPasswordResetController";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return requestPasswordReset(request);
}
