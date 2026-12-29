import { useProductTour } from "@/components/tour/useProductTour";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Breadcrumb, LoadingSkeleton, PageHeader } from "@/components/layout/page-header";
import { ProjectProvider, usePermission, useProject } from "~/contexts/project-context";
import {
  createCommitmentFromPO,
  fetchPurchaseOrders,
  recordPODelivery,
  type ProcurementPO,
} from "~/lib/api/procurement";
import { PATHS } from "~/routeVars";
import { formatDisplayDate } from "@/app/lib/jalali-utils";

function OrdersContent() {
  const { t } = useTranslation();
  const { startTour } = useProductTour({
    tourId: "procurement-orders",
    steps: [
      {
        element: "[data-tour='orders-filter']",
        popover: {
          title: t("tour.procurementOrders.step1Title"),
          description: t("tour.procurementOrders.step1Desc"),
        },
      },
      {
        element: "[data-tour='orders-list']",
        popover: {
          title: t("tour.procurementOrders.step2Title"),
          description: t("tour.procurementOrders.step2Desc"),
        },
      },
      {
        element: "[data-tour='orders-delivery-panel']",
        popover: {
          title: t("tour.procurementOrders.step3Title"),
          description: t("tour.procurementOrders.step3Desc"),
        },
      },
    ],
  });
  const { projectId, project, isLoading } = useProject();
  const { has } = usePermission(projectId);
  const canView = has("view_procurement");
  const canEdit = has("edit_procurement");
  const canEditCosts = has("edit_costs");
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState("");
  const [activePO, setActivePO] = useState<ProcurementPO | null>(null);
  const [deliveryQtys, setDeliveryQtys] = useState<Record<string, string>>({});
  const [delayReason, setDelayReason] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data: orders = [], isLoading: loadingOrders } = useQuery({
    queryKey: ["procurement-pos", projectId, statusFilter],
    queryFn: () =>
      fetchPurchaseOrders(projectId, {
        ...(statusFilter ? { delivery_status: statusFilter } : {}),
      }),
    enabled: canView,
  });

  const deliveryMutation = useMutation({
    mutationFn: (po: ProcurementPO) => {
      const deliveries = po.items
        .map((it) => {
          const qty = deliveryQtys[it.id];
          if (!qty || Number(qty) <= 0) return null;
          return { po_item_id: it.id, delivered_qty: qty };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      return recordPODelivery(projectId, po.id, {
        actual_delivery_date: new Date().toISOString().slice(0, 10),
        delay_reason: delayReason,
        post_grn: true,
        deliveries,
      });
    },
    onSuccess: () => {
      setFeedback("تحویل کالا ثبت و رسید انبار بلوکی (GRN) صادر شد.");
      setActivePO(null);
      setDeliveryQtys({});
      setDelayReason("");
      void queryClient.invalidateQueries({ queryKey: ["procurement-pos", projectId] });
    },
    onError: (err: any) => setFeedback(err?.response?.data?.detail || "خطا در ثبت تحویل."),
  });

  const commitmentMutation = useMutation({
    mutationFn: (po: ProcurementPO) =>
      createCommitmentFromPO(projectId, po.id, {
        commitment_number: `CM-${po.po_number}`,
        commitment_date: new Date().toISOString().slice(0, 10),
      }),
    onSuccess: () => {
      setFeedback("تعهد هزینه (Commitment) از این سفارش خرید ایجاد شد.");
      void queryClient.invalidateQueries({ queryKey: ["procurement-pos", projectId] });
    },
    onError: (err: any) => setFeedback(err?.response?.data?.detail || "خطا در ایجاد تعهد هزینه."),
  });

  if (isLoading) return <LoadingSkeleton rows={6} />;
  if (!project) return <p>پروژه پیدا نشد.</p>;
  if (!canView) return <p className="p-8 text-center">دسترسی مجاز نیست.</p>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageHeader
          title="سفارش‌های خرید چندآیتمی (PO)"
          subtitle="پیگیری تحویل برنامه‌ای و واقعی، تأخیر تأمین، تعهد هزینه و مانده پرداخت"
        />
        <div className="flex flex-wrap items-center gap-2">
          <ProductTourButton onClick={startTour} />
          <Link to={`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_PROCUREMENT_QUOTES}`}>
            <Button variant="outline">استعلام قیمت و مقایسه (RFQ)</Button>
          </Link>
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-border bg-muted/40 px-4 py-2 text-sm">{feedback}</div>
      )}

      <div className="flex flex-wrap items-center gap-3" data-tour="orders-filter">
        <select
          className="rounded-md border px-3 py-2 text-sm"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">همه وضعیت‌های تحویل</option>
          <option value="ordered">سفارش‌داده‌شده</option>
          <option value="partially_delivered">تحویل جزئی</option>
          <option value="delivered">تحویل کامل</option>
        </select>
      </div>

      <div data-tour="orders-list">
        {loadingOrders ? (
          <LoadingSkeleton rows={6} />
        ) : orders.length === 0 ? (
          <p className="rounded-lg border border-border p-8 text-center text-sm text-muted-foreground">
            سفارش خریدی ثبت نشده است. از بخش استعلام قیمت (RFQ) می‌توانید سفارش خرید صادر کنید.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm text-start">
            <thead className="bg-muted/50">
              <tr>
                <th className="px-3 py-2 text-start">شماره PO</th>
                <th className="px-3 py-2 text-start">تأمین‌کننده</th>
                <th className="px-3 py-2 text-start">مبلغ کل</th>
                <th className="px-3 py-2 text-start">پرداخت‌شده / مانده</th>
                <th className="px-3 py-2 text-start">تحویل برنامه‌ای</th>
                <th className="px-3 py-2 text-start">وضعیت / تأخیر</th>
                <th className="px-3 py-2 text-start">اقدامات</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((po) => (
                <tr key={po.id} className="border-t border-border">
                  <td className="px-3 py-2 font-medium">{po.po_number}</td>
                  <td className="px-3 py-2">{po.supplier_name}</td>
                  <td className="px-3 py-2">
                    {Number(po.total_amount).toLocaleString()} {po.currency}
                  </td>
                  <td className="px-3 py-2">
                    <div>{po.financials.paid_amount.toLocaleString()} پرداخت‌شده</div>
                    <div className="text-xs text-muted-foreground">
                      مانده: {po.financials.remaining_balance.toLocaleString()}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    {po.expected_delivery_date ? formatDisplayDate(po.expected_delivery_date) : "—"}
                  </td>
                  <td className="px-3 py-2">
                    <div>{po.delivery_status_display}</div>
                    {po.delay_days > 0 && (
                      <div className="text-xs font-semibold text-danger-600 dark:text-danger-400">
                        {po.delay_days} روز تأخیر
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1.5">
                      {canEdit && po.delivery_status !== "delivered" && (
                        <Button size="sm" variant="outline" onClick={() => setActivePO(po)}>
                          ثبت تحویل
                        </Button>
                      )}
                      {canEditCosts && !po.commitment && (
                        <Button
                          size="sm"
                          disabled={commitmentMutation.isPending}
                          onClick={() => commitmentMutation.mutate(po)}
                        >
                          ثبت تعهد هزینه
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        )}
      </div>

      {activePO && (
        <div className="space-y-4 rounded-lg border-2 border-primary/30 bg-card p-5" data-tour="orders-delivery-panel">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold">ثبت تحویل برای {activePO.po_number}</h3>
            <Button variant="ghost" size="sm" onClick={() => setActivePO(null)}>
              بستن
            </Button>
          </div>
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full text-sm text-start">
              <thead className="bg-muted/50">
                <tr>
                  <th className="px-3 py-2 text-start">کالا</th>
                  <th className="px-3 py-2 text-start">سفارش‌شده</th>
                  <th className="px-3 py-2 text-start">تحویل‌شده تا الان</th>
                  <th className="px-3 py-2 text-start">مقدار تحویل جدید</th>
                </tr>
              </thead>
              <tbody>
                {activePO.items.map((it) => (
                  <tr key={it.id} className="border-t border-border">
                    <td className="px-3 py-2">{it.material_name}</td>
                    <td className="px-3 py-2">{it.ordered_qty}</td>
                    <td className="px-3 py-2">{it.delivered_qty}</td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min="0"
                        className="w-32 rounded-md border px-2 py-1"
                        value={deliveryQtys[it.id] ?? ""}
                        onChange={(e) =>
                          setDeliveryQtys((prev) => ({ ...prev, [it.id]: e.target.value }))
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <input
            className="w-full rounded-md border px-3 py-2 text-sm"
            placeholder="توضیحات تأخیر در تأمین (در صورت وجود)"
            value={delayReason}
            onChange={(e) => setDelayReason(e.target.value)}
          />
          <Button
            disabled={deliveryMutation.isPending}
            onClick={() => deliveryMutation.mutate(activePO)}
          >
            ثبت تحویل و صدور GRN
          </Button>
        </div>
      )}
    </div>
  );
}

export default function ProcurementOrdersPage() {
  const { projectId } = useParams();
  return (
    <ProjectProvider projectId={projectId!}>
      <main className="page-main page-shell mx-auto px-4 py-8">
        <Breadcrumb
          items={[
            { label: "پروژه‌ها", href: `/${PATHS.PROJECT}` },
            { label: "تدارکات", href: `/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_PROCUREMENT}` },
            { label: "سفارش‌های خرید (PO)" },
          ]}
        />
        <OrdersContent />
      </main>
    </ProjectProvider>
  );
}
