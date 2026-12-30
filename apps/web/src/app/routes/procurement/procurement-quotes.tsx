import { useProductTour } from "@/components/tour/useProductTour";
import { ProductTourButton } from "@/components/tour/ProductTourButton";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { Button } from "@/components/ui/button";
import { Breadcrumb, LoadingSkeleton, PageHeader } from "@/components/layout/page-header";
import { ProjectProvider, usePermission, useProject } from "~/contexts/project-context";
import {
  compareSupplierQuotes,
  createPOFromQuote,
  createSupplierQuote,
  fetchRequisition,
  fetchRequisitions,
  fetchSuppliers,
  selectSupplierQuote,
} from "~/lib/api/procurement";
import { PATHS } from "~/routeVars";
import { formatDisplayDate } from "@/app/lib/jalali-utils";

function QuotesContent() {
  const { t } = useTranslation();
  const { startTour } = useProductTour({
    tourId: "procurement-quotes",
    steps: [
      {
        element: "[data-tour='quotes-req-picker']",
        popover: {
          title: t("tour.procurementQuotes.step1Title"),
          description: t("tour.procurementQuotes.step1Desc"),
        },
      },
      {
        element: "[data-tour='quotes-entry-form']",
        popover: {
          title: t("tour.procurementQuotes.step2Title"),
          description: t("tour.procurementQuotes.step2Desc"),
        },
      },
      {
        element: "[data-tour='quotes-compare-table']",
        popover: {
          title: t("tour.procurementQuotes.step3Title"),
          description: t("tour.procurementQuotes.step3Desc"),
        },
      },
    ],
  });
  const { projectId, project, isLoading } = useProject();
  const { has } = usePermission(projectId);
  const canView = has("view_procurement");
  const canEdit = has("edit_procurement");
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [selectedReqId, setSelectedReqId] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [quoteNumber, setQuoteNumber] = useState("");
  const [expectedDate, setExpectedDate] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("");
  const [prices, setPrices] = useState<Record<string, { unit_price: string; lead_time_days: string }>>({});
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data: requisitions = [] } = useQuery({
    queryKey: ["procurement", projectId, "all"],
    queryFn: () => fetchRequisitions(projectId),
    enabled: canView,
  });

  const { data: suppliers = [] } = useQuery({
    queryKey: ["suppliers", projectId],
    queryFn: () => fetchSuppliers(projectId),
    enabled: canView,
  });

  const { data: reqDetail } = useQuery({
    queryKey: ["procurement-req", projectId, selectedReqId],
    queryFn: () => fetchRequisition(projectId, selectedReqId),
    enabled: canView && Boolean(selectedReqId),
  });

  const { data: comparison, isLoading: loadingCmp } = useQuery({
    queryKey: ["procurement-quote-compare", projectId, selectedReqId],
    queryFn: () => compareSupplierQuotes(projectId, selectedReqId),
    enabled: canView && Boolean(selectedReqId),
  });

  const createMutation = useMutation({
    mutationFn: () => {
      const items = (reqDetail?.items ?? [])
        .map((it) => {
          const p = prices[it.id];
          if (!p || !p.unit_price) return null;
          return {
            requisition_item: it.id,
            offered_qty: it.approved_qty ?? it.requested_qty,
            unit_price: p.unit_price,
            lead_time_days: p.lead_time_days ? Number(p.lead_time_days) : null,
          };
        })
        .filter((x) => x !== null);
      return createSupplierQuote(projectId, {
        requisition: selectedReqId,
        supplier: supplierId,
        quote_number: quoteNumber,
        quote_date: new Date().toISOString().slice(0, 10),
        expected_delivery_date: expectedDate || null,
        payment_terms: paymentTerms,
        items,
      });
    },
    onSuccess: () => {
      setFeedback("استعلام قیمت با موفقیت ثبت شد.");
      setQuoteNumber("");
      setPaymentTerms("");
      setExpectedDate("");
      setPrices({});
      void queryClient.invalidateQueries({ queryKey: ["procurement-quote-compare", projectId, selectedReqId] });
    },
    onError: (err: any) => setFeedback(err?.response?.data?.detail || "خطا در ثبت استعلام قیمت."),
  });

  const selectMutation = useMutation({
    mutationFn: (quoteId: string) => selectSupplierQuote(projectId, quoteId),
    onSuccess: () => {
      setFeedback("تأمین‌کننده منتخب ثبت شد.");
      void queryClient.invalidateQueries({ queryKey: ["procurement-quote-compare", projectId, selectedReqId] });
    },
  });

  const createPOMutation = useMutation({
    mutationFn: (quoteId: string) => createPOFromQuote(projectId, quoteId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["procurement-pos", projectId] });
      navigate(`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_PROCUREMENT_ORDERS}`);
    },
    onError: (err: any) => setFeedback(err?.response?.data?.requisition || err?.response?.data?.detail || "برای صدور سفارش خرید، درخواست باید در وضعیت تأیید نهایی باشد."),
  });

  if (isLoading) return <LoadingSkeleton rows={6} />;
  if (!project) return <p>پروژه پیدا نشد.</p>;
  if (!canView) return <p className="p-8 text-center">دسترسی مجاز نیست.</p>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageHeader
          title="استعلام قیمت و مقایسه تأمین‌کنندگان (RFQ)"
          subtitle="ثبت قیمت‌های پیشنهادی، مقایسه کنار هم و انتخاب تأمین‌کننده منتخب"
        />
        <div className="flex flex-wrap items-center gap-2">
          <ProductTourButton onClick={startTour} />
          <Link to={`/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_PROCUREMENT_ORDERS}`}>
            <Button variant="outline">مدیریت سفارش‌های خرید (PO)</Button>
          </Link>
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg border border-border bg-muted/40 px-4 py-2 text-sm">{feedback}</div>
      )}

      <div className="rounded-lg border border-border bg-card p-4" data-tour="quotes-req-picker">
        <label className="flex max-w-md flex-col gap-1 text-sm">
          <span className="font-medium">انتخاب درخواست خرید (MR)</span>
          <select
            className="rounded-md border px-3 py-2"
            value={selectedReqId}
            onChange={(e) => setSelectedReqId(e.target.value)}
          >
            <option value="">— یک درخواست انتخاب کنید —</option>
            {requisitions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.requisition_number} ({r.status_display})
              </option>
            ))}
          </select>
        </label>
      </div>

      {selectedReqId && canEdit && reqDetail?.items && reqDetail.items.length > 0 && (
        <div className="space-y-4 rounded-lg border border-border bg-card p-4" data-tour="quotes-entry-form">
          <h3 className="text-base font-semibold">ثبت پیشنهاد قیمت جدید</h3>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <select
              className="rounded-md border px-3 py-2 text-sm"
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
            >
              <option value="">انتخاب تأمین‌کننده</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.supplier_name}
                </option>
              ))}
            </select>
            <input
              className="rounded-md border px-3 py-2 text-sm"
              placeholder="شماره استعلام / پیش‌فاکتور"
              value={quoteNumber}
              onChange={(e) => setQuoteNumber(e.target.value)}
            />
            <input
              type="date"
              className="rounded-md border px-3 py-2 text-sm"
              value={expectedDate}
              onChange={(e) => setExpectedDate(e.target.value)}
              title="تاریخ تحویل پیشنهادی"
            />
            <input
              className="rounded-md border px-3 py-2 text-sm"
              placeholder="شرایط پرداخت (مثلاً ۳۰ روزه)"
              value={paymentTerms}
              onChange={(e) => setPaymentTerms(e.target.value)}
            />
          </div>

          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full text-sm text-start">
              <thead className="bg-muted/50">
                <tr>
                  <th className="px-3 py-2 text-start">ردیف</th>
                  <th className="px-3 py-2 text-start">کالا</th>
                  <th className="px-3 py-2 text-start">مقدار</th>
                  <th className="px-3 py-2 text-start">قیمت واحد پیشنهادی</th>
                  <th className="px-3 py-2 text-start">مدت تحویل (روز)</th>
                </tr>
              </thead>
              <tbody>
                {reqDetail.items.map((it) => (
                  <tr key={it.id} className="border-t border-border">
                    <td className="px-3 py-2">{it.line_number}</td>
                    <td className="px-3 py-2">{it.material_name}</td>
                    <td className="px-3 py-2">{it.approved_qty ?? it.requested_qty}</td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min="0"
                        className="w-36 rounded-md border px-2 py-1"
                        value={prices[it.id]?.unit_price ?? ""}
                        onChange={(e) =>
                          setPrices((prev) => ({
                            ...prev,
                            [it.id]: {
                              unit_price: e.target.value,
                              lead_time_days: prev[it.id]?.lead_time_days ?? "",
                            },
                          }))
                        }
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min="0"
                        className="w-24 rounded-md border px-2 py-1"
                        value={prices[it.id]?.lead_time_days ?? ""}
                        onChange={(e) =>
                          setPrices((prev) => ({
                            ...prev,
                            [it.id]: {
                              unit_price: prev[it.id]?.unit_price ?? "",
                              lead_time_days: e.target.value,
                            },
                          }))
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button
            disabled={!supplierId || createMutation.isPending}
            onClick={() => createMutation.mutate()}
          >
            ثبت استعلام قیمت
          </Button>
        </div>
      )}

      {selectedReqId && (
        <div className="space-y-3" data-tour="quotes-compare-table">
          <h3 className="text-base font-semibold">جدول مقایسه کنار هم تأمین‌کنندگان</h3>
          {loadingCmp ? (
            <LoadingSkeleton rows={4} />
          ) : !comparison || comparison.quote_count === 0 ? (
            <p className="rounded-lg border border-border p-6 text-center text-sm text-muted-foreground">
              هنوز استعلام قیمتی برای این درخواست ثبت نشده است.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-sm text-start">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="px-3 py-2 text-start">قلم کالا</th>
                    <th className="px-3 py-2 text-start">مقدار</th>
                    {comparison.quotes.map((q) => (
                      <th key={q.id} className="px-3 py-2 text-start">
                        <div className="space-y-1">
                          <div className="font-semibold">{q.supplier_name}</div>
                          <div className="flex flex-wrap gap-1 text-xs font-normal">
                            {q.is_selected && (
                              <span className="rounded-md bg-success-100/90 px-1.5 py-0.5 text-success-800 ring-1 ring-inset ring-success-600/20 dark:bg-success-900/45 dark:text-success-300">منتخب</span>
                            )}
                            {q.is_lowest_total && (
                              <span className="rounded-md bg-info-100/90 px-1.5 py-0.5 text-info-800 ring-1 ring-inset ring-info-600/20 dark:bg-info-900/45 dark:text-info-300">کمترین جمع</span>
                            )}
                            {q.is_fastest_delivery && (
                              <span className="rounded-md bg-warning-100/90 px-1.5 py-0.5 text-warning-800 ring-1 ring-inset ring-warning-600/25 dark:bg-warning-900/45 dark:text-warning-300">سریع‌ترین تحویل</span>
                            )}
                          </div>
                          {q.expected_delivery_date && (
                            <div className="text-xs text-muted-foreground">
                              تحویل: {formatDisplayDate(q.expected_delivery_date)}
                            </div>
                          )}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {comparison.items.map((row) => (
                    <tr key={row.requisition_item_id} className="border-t border-border">
                      <td className="px-3 py-2 font-medium">
                        {row.material_name}
                        {row.activity_code && (
                          <span className="ms-2 text-xs text-muted-foreground">({row.activity_code})</span>
                        )}
                      </td>
                      <td className="px-3 py-2">{row.approved_qty ?? row.requested_qty}</td>
                      {row.offers.map((offer) => (
                        <td
                          key={offer.quote_id}
                          className={`px-3 py-2 ${offer.is_lowest_price ? "bg-success-50 font-semibold dark:bg-success-950/30" : ""}`}
                        >
                          {offer.unit_price == null ? (
                            "—"
                          ) : (
                            <div>
                              <div>{offer.unit_price.toLocaleString()}</div>
                              <div className="text-xs text-muted-foreground">
                                جمع: {offer.line_total?.toLocaleString()}
                                {offer.lead_time_days != null ? ` · ${offer.lead_time_days} روز` : ""}
                              </div>
                            </div>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr className="border-t-2 border-border bg-muted/30 font-bold">
                    <td className="px-3 py-2" colSpan={2}>جمع کل / اقدام</td>
                    {comparison.quotes.map((q) => (
                      <td key={q.id} className="px-3 py-2">
                        <div className="space-y-2">
                          <div>{q.total_amount.toLocaleString()} {q.currency}</div>
                          {canEdit && (
                            <div className="flex flex-wrap gap-1.5">
                              {!q.is_selected && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => selectMutation.mutate(q.id)}
                                >
                                  انتخاب برنده
                                </Button>
                              )}
                              <Button
                                size="sm"
                                onClick={() => createPOMutation.mutate(q.id)}
                              >
                                صدور سفارش (PO)
                              </Button>
                            </div>
                          )}
                        </div>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function ProcurementQuotesPage() {
  const { projectId } = useParams();
  return (
    <ProjectProvider projectId={projectId!}>
      <main className="page-main page-shell mx-auto px-4 py-8">
        <Breadcrumb
          items={[
            { label: "پروژه‌ها", href: `/${PATHS.PROJECT}` },
            { label: "تدارکات", href: `/${PATHS.PROJECT}/${projectId}/${PATHS.PROJECT_PROCUREMENT}` },
            { label: "استعلام قیمت و مقایسه تأمین‌کنندگان" },
          ]}
        />
        <QuotesContent />
      </main>
    </ProjectProvider>
  );
}
