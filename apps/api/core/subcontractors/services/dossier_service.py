"""Subcontractor dossier checklist, document versioning, and contract scope reporting (D04 & D05)."""

from __future__ import annotations

from datetime import date

from django.db import transaction
from django.utils import timezone

from contracts.models import ContractItem
from subcontractors.models import (
    DossierItemStatus,
    DossierSection,
    DossierStage,
    Subcontractor,
    SubcontractorContractAssignment,
    SubcontractorDossierItem,
    SubcontractorDossierItemVersion,
)
from subcontractors.services.contract_links import contract_state, is_eligible_contract

DEFAULT_DOSSIER_TEMPLATE = (
    {
        'item_code': 'ID-01',
        'section': DossierSection.IDENTITY,
        'stage': DossierStage.QUALIFICATION,
        'title': 'مدارک ثبتی، شناسه هویتی و معرفی‌نامه رابط مجاز',
        'owner_unit': 'مسئول قراردادها',
        'is_required': True,
    },
    {
        'item_code': 'TECH-01',
        'section': DossierSection.TECHNICAL_CAPACITY,
        'stage': DossierStage.QUALIFICATION,
        'title': 'سوابق مشابه، ظرفیت اجرایی، نفرات و ماشین‌آلات تعهدشده',
        'owner_unit': 'دفتر فنی',
        'is_required': True,
    },
    {
        'item_code': 'HSE-01',
        'section': DossierSection.HSE_QUALITY,
        'stage': DossierStage.QUALIFICATION,
        'title': 'گواهی صلاحیت ایمنی (HSE) و الزامات کنترل کیفیت',
        'owner_unit': 'واحد HSE و کیفیت',
        'is_required': True,
    },
    {
        'item_code': 'COM-01',
        'section': DossierSection.COMMERCIAL,
        'stage': DossierStage.AWARD,
        'title': 'تضامین قرارداد، شرایط پرداخت و پیوست‌های تجاری',
        'owner_unit': 'قراردادها و مالی',
        'is_required': True,
    },
    {
        'item_code': 'SCP-01',
        'section': DossierSection.SCOPE,
        'stage': DossierStage.AWARD,
        'title': 'تطبیق اقلام قرارداد با فعالیت‌ها و بسته کاری (WBS)',
        'owner_unit': 'برنامه‌ریزی و کنترل پروژه',
        'is_required': True,
    },
)


def effective_item_status(item: SubcontractorDossierItem, today: date | None = None) -> str:
    """Expired required/optional documents cannot remain valid past expiry_date (D04/US20)."""
    ref_day = today or timezone.localdate()
    if item.status == DossierItemStatus.VALID and item.expiry_date and item.expiry_date < ref_day:
        return DossierItemStatus.EXPIRED
    return item.status


def compute_stage_summary(items: list[SubcontractorDossierItem], stage: str, today: date | None = None) -> dict:
    """Compute D05 completion strictly from required items in the given stage."""
    ref_day = today or timezone.localdate()
    stage_items = [item for item in items if item.stage == stage]
    required = [item for item in stage_items if item.is_required]
    optional = [item for item in stage_items if not item.is_required]

    if not required:
        return {
            'stage': stage,
            'status': 'needs_configuration',
            'required_total': 0,
            'required_valid': 0,
            'optional_total': len(optional),
            'optional_valid': sum(1 for i in optional if effective_item_status(i, ref_day) == DossierItemStatus.VALID),
            'completion_pct': 0,
            'is_complete': False,
            'deficiencies': [],
        }

    valid_count = 0
    deficiencies = []
    for item in required:
        eff_status = effective_item_status(item, ref_day)
        if eff_status == DossierItemStatus.VALID:
            valid_count += 1
        else:
            deficiencies.append({
                'id': str(item.id),
                'item_code': item.item_code,
                'section': item.section,
                'title': item.title,
                'status': eff_status,
                'owner_unit': item.owner_unit,
                'deficiency_reason': item.deficiency_reason,
                'expiry_date': item.expiry_date.isoformat() if item.expiry_date else None,
            })

    pct = round((valid_count / len(required)) * 100, 1)
    is_complete = valid_count == len(required)
    return {
        'stage': stage,
        'status': 'complete' if is_complete else 'incomplete',
        'required_total': len(required),
        'required_valid': valid_count,
        'optional_total': len(optional),
        'optional_valid': sum(1 for i in optional if effective_item_status(i, ref_day) == DossierItemStatus.VALID),
        'completion_pct': pct,
        'is_complete': is_complete,
        'deficiencies': deficiencies,
    }


