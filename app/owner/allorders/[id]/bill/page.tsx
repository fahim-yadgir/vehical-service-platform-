"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import Topbar from "../../../../../components/navbar/Topbar";
import BillView from "../../../../../components/billing/BillView";

export default function OwnerBillPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <>
      <Topbar title="Bill" subtitle={`Order ${id}`} />
      <div className="container max-w-3xl space-y-4">
        <Link href={`/owner/allorders/${id}`} className="btn btn-secondary min-h-11">
          ← Back to order
        </Link>
        <BillView orderId={id} />
      </div>
    </>
  );
}