"""Document-anchored material reconciliation service (feature 033 T037 & A.8.03 T019).

Compares each material row on a project daily report against the specific
project-scoped warehouse document record referenced by
``warehouse_document_reference`` (R5 / FR-023 / FR-024). Never uses total
inventory balance as the reconciliation basis; global balance is retained
only under the explicitly labeled ``cross_check`` advisory key.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from decimal import Decimal
from uuid import UUID

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone

from field_reports.models import (
    DailyReport,
    MaterialTransactionType,
    ReconciliationStatus,
    ReportStatus,
)
from resources.models import InventoryTransaction, TransactionType
from resources.services.balance_service import project_scoped_inventory_transactions
from sub_reports.services.section_validation import find_warehouse_document_candidates

_UNIT_ALIASES: dict[str, str] = {
    'kg': 'kg',
    'kilogram': 'kg',
    'kilograms': 'kg',
    'کیلوگرم': 'kg',
    'کیلو': 'kg',
    'g': 'g',
    'gram': 'g',
    'grams': 'g',
    'گرم': 'g',
    'ton': 'ton',
    'tons': 'ton',
    'tonne': 'ton',
    'tonnes': 'ton',
    't': 'ton',
    'تن': 'ton',
    'm3': 'm3',
    'm³': 'm3',
    'cubic meter': 'm3',
    'cubic meters': 'm3',
    'متر مکعب': 'm3',
    'مترمکعب': 'm3',
    'm2': 'm2',
    'm²': 'm2',
    'square meter': 'm2',
    'square meters': 'm2',
    'متر مربع': 'm2',
    'مترمربع': 'm2',
    'm': 'm',
    'meter': 'm',
    'meters': 'm',
    'metre': 'm',
    'متر': 'm',
    'متر طول': 'm',
    'bag': 'bag',
    'bags': 'bag',
    'کیسه': 'bag',
    'pcs': 'pcs',
    'pc': 'pcs',
    'piece': 'pcs',
    'pieces': 'pcs',
    'عدد': 'pcs',
    'l': 'l',
    'liter': 'l',
    'liters': 'l',
    'litre': 'l',
    'litres': 'l',
    'لیتر': 'l',
    'branch': 'branch',
    'branches': 'branch',
    'شاخه': 'branch',
}


def _canonical_unit_token(raw: str | None) -> str:
    cleaned = ' '.join((raw or '').strip().lower().split())
    if not cleaned:
        return ''
    return _UNIT_ALIASES.get(cleaned, cleaned)


def _document_unit_tokens(doc) -> tuple[str | None, set[str]]:
    material = getattr(doc, 'material', None)
    unit_obj = getattr(material, 'unit', None) if material is not None else None
    if unit_obj is None:
        return None, set()
    symbol = (getattr(unit_obj, 'unit_symbol', '') or '').strip()
    name = (getattr(unit_obj, 'unit_name', '') or '').strip()
    display = symbol or name or None
    tokens = {
        tok
        for tok in (_canonical_unit_token(symbol), _canonical_unit_token(name))
        if tok
    }
    return display, tokens


@dataclass(frozen=True)
class MaterialReconciliationEvaluation:
    status: str
    discrepancy_reason: str | None
    resolved_doc: object | None
    document_qty: Decimal | None
    document_unit: str | None
    unit_compatible: bool
    receipt_resolved: bool

    @property
    def resolved_document_id_str(self) -> str:
        return str(self.resolved_doc.id) if self.resolved_doc is not None else ''


def _expected_warehouse_tx_types(tx_type: str | None) -> tuple[str, ...] | None:
    """Map daily/unit material transaction types to valid warehouse movement kinds."""
    if tx_type in (MaterialTransactionType.RECEIPT, 'receipt'):
        return (TransactionType.IN,)
    if tx_type in (MaterialTransactionType.ISSUE, 'issue', 'consumption'):
        return (TransactionType.OUT,)
    if tx_type in (MaterialTransactionType.WASTE, 'waste'):
        return (TransactionType.WASTE,)
    if tx_type in (MaterialTransactionType.RETURN, 'return'):
        return (TransactionType.IN, TransactionType.ADJUST)
    return None


def warehouse_document_references(rows) -> set[str]:
    return {
        reference
        for row in rows
        if (reference := (row.warehouse_document_reference or '').strip())
    }


def load_warehouse_document_snapshot(project_id, doc_refs: set[str]) -> tuple[list, dict[str, list]]:
    """Load one consistent snapshot of project-scoped warehouse documents for both evaluation and fingerprinting."""
    if not doc_refs or not project_id:
        return [], {}
    txs = list(
        project_scoped_inventory_transactions(
            project_id,
            InventoryTransaction.objects.filter(document_ref__in=doc_refs),
        )
        .select_related('material', 'material__unit')
        .order_by('-tx_date', '-created_at', 'id')
    )
    by_ref: dict[str, list] = {}
    for tx in txs:
        if tx.is_deleted:
            continue
        ref = (tx.document_ref or '').strip()
        if ref:
            by_ref.setdefault(ref, []).append(tx)
    return txs, by_ref


def preload_warehouse_documents(project_id, doc_refs: set[str]) -> dict[str, list]:
    """Batch-load active same-project warehouse documents for the given references."""
    return load_warehouse_document_snapshot(project_id, doc_refs)[1]


def _batch_advisory_balances(project_id, material_ids: set) -> dict[str, Decimal]:
    """Compute advisory global stock balances for multiple materials in one grouped query."""
    if not material_ids:
        return {}
    totals: dict[str, Decimal] = {str(mid): Decimal('0') for mid in material_ids}
    rows = (
        project_scoped_inventory_transactions(
            project_id,
            InventoryTransaction.objects.filter(
                material_id__in=material_ids,
                is_deleted=False,
            ),
        )
        .values('material_id', 'tx_type')
        .annotate(total=Sum('quantity'))
    )
    for r in rows:
        mid = str(r['material_id'])
        amt = Decimal(str(r['total'] or 0))
        tx_type = r['tx_type']
        if tx_type in (TransactionType.IN, TransactionType.ADJUST):
            totals[mid] = totals.get(mid, Decimal('0')) + amt
        elif tx_type in (TransactionType.OUT, TransactionType.WASTE):
            totals[mid] = totals.get(mid, Decimal('0')) - amt
    return totals


def evaluate_material_row(
    project_id,
    row,
    *,
    preloaded_docs: dict[str, list] | None = None,
) -> MaterialReconciliationEvaluation:
    """Single source of truth for document-anchored reconciliation and receipt resolution."""
    tx_type = getattr(row, 'transaction_type', None)
    is_receipt = tx_type in (MaterialTransactionType.RECEIPT, 'receipt')
    reported_unit = (getattr(row, 'unit', '') or '').strip()

    if getattr(row, 'quantity', None) is None:
        return MaterialReconciliationEvaluation(
            status=ReconciliationStatus.INSUFFICIENT_DATA,
            discrepancy_reason='quantity_unset',
            resolved_doc=None,
            document_qty=None,
            document_unit=None,
            unit_compatible=True,
            receipt_resolved=False,
        )

    doc_ref = (getattr(row, 'warehouse_document_reference', '') or '').strip()
    if not doc_ref:
        return MaterialReconciliationEvaluation(
            status=ReconciliationStatus.INSUFFICIENT_DATA,
            discrepancy_reason='document_reference_missing',
            resolved_doc=None,
            document_qty=None,
            document_unit=None,
            unit_compatible=True,
            receipt_resolved=False,
        )

    expected_types = _expected_warehouse_tx_types(tx_type)
    candidates = find_warehouse_document_candidates(
        project_id,
        doc_ref,
        getattr(row, 'material_ref_id', None),
        expected_tx_types=expected_types,
        preloaded_docs=preloaded_docs,
    )
    if len(candidates) != 1:
        return MaterialReconciliationEvaluation(
            status=ReconciliationStatus.INSUFFICIENT_DATA,
            discrepancy_reason='document_ambiguous' if candidates else 'document_not_found',
            resolved_doc=None,
            document_qty=None,
            document_unit=None,
            unit_compatible=True,
            receipt_resolved=False,
        )

    resolved_doc = candidates[0]
    doc_unit_display, doc_unit_tokens = _document_unit_tokens(resolved_doc)
    raw_doc_qty = getattr(resolved_doc, 'quantity', None)
    if raw_doc_qty is None:
        return MaterialReconciliationEvaluation(
            status=ReconciliationStatus.INSUFFICIENT_DATA,
            discrepancy_reason='document_quantity_missing',
            resolved_doc=resolved_doc,
            document_qty=None,
            document_unit=doc_unit_display,
            unit_compatible=True,
            receipt_resolved=False,
        )

    document_qty = Decimal(str(raw_doc_qty))
    reported_token = _canonical_unit_token(reported_unit)
    if not reported_token or not doc_unit_tokens:
        return MaterialReconciliationEvaluation(
            status=ReconciliationStatus.INSUFFICIENT_DATA,
            discrepancy_reason='unit_missing',
            resolved_doc=resolved_doc,
            document_qty=document_qty,
            document_unit=doc_unit_display,
            unit_compatible=False,
            receipt_resolved=False,
        )
    if reported_token not in doc_unit_tokens:
        return MaterialReconciliationEvaluation(
            status=ReconciliationStatus.INSUFFICIENT_DATA,
            discrepancy_reason='incompatible_unit',
            resolved_doc=resolved_doc,
            document_qty=document_qty,
            document_unit=doc_unit_display,
            unit_compatible=False,
            receipt_resolved=False,
        )

    recorded_qty = Decimal(str(row.quantity))
    if recorded_qty == document_qty:
        return MaterialReconciliationEvaluation(
            status=ReconciliationStatus.MATCH,
            discrepancy_reason=None,
            resolved_doc=resolved_doc,
            document_qty=document_qty,
            document_unit=doc_unit_display,
            unit_compatible=True,
            receipt_resolved=is_receipt,
        )

    # Mismatched receipts are NOT verified site receipts; keep document evidence
    # and both quantities while invalidating receipt_resolved (T054).
    return MaterialReconciliationEvaluation(
        status=ReconciliationStatus.MISMATCH,
        discrepancy_reason='quantity_mismatch',
        resolved_doc=resolved_doc,
        document_qty=document_qty,
        document_unit=doc_unit_display,
        unit_compatible=True,
        receipt_resolved=False,
    )


def reconcile_material_row(project_id, row) -> tuple[str, object | None]:
    """Backward-compatible tuple helper returning ``(status, resolved_doc_when_comparable)``."""
    ev = evaluate_material_row(project_id, row)
    if ev.status == ReconciliationStatus.INSUFFICIENT_DATA:
        return ev.status, None
    return ev.status, ev.resolved_doc


@dataclass(frozen=True)
class StoredWarehouseEvidence:
    status: str | None
    reason: str
    document_id: str | None
    document_qty: Decimal | None
    document_unit: str | None
    receipt_resolved: bool | None


def scoped_warehouse_snapshot_document_ids(project_id, rows) -> set[str]:
    """Authorize snapshot IDs, including soft-deleted documents retained for history."""
    document_ids = set()
    for row in rows:
        try:
            document_ids.add(UUID(str(row.reconciliation_document_id)))
        except (TypeError, ValueError):
            continue
    if not document_ids:
        return set()
    return {
        str(pk) for pk in project_scoped_inventory_transactions(
            project_id, InventoryTransaction.all_objects.filter(pk__in=document_ids),
        ).values_list('pk', flat=True)
    }


def stored_warehouse_evidence(row, scoped_document_ids) -> StoredWarehouseEvidence:
    document_id = row.reconciliation_document_id or None
    if document_id not in scoped_document_ids and (
        document_id
        or row.receipt_resolved is True
        or row.reconciliation_document_quantity is not None
        or row.reconciliation_document_unit
        or row.reconciliation_status in (ReconciliationStatus.MATCH, ReconciliationStatus.MISMATCH)
    ):
        return StoredWarehouseEvidence(
            ReconciliationStatus.INSUFFICIENT_DATA, 'document_not_found', None, None, None,
            False if row.transaction_type == MaterialTransactionType.RECEIPT else row.receipt_resolved,
        )
    receipt_resolved = row.receipt_resolved
    if row.transaction_type == MaterialTransactionType.RECEIPT and row.reconciliation_status in (
        ReconciliationStatus.MISMATCH, ReconciliationStatus.INSUFFICIENT_DATA,
    ):
        receipt_resolved = False
    return StoredWarehouseEvidence(
        row.reconciliation_status, row.reconciliation_reason or '', document_id,
        row.reconciliation_document_quantity, row.reconciliation_document_unit or None,
        receipt_resolved,
    )


def group_material_quantities(rows) -> list[dict]:
    """Summarize material movements using the receipt decision supplied with each row."""
    groups = defaultdict(lambda: {
        'material_ref_id': None,
        'material_description': '',
        'unit': '',
        'total_received': Decimal('0'),
        'total_consumed': Decimal('0'),
        'total_returned': Decimal('0'),
        'total_waste': Decimal('0'),
        'known_counts': {'received': 0, 'consumed': 0, 'returned': 0, 'waste': 0},
        'unknown_counts': {'received': 0, 'consumed': 0, 'returned': 0, 'waste': 0},
        'unknown_quantity_count': 0,
    })

    for r in rows:
        tx_type = r.get('transaction_type')
        raw_qty = r.get('quantity')
        is_verified_receipt = (tx_type == 'receipt' and r.get('receipt_resolved') is True)
        is_other_tx = tx_type in ('issue', 'consumption', 'return', 'waste')
        is_unset_qty = raw_qty is None
        # Unresolved receipts with numeric quantities remain in details;
        # they cannot be presented as a zero or as a confirmed receipt.
        if not (is_verified_receipt or is_other_tx or is_unset_qty):
            continue
        mat_ref = r.get('material_ref')
        mat_desc = (r.get('material_name') or r.get('material_description') or '').strip() if mat_ref else (r.get('material_description') or '').strip()
        unit = (r.get('unit') or '').strip()
        key = (str(mat_ref), '', unit.lower()) if mat_ref else ('', mat_desc.lower(), unit.lower())

        item = groups[key]
        if not item['material_description']:
            item['material_description'] = mat_desc
        if not item['unit']:
            item['unit'] = unit
        item['material_ref_id'] = mat_ref

        kind_bucket = None
        if tx_type == 'receipt':
            kind_bucket = 'received'
        elif tx_type in ('issue', 'consumption'):
            kind_bucket = 'consumed'
        elif tx_type == 'return':
            kind_bucket = 'returned'
        elif tx_type == 'waste':
            kind_bucket = 'waste'

        if raw_qty is None:
            item['unknown_quantity_count'] += 1
            if kind_bucket is not None:
                item['unknown_counts'][kind_bucket] += 1
            continue

        qty = Decimal(str(raw_qty))
        if is_verified_receipt:
            item['total_received'] += qty
            item['known_counts']['received'] += 1
        elif tx_type in ('issue', 'consumption'):
            item['total_consumed'] += qty
            item['known_counts']['consumed'] += 1
        elif tx_type == 'return':
            item['total_returned'] += qty
            item['known_counts']['returned'] += 1
        elif tx_type == 'waste':
            item['total_waste'] += qty
            item['known_counts']['waste'] += 1

    grouped_summary = []
    for item in groups.values():
        incomplete_kinds = [
            k for k, cnt in item['unknown_counts'].items() if cnt > 0
        ]
        has_unknown = item['unknown_quantity_count'] > 0

        def _bucket_value(kind: str, total: Decimal):
            if item['unknown_counts'][kind] > 0 and item['known_counts'][kind] == 0:
                return None
            return float(total)

        net = (
            item['total_received']
            - item['total_consumed']
            + item['total_returned']
            - item['total_waste']
        )
        grouped_summary.append({
            'material_ref_id': item['material_ref_id'],
            'material_description': item['material_description'],
            'unit': item['unit'],
            'total_received': _bucket_value('received', item['total_received']),
            'total_consumed': _bucket_value('consumed', item['total_consumed']),
            'total_returned': _bucket_value('returned', item['total_returned']),
            'total_waste': _bucket_value('waste', item['total_waste']),
            'net_quantity': None if has_unknown else float(net),
            'unknown_quantity_count': item['unknown_quantity_count'],
            'quantities_incomplete': has_unknown,
            'incomplete_kinds': incomplete_kinds,
        })

    return grouped_summary


def reconcile_report_materials(
    report: DailyReport,
    *,
    persist: bool = True,
    force_persist: bool = False,
) -> dict:
    """Reconcile all active material rows on ``report`` against specific warehouse documents.

    When ``persist=False`` or the report is not an editable current draft/rejected
    version (unless ``force_persist=True`` during controlled approval publication),
    zero database writes are performed and live drift against the stored snapshot
    is surfaced via ``snapshot_*`` and ``drift_detected``.
    """
    items = []
    now = timezone.now()
    is_editable = (
        not report.is_deleted
        and bool(report.is_current)
        and (
            report.status in (ReportStatus.DRAFT, ReportStatus.REJECTED)
            or (force_persist and report.status in (ReportStatus.SUBMITTED, ReportStatus.UNDER_REVIEW))
        )
    )
    should_persist = bool(persist and is_editable)

    rows = list(
        report.material_entries.filter(is_deleted=False)
        .select_related('material_ref', 'material_ref__unit')
        .order_by('id')
    )

    doc_refs = warehouse_document_references(rows)

    def _run_reconcile():
        snapshot_txs, preloaded_docs = load_warehouse_document_snapshot(report.project_id, doc_refs)

        evaluations = [
            evaluate_material_row(report.project_id, row, preloaded_docs=preloaded_docs)
            for row in rows
        ]

        advisory_material_ids = set()
        advisory_materials_by_row: list = []
        for row, ev in zip(rows, evaluations):
            advisory_material = (
                row.material_ref
                if row.material_ref_id and row.material_ref is not None
                and row.material_ref.project_id in (report.project_id, None)
                else (
                    getattr(ev.resolved_doc, 'material', None)
                    if ev.resolved_doc is not None
                    and str(getattr(ev.resolved_doc, 'project_id', '')) == str(report.project_id)
                    else None
                )
            )
            advisory_materials_by_row.append(advisory_material)
            if advisory_material is not None:
                advisory_material_ids.add(advisory_material.id)

        batched_balances = _batch_advisory_balances(report.project_id, advisory_material_ids)

        scoped_document_ids = (
            set() if should_persist else scoped_warehouse_snapshot_document_ids(report.project_id, rows)
        )
        built = []
        grouped_rows = []
        for row, ev, advisory_material in zip(rows, evaluations, advisory_materials_by_row):
            doc_id_str = ev.resolved_document_id_str
            snapshot = stored_warehouse_evidence(row, scoped_document_ids)
            live_reason = ev.discrepancy_reason or ''

            drift_detected = bool(
                snapshot.status is not None
                and (
                    snapshot.status != ev.status
                    or snapshot.reason != live_reason
                    or snapshot.document_id != (doc_id_str or None)
                    or snapshot.document_qty != ev.document_qty
                    or snapshot.document_unit != ev.document_unit
                )
            )

            if should_persist:
                update_fields = [
                    'reconciliation_status',
                    'reconciliation_reason',
                    'reconciliation_document_id',
                    'reconciliation_document_quantity',
                    'reconciliation_document_unit',
                    'reconciliation_checked_at',
                ]
                row.reconciliation_status = ev.status
                row.reconciliation_reason = live_reason
                row.reconciliation_document_id = doc_id_str
                row.reconciliation_document_quantity = ev.document_qty
                row.reconciliation_document_unit = ev.document_unit or ''
                row.reconciliation_checked_at = now
                if row.transaction_type == MaterialTransactionType.RECEIPT:
                    if row.receipt_resolved != ev.receipt_resolved:
                        row.receipt_resolved = ev.receipt_resolved
                        update_fields.append('receipt_resolved')
                row.save(update_fields=update_fields)
                drift_detected = False
                snapshot = StoredWarehouseEvidence(
                    ev.status, live_reason, doc_id_str or None, ev.document_qty,
                    ev.document_unit, ev.receipt_resolved,
                )

            available_str = None
            if advisory_material is not None:
                bal = batched_balances.get(str(advisory_material.id))
                if bal is not None:
                    available_str = f"{bal:.4f}"

            recorded_str = f"{Decimal(str(row.quantity)):.4f}" if row.quantity is not None else None
            doc_qty_str = f"{ev.document_qty:.4f}" if ev.document_qty is not None else None
            doc_ref = (row.warehouse_document_reference or '').strip() or None

            scoped_material_id = (
                str(row.material_ref_id)
                if row.material_ref_id and row.material_ref is not None
                and row.material_ref.project_id in (report.project_id, None)
                else None
            )

            grouped_rows.append({
                'material_ref': scoped_material_id,
                'material_name': row.material_ref.material_name if scoped_material_id else None,
                'material_description': row.material_description,
                'transaction_type': row.transaction_type,
                'quantity': row.quantity,
                'unit': row.unit,
                'receipt_resolved': ev.receipt_resolved if is_editable else snapshot.receipt_resolved,
            })

            built.append({
                'material_entry_id': str(row.id),
                'material_id': scoped_material_id,
                'material_ref': scoped_material_id,
                'material_description': row.material_description,
                'transaction_type': row.transaction_type,
                'warehouse_document_reference': doc_ref,
                'recorded_qty': recorded_str,
                'consumed_qty': recorded_str,
                'quantity_is_unknown': row.quantity is None,
                'document_qty': doc_qty_str,
                'reported_unit': row.unit,
                'unit': row.unit,
                'document_unit': ev.document_unit,
                'unit_compatible': ev.unit_compatible,
                'receipt_resolved': ev.receipt_resolved,
                'status': ev.status,
                'discrepancy_reason': ev.discrepancy_reason,
                'snapshot_status': snapshot.status,
                'snapshot_reason': snapshot.reason or None,
                'snapshot_document_id': snapshot.document_id,
                'snapshot_document_qty': (
                    f'{snapshot.document_qty:.4f}' if snapshot.document_qty is not None else None
                ),
                'snapshot_document_unit': snapshot.document_unit,
                'drift_detected': drift_detected,
                'evidence': {
                    'resolved_document_id': str(ev.resolved_doc.id) if ev.resolved_doc is not None else None,
                    'basis': 'specific_document',
                },
                'cross_check': {
                    'global_balance': available_str,
                    'advisory_only': True,
                },
            })
        return snapshot_txs, built, group_material_quantities(grouped_rows)

    if should_persist:
        with transaction.atomic():
            snapshot_txs, items, grouped_summary = _run_reconcile()
            if report.aggregation_input_fingerprints:
                from field_reports.services.daily_report_aggregation import warehouse_fingerprint_from_transactions

                report.aggregation_input_fingerprints = {
                    **report.aggregation_input_fingerprints,
                    'warehouse': warehouse_fingerprint_from_transactions(snapshot_txs),
                }
                report.save(update_fields=['aggregation_input_fingerprints'])
    else:
        _, items, grouped_summary = _run_reconcile()

    return {
        'report_id': str(report.id),
        'report_status': report.status,
        'persisted': should_persist,
        'has_drift': any(item['drift_detected'] for item in items),
        'items': items,
        'grouped_summary': grouped_summary,
        'cross_check': {
            'basis': 'global_balance_advisory_only',
        },
    }