def compute_dossier_summary(items: list[SubcontractorDossierItem], today: date | None = None) -> dict:
    ref_day = today or timezone.localdate()
    qualification = compute_stage_summary(items, DossierStage.QUALIFICATION, ref_day)
    award = compute_stage_summary(items, DossierStage.AWARD, ref_day)

    all_required = [item for item in items if item.is_required]
    all_valid = sum(1 for item in all_required if effective_item_status(item, ref_day) == DossierItemStatus.VALID)
    expired_count = sum(1 for item in items if effective_item_status(item, ref_day) == DossierItemStatus.EXPIRED)
    deficient_count = sum(1 for item in items if effective_item_status(item, ref_day) == DossierItemStatus.DEFICIENT)

    if not all_required:
        overall_status = 'needs_configuration'
        overall_pct = 0
    else:
        overall_pct = round((all_valid / len(all_required)) * 100, 1)
        overall_status = 'complete' if all_valid == len(all_required) else 'incomplete'

    return {
        'overall_status': overall_status,
        'overall_completion_pct': overall_pct,
        'required_total': len(all_required),
        'required_valid': all_valid,
        'expired_count': expired_count,
        'deficient_count': deficient_count,
        'qualification': qualification,
        'award': award,
    }


@transaction.atomic
def initialize_default_dossier(sub: Subcontractor, user) -> list[SubcontractorDossierItem]:
    Subcontractor.objects.select_for_update().get(pk=sub.pk, is_deleted=False)
    existing_codes = set(
        SubcontractorDossierItem.objects.filter(subcontractor=sub, is_deleted=False)
        .values_list('item_code', flat=True)
    )
    created = []
    for spec in DEFAULT_DOSSIER_TEMPLATE:
        if spec['item_code'] in existing_codes:
            continue
        created.append(
            SubcontractorDossierItem.objects.create(
                project_id=sub.project_id,
                subcontractor=sub,
                created_by=user,
                updated_by=user,
                **spec,
            )
        )
    return created


@transaction.atomic
def update_dossier_item(
    item: SubcontractorDossierItem,
    validated_data: dict,
    user,
    *,
    replace_version: bool = False,
) -> SubcontractorDossierItem:
    """Update a dossier item while preserving version & decision history on document replacement (US12)."""
    doc_fields = ('document_ref', 'evidence_url', 'expiry_date')
    doc_changed = any(
        field in validated_data and validated_data[field] != getattr(item, field)
        for field in doc_fields
    )
    had_prior_submission = bool(
        item.document_ref
        or item.evidence_url
        or item.reviewed_at
        or item.status in (DossierItemStatus.VALID, DossierItemStatus.DEFICIENT, DossierItemStatus.EXPIRED)
    )

    should_version = replace_version or (doc_changed and had_prior_submission)

    if should_version:
        SubcontractorDossierItemVersion.objects.create(
            dossier_item=item,
            version=item.version,
            status=effective_item_status(item),
            document_ref=item.document_ref,
            evidence_url=item.evidence_url,
            expiry_date=item.expiry_date,
            deficiency_reason=item.deficiency_reason,
            notes=item.notes,
            reviewed_by=item.reviewed_by,
            reviewed_at=item.reviewed_at,
            archived_by=user,
        )
        item.version += 1
        # A replaced document must be reviewed again and never inherits the prior approval (US12).
        item.status = DossierItemStatus.PENDING_REVIEW
        item.reviewed_by = None
        item.reviewed_at = None
        item.deficiency_reason = ''
        validated_data.pop('deficiency_reason', None)

    explicit_status = validated_data.pop('status', None)
    for field, val in validated_data.items():
        setattr(item, field, val)

    # The form also submits the current status for an edit to unrelated metadata.
    if explicit_status is not None and explicit_status != item.status and not should_version:
        item.status = explicit_status
        if explicit_status in (DossierItemStatus.VALID, DossierItemStatus.DEFICIENT):
            item.reviewed_by = user
            item.reviewed_at = timezone.now()
            if explicit_status == DossierItemStatus.VALID:
                item.deficiency_reason = ''
        elif explicit_status in (DossierItemStatus.MISSING, DossierItemStatus.PENDING_REVIEW):
            item.reviewed_by = None
            item.reviewed_at = None

    item.updated_by = user
    item.save()
    return item


