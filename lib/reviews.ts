"use client";

import useSWR from "swr";
import type { Order } from "./orders";

/** A customer's review of one finished booking (server `reviews` table). `customerName` is already shortened, e.g. "Rahul S.". */
export type Review = {
  id: string;
  orderId?: string; // sirf owner/manager ko milta hai
  customerName: string;
  rating: number; // 1 to 5
  comment: string;
  createdAt: string;
};

export const MAX_COMMENT = 500;

/** A customer can review once the vehicle has been handed back (delivery OTP accepted) or the order is completed. */
const REVIEWABLE = ["delivery_otp_verified", "completed"];

export const canReview = (order: Pick<Order, "status">) => REVIEWABLE.includes(order.status);

export function ratingStats(reviews: Pick<Review, "rating">[]) {
  const count = reviews.length;
  const average = count ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / count) * 10) / 10 : 0;
  return { count, average };
}

/** "Rahul Sharma" -> "Rahul S." Reviews are public, so the full name and the mobile number stay private. */
export function publicName(fullName: string) {
  const [first, ...rest] = fullName.trim().split(/\s+/).filter(Boolean);
  if (!first) return "Customer";
  const last = rest[rest.length - 1];
  return last ? `${first} ${last[0].toUpperCase()}.` : first;
}

async function get<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error("Could not load reviews.");
  return (await res.json()) as T;
}

/** Reviews of one service centre, for anyone (customer's centre page). */
export function usePublicReviews(centreId?: string) {
  const { data } = useSWR(centreId ? `/api/centre/${encodeURIComponent(centreId)}/reviews` : null, (url: string) =>
    get<{ reviews: Review[] }>(url),
  );
  return data?.reviews ?? [];
}

/** Owner/manager: this centre's reviews with the real total and average (list itself shows the latest 100). */
export function useCentreReviews() {
  const { data } = useSWR("/api/centre/reviews", (url: string) =>
    get<{ reviews: Review[]; stats: { count: number; average: number } }>(url),
  );
  return { reviews: data?.reviews ?? [], stats: data?.stats ?? { count: 0, average: 0 } };
}
