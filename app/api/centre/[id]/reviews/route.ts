import { listPublicReviews } from "@/backend/controllers/reviewController";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return listPublicReviews((await params).id);
}
