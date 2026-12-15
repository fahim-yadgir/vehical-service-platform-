import { NextRequest } from "next/server";
import { updateProfileController } from "@/backend/controllers/authController";

export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest) {
  return updateProfileController(request);
}
