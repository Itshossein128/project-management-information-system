"""Shared subcontract eligibility, assignment, and read classification."""

from __future__ import annotations

import uuid

from django.db import transaction
from django.http import Http404
from django.utils import timezone, translation
from django.utils.translation import get_language

from common.cache_utils import invalidate_project_caches
from config.exceptions import CodedValidationError
from contracts.models import Contract, ContractType
from subcontractors.models import Subcontractor, SubcontractorContractAssignment
from subcontractors.services.xlsx_export import request_language

INVALID_CONTRACT_MESSAGES = {
    'fa': 'قرارداد انتخاب‌شده برای این پرونده قابل استفاده نیست.',
    'en': 'The selected contract cannot be used for this record.',
}


def invalid_contract_message(language: str | None = None) -> str:
    if language is None:
        language = get_language() or 'fa'
    lang = 'en' if str(language).lower().startswith('en') else 'fa'
    return INVALID_CONTRACT_MESSAGES[lang]


def is_eligible_contract(contract, project_id) -> bool:
    if contract is None or getattr(contract, 'is_deleted', True):
        return False
    if project_id is None or str(contract.project_id) != str(project_id):
        return False
    return contract.contract_type == ContractType.SUBCONTRACT


def contract_state(sub: Subcontractor) -> str:
    if not sub.contract_id:
        return 'unlinked'
    try:
        contract = sub.contract
    except Contract.DoesNotExist:
        return 'unavailable'
    if not is_eligible_contract(contract, sub.project_id):
        return 'unavailable'
    return 'linked'


def eligible_contract_options(project_id):
    return (
        Contract.objects.filter(
            project_id=project_id,
            is_deleted=False,
            contract_type=ContractType.SUBCONTRACT,
        )
        .order_by('contract_number', 'id')
        .only('id', 'contract_number', 'counterparty', 'status')
    )


def _invalid_contract():
    raise CodedValidationError(
        {'contract': invalid_contract_message()},
        code='invalid_subcontractor_contract',
    )


def parse_contract_id(raw) -> uuid.UUID:
    if raw is None:
        _invalid_contract()
    try:
        return uuid.UUID(str(raw))
    except (TypeError, ValueError, AttributeError):
        _invalid_contract()


def lock_eligible_contract(project_id, raw) -> Contract:
    contract_id = parse_contract_id(raw)
    contract = Contract.objects.select_for_update().filter(pk=contract_id).first()
    if not is_eligible_contract(contract, project_id):
        _invalid_contract()
    return contract


def _payload_dict(data) -> dict:
    if hasattr(data, 'copy'):
        copied = data.copy()
        if hasattr(copied, 'dict'):
            return copied.dict()
        return dict(copied.items()) if hasattr(copied, 'items') else dict(copied)
    return dict(data)


def apply_subcontractor_write(
    *,
    project_id,
    user,
    data,
    instance: Subcontractor | None = None,
    request=None,
) -> Subcontractor:
    """Validate fields, then lock and save. Invalid contracts leave every column unchanged."""
    from subcontractors.serializers import SubcontractorWriteSerializer

    payload = _payload_dict(data)
    contract_present = 'contract' in payload
    contract_raw = payload.pop('contract', None) if contract_present else None
    change_reason = str(payload.pop('change_reason', '') or '').strip()[:250]
    language = request_language(request)
    with translation.override(language):
        serializer = SubcontractorWriteSerializer(
            instance,
            data=payload,
            partial=instance is not None,
            context={'request': request},
        )
        serializer.is_valid(raise_exception=True)

        with transaction.atomic():
            locked = None
            previous_contract_id = None
            if instance is not None:
                locked = (
                    Subcontractor.objects.select_for_update()
                    .filter(pk=instance.pk, project_id=project_id, is_deleted=False)
                    .first()
                )
                if locked is None:
                    raise Http404
                previous_contract_id = locked.contract_id
                serializer.instance = locked
            extras = {'updated_by': user}
            if instance is None:
                extras['created_by'] = user
                extras['project_id'] = project_id
            next_contract = None
            if contract_present:
                if contract_raw is None:
                    extras['contract'] = None
                    next_contract = None
                else:
                    next_contract = lock_eligible_contract(project_id, contract_raw)
                    extras['contract'] = next_contract
            saved = serializer.save(**extras)

            # Maintain contract assignment history (D05) when the contract link changes.
            if contract_present:
                next_contract_id = next_contract.id if next_contract is not None else None
                if instance is None:
                    if next_contract is not None:
                        SubcontractorContractAssignment.objects.create(
                            project_id=project_id,
                            subcontractor=saved,
                            contract=next_contract,
                            change_reason=change_reason,
                            assigned_by=user,
                        )
                elif previous_contract_id != next_contract_id:
                    now = timezone.now()
                    SubcontractorContractAssignment.objects.filter(
                        subcontractor=saved,
                        effective_to__isnull=True,
                    ).update(effective_to=now)
                    if next_contract is not None:
                        SubcontractorContractAssignment.objects.create(
                            project_id=project_id,
                            subcontractor=saved,
                            contract=next_contract,
                            change_reason=change_reason,
                            assigned_by=user,
                        )

            transaction.on_commit(lambda: invalidate_project_caches(project_id))
            return saved
