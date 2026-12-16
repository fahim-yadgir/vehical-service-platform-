// Proof photos: details D1 (order_proofs, proof_photos) me, photo file R2 me.
import { getCloudflareContext } from "@opennextjs/cloudflare";

export type ProofKind = "pickup" | "delivery";

export function getProofBucket(): R2Bucket {
  return (getCloudflareContext().env as unknown as { PROOFS: R2Bucket }).PROOFS;
}

export async function hasProof(db: D1Database, orderId: string, kind: ProofKind) {
  const row = await db
    .prepare(
      `SELECT 1 AS found FROM order_proofs p JOIN proof_photos f ON f.proof_id = p.id
       WHERE p.order_id = ? AND p.kind = ? LIMIT 1`
    )
    .bind(orderId, kind)
    .first();
  return !!row;
}

type Row = {
  order_id: string;
  kind: ProofKind;
  by_name: string;
  role: string | null;
  saved_at: string;
  photo_id: string;
  lat: number;
  lng: number;
  accuracy: number;
  taken_at: string;
};

/**
 * `where` sirf code se aata hai (user input nahi), jaise "o.tenant_id = ?".
 * Wapas: orderId -> frontend ka `Order.proofs`.
 */
export async function loadProofs(db: D1Database, where: string, ...values: string[]) {
  const { results } = await db
    .prepare(
      `SELECT p.order_id, p.kind, p.by_name, u.role, p.saved_at,
              f.id AS photo_id, f.lat, f.lng, f.accuracy, f.taken_at
       FROM order_proofs p
       JOIN orders o ON o.id = p.order_id
       JOIN proof_photos f ON f.proof_id = p.id
       LEFT JOIN users u ON u.id = p.by_user_id
       WHERE ${where} ORDER BY f.taken_at`
    )
    .bind(...values)
    .all<Row>();

  type Proof = {
    by: { name: string; role: string };
    savedAt: string;
    photos: { photoId: string; lat: number; lng: number; accuracy: number; takenAt: string }[];
  };
  const byOrder = new Map<string, Partial<Record<ProofKind, Proof>>>();

  for (const r of results ?? []) {
    const proofs = byOrder.get(r.order_id) ?? {};
    const proof = (proofs[r.kind] ??= { by: { name: r.by_name, role: r.role ?? "staff" }, savedAt: r.saved_at, photos: [] });
    proof.photos.push({ photoId: r.photo_id, lat: r.lat, lng: r.lng, accuracy: r.accuracy, takenAt: r.taken_at });
    byOrder.set(r.order_id, proofs);
  }
  return byOrder;
}
