import { NextRequest } from "next/server";
import { createVehicle, listVehicles } from "@/backend/controllers/customerDataController";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return listVehicles(request);
}

export async function POST(request: NextRequest) {
  return createVehicle(request);
}