def contract_scope_overview(sub: Subcontractor, *, show_costs: bool = False) -> dict:
    """Return linked contract scope items (ContractItem -> Activity/WBS), shared contract check, and assignment history."""
    state = getattr(sub, '_contract_state', None) or contract_state(sub)

    # Assignment history (redacting unavailable/ineligible contracts safely)
    assignments_qs = (
        SubcontractorContractAssignment.objects.filter(subcontractor=sub)
        .select_related('contract', 'assigned_by')
        .order_by('-effective_from', '-id')
    )
    assignments = []
    for row in assignments_qs:
        eligible = is_eligible_contract(row.contract, sub.project_id) if row.contract_id else False
        assignments.append({
            'id': row.id,
            'contract_id': str(row.contract_id) if eligible else None,
            'contract_number': row.contract.contract_number if eligible else None,
            'counterparty': row.contract.counterparty if eligible else None,
            'contract_status': row.contract.status if eligible else None,
            'contract_available': eligible,
            'effective_from': row.effective_from.isoformat() if row.effective_from else None,
            'effective_to': row.effective_to.isoformat() if row.effective_to else None,
            'is_current': row.effective_to is None,
            'change_reason': row.change_reason,
            'assigned_by_name': (
                row.assigned_by.get_full_name() or row.assigned_by.username
                if row.assigned_by_id and row.assigned_by
                else None
            ),
        })

    if state != 'linked' or not sub.contract_id:
        return {
            'contract_state': state,
            'shared_subcontractor_count': 0,
            'shared_subcontractors': [],
            'scope_items': [],
            'unlinked_scope_items_count': 0,
            'assignments': assignments,
        }

    shared_peers = list(
        Subcontractor.objects.filter(
            project_id=sub.project_id,
            contract_id=sub.contract_id,
            is_deleted=False,
        )
        .exclude(pk=sub.pk)
        .only('id', 'company_name', 'status')
        .order_by('company_name', 'id')
    )

    items_qs = (
        ContractItem.objects.filter(contract_id=sub.contract_id, is_deleted=False)
        .select_related('activity', 'activity__wbs', 'unit')
        .order_by('boq_code', 'id')
    )
    scope_items = []
    unlinked_count = 0
    for item in items_qs:
        act = item.activity
        same_project_activity = bool(act and not getattr(act, 'is_deleted', False) and str(act.project_id) == str(sub.project_id))
        needs_link = not same_project_activity
        if needs_link:
            unlinked_count += 1
        scope_items.append({
            'id': str(item.id),
            'boq_code': item.boq_code,
            'description': item.description,
            'quantity': format(item.quantity, 'f') if item.quantity is not None else None,
            'unit_name': getattr(item.unit, 'name', None) if item.unit_id else None,
            'unit_price': format(item.unit_price, 'f') if (show_costs and item.unit_price is not None) else None,
            'total_amount': format(item.total_amount, 'f') if show_costs else None,
            'activity_id': str(act.id) if same_project_activity else None,
            'activity_code': getattr(act, 'activity_code', None) if same_project_activity else None,
            'activity_name': getattr(act, 'activity_name', None) if same_project_activity else None,
            'wbs_code': getattr(getattr(act, 'wbs', None), 'wbs_code', None) if same_project_activity else None,
            'needs_activity_link': needs_link,
        })

    return {
        'contract_state': state,
        'shared_subcontractor_count': len(shared_peers),
        'shared_subcontractors': [
            {'id': str(p.id), 'company_name': p.company_name, 'status': p.status}
            for p in shared_peers
        ],
        'scope_items': scope_items,
        'unlinked_scope_items_count': unlinked_count,
        'assignments': assignments,
    }


def delete_dependency_summary(sub: Subcontractor) -> dict:
    """Return open dependencies before soft-deleting a subcontractor (M01)."""
    state = contract_state(sub)
    open_warnings = sub.warnings.filter(is_deleted=False, resolved=False).count()
    scores_count = sub.scores.filter(is_deleted=False).count()
    dossier_items_count = sub.dossier_items.filter(is_deleted=False).count()
    has_linked_contract = state == 'linked'
    return {
        'subcontractor_id': str(sub.id),
        'company_name': sub.company_name,
        'has_linked_contract': has_linked_contract,
        'contract_state': state,
        'open_warnings_count': open_warnings,
        'scores_count': scores_count,
        'dossier_items_count': dossier_items_count,
        'has_open_dependencies': bool(has_linked_contract or open_warnings > 0),
    }
