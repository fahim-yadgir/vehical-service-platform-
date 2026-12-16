import { NextRequest } from "next/server";
import { createStaff, listStaff } from "@/backend/controllers/staffController";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return listStaff(request);
}

export async function POST(request: NextRequest) {
  return createStaff(request);
}