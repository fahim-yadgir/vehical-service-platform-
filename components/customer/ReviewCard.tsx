"use client";

import { useState, type FormEvent } from "react";
import { Stars, StarInput } from "./StarRating";
import { canReview, MAX_COMMENT } from "../../lib/reviews";
import { useCustomerOrders, type CustomerBooking } from "../../lib/customerOrders";

/** Shown on a booking once the vehicle is delivered: the customer rates the service, once. */
export default function ReviewCard({ order }: { order: CustomerBooking }) {
  const { review } = useCustomerOrders();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const mine = order.review;
  if (mine) {
    return (
      <section className="card space-y-3 p-5">
        <h2 className="font-black text-slate-900">Your review</h2>
        <Stars value={mine.rating} size={22} />
        {mine.comment && <p className="whitespace-pre-line text-sm text-slate-700">{mine.comment}</p>}
        <p className="muted text-xs">Thank you for your feedback. It helps other customers choose a service centre.</p>
      </section>
    );
  }

  if (!canReview(order)) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await review(order.id, rating, comment.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your review.");
      setSaving(false);
    }
  };

  return (
    <section className="card space-y-4 border-amber-200 p-5">
      <div>
        <h2 className="font-black text-slate-900">How was your service?</h2>
        <p className="mt-1 text-sm text-slate-600">Your vehicle has been delivered. Rate your experience with this service centre.</p>
      </div>
      <form onSubmit={submit} className="space-y-4">
        <StarInput
          value={rating}
          onChange={(value) => {
            setRating(value);
            setError("");
          }}
        />
        <label className="block text-sm">
          <span className="mb-1 block font-semibold text-slate-700">Tell us more (optional)</span>
          <textarea
            value={comment}
            maxLength={MAX_COMMENT}
            onChange={(e) => setComment(e.target.value)}
            rows={3}
            className="input w-full text-base"
            placeholder="Was the vehicle returned on time? How was the work and the staff?"
          />
          <span className="muted mt-1 block text-right text-xs">
            {comment.length}/{MAX_COMMENT}
          </span>
        </label>
        {error && (
          <p role="alert" className="text-xs font-semibold text-rose-600">
            {error}
          </p>
        )}
        <button type="submit" disabled={rating === 0 || saving} className="btn btn-primary min-h-12 w-full">
          {saving ? "Saving…" : "Submit review"}
        </button>
      </form>
    </section>
  );
}