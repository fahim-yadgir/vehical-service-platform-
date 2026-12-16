import { NextRequest } from "next/server";
import { listCentreReviews } from "@/backend/controllers/reviewController";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return listCentreReviews(request);
}
