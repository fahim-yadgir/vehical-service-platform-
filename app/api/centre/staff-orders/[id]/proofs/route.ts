import { NextRequest } from "next/server";
import { saveProofs } from "@/backend/controllers/proofController";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return saveProofs(request, (await params).id);
}
