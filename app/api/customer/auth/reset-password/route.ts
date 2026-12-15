import { NextRequest } from "next/server";
import { confirmPasswordReset } from "@/backend/controllers/customerPasswordResetController";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return confirmPasswordReset(request);
}
