import { NextRequest } from "next/server";
import { getProofPhoto } from "@/backend/controllers/proofController";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return getProofPhoto(request, (await params).id);
}
