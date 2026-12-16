"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import Topbar from "../../../../components/navbar/Topbar";
import OrderDetails from "../../../../components/orders/OrderDetails";
import AssignStaffSelect from "../../../../components/manager/AssignStaffSelect";
import OrderStatusSelect from "../../../../components/manager/OrderStatusSelect";
import { useOwnerSubscription } from "../../../../lib/ownerTenant";
import {
  isClosed,
  vehicleName,
} from "../../../../lib/orders";
import { useCentreOrders } from "../../../../lib/centreOrders";
import { useStaff } from "../../../../lib/staff";

export default function ManagerOrderDetails() {
  const { id } = useParams<{ id: string }>();
  const sub = useOwnerSubscription();
  const { orders, ready, assignOrder, changeOrderStatus } = useCentreOrders();
  const allStaff = useStaff().staff ?? [];

  const order = orders.find((o) => o.id === id);

  if (!order) {
    return (
      <>
        <Topbar title={ready ? "Order not found" : "Loading…"} subtitle={ready ? "This order doesn't exist." : ""} />
        <div className="container">
          <Link href="/manager/bookings" className="btn btn-secondary">
            Back to orders
          </Link>
        </div>
      </>
    );
  }

  const team = allStaff.filter((m) => m.tenantId === sub?.tenant.id);
  const staff = team.filter((m) => m.role === "staff" && m.status === "Active");
  const assignedName = order.assignedStaffId
    ? (team.find((m) => m.id === order.assignedStaffId)?.name ?? "Unavailable")
    : undefined;

  const assign = (staffId: string) => {
    const member = staff.find((m) => m.id === staffId);
    if (member) assignOrder(order.id, staffId);
  };

  const changeStatus = (next: string) => {
    if (next === "cancelled" && !window.confirm("Cancel this booking?")) return;
    changeOrderStatus(order.id, next);
  };

  return (
    <>
      <Topbar title={`Order ${order.id}`} subtitle={`${vehicleName(order)} · ${order.service}`} />
      <div className="container space-y-5">
        <div className="flex flex-wrap gap-2">
          <Link href="/manager/bookings" className="btn btn-secondary">
          ← Back to orders
        </Link>
          {["ready_for_delivery", "delivery_otp_verified", "completed"].includes(order.status) && (
            <Link href={`/manager/bookings/${order.id}/bill`} className="btn btn-primary">
              Bill
            </Link>
          )}
        </div>

        <OrderDetails
          order={order}
          assignedName={assignedName}
          actions={
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm">
                <span className="muted mb-1 block text-xs">Assigned to</span>
                <AssignStaffSelect
                  staff={staff}
                  value={order.assignedStaffId}
                  disabled={isClosed(order.status)}
                  onChange={assign}
                />
              </label>
              <label className="text-sm">
                <span className="muted mb-1 block text-xs">Move order</span>
                <OrderStatusSelect status={order.status} onChange={changeStatus} />
              </label>
            </div>
          }
        />
      </div>
    </>
  );
}