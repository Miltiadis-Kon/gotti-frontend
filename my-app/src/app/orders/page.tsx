"use client";

import { OrdersContent } from "@/components/pages/orders";
import { useRequireAuth } from "@/components/providers/gotti-data-provider";

export default function OrdersPage() {
  const canRender = useRequireAuth();
  if (!canRender) return null;
  return (
    <main className="p-4 lg:p-6">
      <OrdersContent />
    </main>
  );
}
