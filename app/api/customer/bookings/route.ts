import { NextRequest } from "next/server";
import { createBooking, listBookings } from "@/backend/controllers/customerBookingController";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return listBookings(request);
}

export async function POST(request: NextRequest) {
  return createBooking(request);
}