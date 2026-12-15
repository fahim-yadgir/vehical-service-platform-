import { listCentres } from "@/backend/controllers/publicCentreController";

export const dynamic = "force-dynamic";

export async function GET() {
  return listCentres();
}