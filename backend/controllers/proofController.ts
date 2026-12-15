import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCentreDb } from "@/backend/db";
import { requireRole } from "@/backend/utils/authGuard";
import { requireCustomer } from "@/backend/utils/customerSession";
import { getProofBucket } from "@/backend/utils/proofs";

const MAX_PHOTOS = 6;
const MAX_BYTES = 3_000_000;
const MAX_AGE_MS = 30 * 60 * 1000;

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

const metaSchema = z
  .array(
    z.object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      accuracy: z.number().min(0).max(200),
      takenAt: z.iso.datetime(),
    })
  )
  .min(1)
  .max(MAX_PHOTOS);

// File ka naam ya type bharose layak nahi, isliye pehle bytes dekhte hain.
function imageType(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

/* POST /api/centre/staff-orders/[id]/proofs  (multipart: kind, meta, photo[]) */
export async function saveProofs(request: NextRequest, orderId: string): Promise<NextResponse> {
  try {
    const guard = await requireRole(request, ["staff"]);
    if (!guard.ok) return guard.response;
    const { user } = guard;
    if (!user.tenantId) return json({ error: "Forbidden" }, 403);

    const form = await request.formData().catch(() => null);
    const kind = form?.get("kind");
    if (!form || (kind !== "pickup" && kind !== "delivery")) return json({ error: "Invalid request." }, 400);

    let rawMeta: unknown = null;
    try {
      rawMeta = JSON.parse(String(form.get("meta")));
    } catch {}
    const meta = metaSchema.safeParse(rawMeta);
    const files = form.getAll("photo").filter((f): f is File => typeof f !== "string");
    if (!meta.success || files.length !== meta.data.length) {
      return json({ error: `Add 1 to ${MAX_PHOTOS} photos with location.` }, 400);
    }
    if (meta.data.some((m) => Math.abs(Date.now() - Date.parse(m.takenAt)) > MAX_AGE_MS)) {
      return json({ error: "These photos are too old. Please take them again." }, 400);
    }

    const photos: { bytes: Uint8Array; type: string }[] = [];
    for (const file of files) {
      if (file.size > MAX_BYTES) return json({ error: "A photo is too large." }, 413);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const type = imageType(bytes);
      if (!type) return json({ error: "Only JPEG, PNG or WebP photos are allowed." }, 400);
      photos.push({ bytes, type });
    }

    const db = getCentreDb();
    const order = await db
      .prepare("SELECT status FROM orders WHERE id = ? AND tenant_id = ? AND assigned_staff_id = ?")
      .bind(orderId, user.tenantId, user.id)
      .first<{ status: string }>();
    if (!order) return json({ error: "Order not found." }, 404);
    if (order.status !== (kind === "pickup" ? "driver_assigned" : "ready_for_delivery")) {
      return json({ error: "Photos are not needed right now." }, 409);
    }

    const exists = await db
      .prepare("SELECT 1 AS found FROM order_proofs WHERE order_id = ? AND kind = ?")
      .bind(orderId, kind)
      .first();
    if (exists) return json({ error: "Photos are already saved." }, 409);

    const proofId = crypto.randomUUID();
    const now = new Date().toISOString();
    const bucket = getProofBucket();
    const stored = photos.map((p) => {
      const id = crypto.randomUUID();
      return { ...p, id, key: `${user.tenantId}/${orderId}/${id}` };
    });

    try {
      // Pehle files, phir database. Beech me fail ho to files hata dete hain.
      for (const p of stored) {
        await bucket.put(p.key, p.bytes, { httpMetadata: { contentType: p.type } });
      }
      await db.batch([
        db
          .prepare("INSERT INTO order_proofs (id, order_id, kind, by_user_id, by_name, saved_at) VALUES (?, ?, ?, ?, ?, ?)")
          .bind(proofId, orderId, kind, user.id, user.name, now),
        ...stored.map((p, i) =>
          db
            .prepare(
              "INSERT INTO proof_photos (id, proof_id, r2_key, lat, lng, accuracy, taken_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
            )
            .bind(p.id, proofId, p.key, meta.data[i].lat, meta.data[i].lng, meta.data[i].accuracy, meta.data[i].takenAt)
        ),
      ]);
    } catch (err) {
      await bucket.delete(stored.map((p) => p.key)).catch(() => {});
      throw err;
    }

    return json({ ok: true }, 201);
  } catch (err) {
    console.error("saveProofs failed", err);
    return json({ error: "Could not save the photos. Please try again." }, 500);
  }
}

/* GET /api/proofs/[id]  (sirf is order se jude log dekh sakte hain) */
export async function getProofPhoto(request: NextRequest, photoId: string): Promise<NextResponse> {
  try {
    const db = getCentreDb();
    const photo = await db
      .prepare(
        `SELECT f.r2_key, o.tenant_id, o.customer_id, o.assigned_staff_id
         FROM proof_photos f
         JOIN order_proofs p ON p.id = f.proof_id
         JOIN orders o ON o.id = p.order_id
         WHERE f.id = ?`
      )
      .bind(photoId)
      .first<{ r2_key: string; tenant_id: string; customer_id: string | null; assigned_staff_id: string | null }>();

    // Ek browser me dono login ho sakte hain, isliye centre aur customer dono check karte hain.
    let allowed = false;
    const centre = await requireRole(request, ["owner", "manager", "staff"]);
    if (centre.ok && photo && centre.user.tenantId === photo.tenant_id) {
      allowed = centre.user.role !== "staff" || centre.user.id === photo.assigned_staff_id;
    }
    if (!allowed) {
      const customer = await requireCustomer(request);
      if (customer.ok) allowed = !!photo && customer.customer.id === photo.customer_id;
      else if (!centre.ok) return customer.response;
    }
    if (!allowed || !photo) return json({ error: "Not found." }, 404);

    const object = await getProofBucket().get(photo.r2_key);
    if (!object) return json({ error: "Not found." }, 404);

    return new NextResponse(object.body as unknown as BodyInit, {
      headers: {
        "Content-Type": object.httpMetadata?.contentType ?? "image/jpeg",
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    console.error("getProofPhoto failed", err);
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
}
