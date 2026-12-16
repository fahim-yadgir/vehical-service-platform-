import {NextRequest} from "next/server";
export const dynamic = "force-dynamic";
import {getProfile, updateProfile} from "@/backend/controllers/centreProfileController";
export async function GET(request: NextRequest) {
    return getProfile(request);
}
export async function PATCH(request: NextRequest) {
    return updateProfile(request);
}