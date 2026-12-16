import { NextRequest } from "next/server";
import { updateBooking } from "@/backend/controllers/customerBookingController";

export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return updateBooking(request, (await params).id);
}