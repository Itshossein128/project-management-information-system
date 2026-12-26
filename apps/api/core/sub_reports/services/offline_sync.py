"""Transactional receipts and v2 operation dispatch for targeted offline sync.

The dispatcher must also lock and validate its domain target before mutation.
This module alone is not an offline-sync endpoint or a workflow decision.
"""
from __future__ import annotations

import hashlib
import json
from datetime import date
from uuid import NAMESPACE_URL, UUID, uuid5

from django.core.exceptions import PermissionDenied, ValidationError
from django.core.serializers.json import DjangoJSONEncoder
from django.db import transaction
from django.utils import timezone

from field_reports.services.lifecycle_errors import get_lifecycle_msg
from master_data.models import ProjectMember
from permissions.project import member_has_codename
from permissions.role_services import record_access_change
from projects.models import Project
from sub_reports.models import OfflineOperationReceipt


def _canonical_sha256(payload) -> str:
    encoded = json.dumps(
        payload,
        sort_keys=True,
        separators=(',', ':'),
        ensure_ascii=False,
        allow_nan=False,
        cls=DjangoJSONEncoder,
    )
    return hashlib.sha256(encoded.encode('utf-8')).hexdigest()


def _fingerprint(operation: dict) -> str:
    """Canonical JSON includes the complete immutable operation envelope."""
    return _canonical_sha256(operation)


class InvalidIdempotencyKeyError(ValueError):
    """Raised when an online Idempotency-Key / X-Operation-Id header is malformed."""


def extract_idempotency_key(request) -> UUID | None:
    """Parse optional Idempotency-Key or X-Operation-Id UUID header from request."""
    raw = None
    has_header = False
    for header in ('HTTP_IDEMPOTENCY_KEY', 'HTTP_X_OPERATION_ID'):
        if header in request.META:
            has_header = True
            candidate = request.META.get(header)
            if candidate is not None and str(candidate).strip():
                raw = str(candidate).strip()
                break
    if not has_header:
        return None
    if not raw:
        raise InvalidIdempotencyKeyError('Idempotency key cannot be blank.')
    try:
        return UUID(raw)
    except (TypeError, ValueError) as exc:
        raise InvalidIdempotencyKeyError('Idempotency key must be a valid UUID.') from exc


_SECTION_KIND_ALIASES = {
    'activity': ('activity', 'activities'),
    'activities': ('activity', 'activities'),
    'labor': ('labor',),
    'machinery': ('machinery',),
    'material': ('material', 'materials'),
    'materials': ('material', 'materials'),
}


def _find_client_row_receipt(project_id, report_id, section_kind: str, client_id: str):
    """Prefer the original create receipt over later operations on the same row."""
    if not client_id:
        return None
    kind_candidates = _SECTION_KIND_ALIASES.get(section_kind, (section_kind,))
    receipts = OfflineOperationReceipt.objects.filter(
        project_id=project_id,
        outcome='success',
        result__target__report_id=str(report_id),
        result__target__kind__in=kind_candidates,
        result__target__client_id=str(client_id),
    ).order_by('created_at', 'pk')
    canonical = (
        receipts.filter(result__row_fingerprint__isnull=False)
        .exclude(result__row_fingerprint=None)
        .first()
    )
    # Legacy receipts without a create fingerprint establish that this client
    # ID was used, but cannot prove a different operation is a compatible retry.
    return canonical or receipts.first()


def _extract_server_row_id(data) -> str | None:
    if isinstance(data, dict) and data.get('id'):
        return str(data['id'])
    if isinstance(data, list) and len(data) == 1 and isinstance(data[0], dict) and data[0].get('id'):
        return str(data[0]['id'])
    return None


def _client_row_id(target, payload):
    return str(
        target.get('client_id') or target.get('client_row_id')
        or payload.get('client_row_id') or payload.get('client_id') or '',
    ).strip()


def _row_fingerprint(payload, client_id):
    if not client_id:
        return None
    return _canonical_sha256({
        field: value for field, value in payload.items() if field not in ('client_row_id', 'client_id')
    })


def _public_operation_result(result, request=None):
    body = {
        key: value for key, value in result.items()
        if key not in {'channel', 'row_fingerprint', 'operation_aliases'}
    }
    error = body.get('error', {})
    if request is not None and error.get('code') in {'derived_readonly', 'operation_id_reused'}:
        body['error'] = {**error, 'message': get_lifecycle_msg(error['code'], request)}
    return body


def _operation_record(project_id, actor_id, operation_id, channel):
    """Resolve actor-scoped operation aliases without adding duplicate receipts."""
    direct = OfflineOperationReceipt.objects.filter(
        project_id=project_id, actor_id=actor_id, operation_id=operation_id,
    ).first()
    records = [direct] if direct else list(OfflineOperationReceipt.objects.filter(
        project_id=project_id,
        result__operation_aliases__has_any_keys=[
            f'{actor_id}:{operation_id}:online', f'{actor_id}:{operation_id}:offline',
        ],
    )[:1])
    if not records:
        return None, None
    receipt = records[0]
    aliases = receipt.result.get('operation_aliases', {})
    key = f'{actor_id}:{operation_id}:{channel}'
    if key in aliases:
        return receipt, aliases[key]
    if direct is not None:
        return receipt, {
            'fingerprint': receipt.fingerprint,
            'result': receipt.result,
            'channel': receipt.result.get('channel') or ('online' if 'data' in receipt.result else 'offline'),
        }
    other = 'offline' if channel == 'online' else 'online'
    return receipt, aliases[f'{actor_id}:{operation_id}:{other}']


def _record_operation_alias(receipt, actor_id, operation_id, channel, fingerprint, result):
    if operation_id is None:
        return
    aliases = receipt.result.setdefault('operation_aliases', {})
    aliases[f'{actor_id}:{operation_id}:{channel}'] = {
        'fingerprint': fingerprint,
        'channel': channel,
        'result': result,
    }
    receipt.save(update_fields=['result'])


def _matches_client_row(receipt, report_id, kind, client_id, row_fingerprint):
    target = receipt.result.get('target', {})
    return (
        client_id and target.get('client_id') == client_id
        and target.get('report_id') == str(report_id)
        and target.get('kind') in _SECTION_KIND_ALIASES.get(kind, (kind,))
        and receipt.result.get('row_fingerprint') == row_fingerprint
    )


def _online_row_data(receipt, report, section_kind, render_replay):
    if 'data' in receipt.result:
        return receipt.result['data']
    kind = _SECTION_KIND_ALIASES.get(section_kind, (section_kind,))[0]
    target = receipt.result.get('target', {})
    row = getattr(report, _SECTION_RELATED[kind]).filter(pk=target.get('server_id')).first()
    return render_replay(row) if row is not None else None


@transaction.atomic
def apply_online_idempotency(*, request, report, section_kind, raw_payload, mutate, render_replay):
    from rest_framework.response import Response

    def error(code, status):
        return Response({'error': {'code': code, 'message': get_lifecycle_msg(code, request)}}, status=status)

    def replay(data):
        return Response(data, status=200, headers={'X-Idempotent-Replay': 'true'})

    try:
        operation_id = extract_idempotency_key(request)
    except InvalidIdempotencyKeyError:
        return error('invalid_idempotency_key', 400)

    client_id = _client_row_id({}, raw_payload) if isinstance(raw_payload, dict) else ''
    if operation_id is None and not client_id:
        return mutate()

    # Unit section views already hold the project and unit locks in that order.
    fingerprint = _canonical_sha256({
        'kind': 'online_section_create', 'report_id': str(report.id),
        'unit': report.unit, 'section': section_kind, 'payload': raw_payload,
    })
    row_hash = _row_fingerprint(raw_payload, client_id)
    receipt, record = (None, None)
    if operation_id is not None:
        receipt, record = _operation_record(report.project_id, request.user.pk, operation_id, 'online')
    if record is not None:
        if record['channel'] == 'online':
            if record['fingerprint'] != fingerprint:
                return error('operation_id_reused', 409)
            return replay(record['result']['data'])
        if not _matches_client_row(receipt, report.pk, section_kind, client_id, row_hash):
            return error('operation_id_reused', 409)

    if receipt is None and client_id:
        receipt = _find_client_row_receipt(report.project_id, report.id, section_kind, client_id)
    if receipt is not None:
        if receipt.result.get('row_fingerprint') != row_hash:
            return error('operation_id_reused', 409)
        data = _online_row_data(receipt, report, section_kind, render_replay)
        if data is None:
            return error('operation_id_reused', 409)
        _record_operation_alias(receipt, request.user.pk, operation_id, 'online', fingerprint, {
            'data': data,
            'outcome': 'success',
            'target': receipt.result.get('target'),
        })
        return replay(data)

    response = mutate()
    if getattr(response, 'status_code', None) in (200, 201):
        effective_op_id = operation_id or uuid5(
            NAMESPACE_URL, f'client-row:{report.project_id}:{report.id}:{section_kind}:{client_id}',
        )
        OfflineOperationReceipt.objects.create(
            project_id=report.project_id, actor=request.user, operation_id=effective_op_id,
            fingerprint=fingerprint, outcome='success',
            result={
                'channel': 'online', 'outcome': 'success', 'data': response.data,
                'status_code': response.status_code, 'row_fingerprint': row_hash,
                'target': {
                    'report_id': str(report.id), 'kind': section_kind,
                    'client_id': client_id or None, 'server_id': _extract_server_row_id(response.data),
                },
            },
        )
    return response


@transaction.atomic
def apply_idempotent_operation(*, project, actor, operation, mutate, request=None, report_id=None):
    """Run a scoped operation once, retaining aliases on its canonical receipt."""
    project = Project.objects.select_for_update().get(pk=project.pk)
    list(ProjectMember.objects.select_for_update().filter(project=project, user=actor))
    from permissions.project import active_member_has_unit_permission

    scope = operation.get('scope') if isinstance(operation, dict) else None
    op_unit = scope.get('unit') if isinstance(scope, dict) else None
    if op_unit:
        if not active_member_has_unit_permission(actor, project.id, op_unit, mode='edit'):
            raise PermissionDenied('Current project edit permission is required')
    elif not member_has_codename(actor, project.id, 'edit_reports'):
        raise PermissionDenied('Current project edit permission is required')

    def reused():
        return _error_result(operation, 'operation_id_reused', message=get_lifecycle_msg('operation_id_reused', request))

    operation_id = UUID(str(operation['operation_id']))
    fingerprint = _fingerprint(operation)
    target = operation.get('target') or {}
    payload = operation.get('payload') or {}
    client_id = (
        _client_row_id(target, payload)
        if operation.get('action') == 'create' and isinstance(payload, dict) else ''
    )
    row_hash = _row_fingerprint(payload, client_id)
    receipt, record = _operation_record(project.pk, actor.pk, operation_id, 'offline')
    if record is not None:
        if record['channel'] == 'offline':
            return _public_operation_result(record['result'], request) if record['fingerprint'] == fingerprint else reused()
        if not _matches_client_row(receipt, report_id, target.get('kind'), client_id, row_hash):
            return reused()

    with transaction.atomic():
        result = mutate()
        if result.get('outcome') != 'success':
            transaction.set_rollback(True)
    canonical_id = result.pop('_canonical_receipt_id', None)
    if canonical_id:
        canonical = OfflineOperationReceipt.objects.get(pk=canonical_id, project=project)
        _record_operation_alias(canonical, actor.pk, operation_id, 'offline', fingerprint, result)
    elif record is not None:
        # A cross-transport replay can encounter a newly locked or deleted target.
        # Return the current conflict without creating a second canonical record.
        return result
    elif result.get('outcome') in {'success', 'validation_error', 'conflict'}:
        OfflineOperationReceipt.objects.create(
            project=project, actor=actor, operation_id=operation_id,
            fingerprint=fingerprint, outcome=result['outcome'],
            result={**result, 'channel': 'offline', 'row_fingerprint': row_hash},
        )
    return result


@transaction.atomic
def match_or_create_unit_draft(*, project, actor, unit, report_date, header_payload=None):
    """Scoped unit report create-or-match service (Feature 037, US1).

    Validates header atomically, respects current report, and returns conflict on divergence.
    """
    from common.reporting_units import is_canonical_unit
    from sub_reports.models import DisciplineSubReport, SubReportStatus
    from sub_reports.unit_report_services import (
        UNIT_TO_LEGACY_DISCIPLINE,
        _record_event,
        current_report_queryset,
        open_unit_report,
    )
    from sub_reports.models import UnitReportEventType
    import uuid

    if not is_canonical_unit(unit):
        return {
            'outcome': 'validation_error',
            'error': {'code': 'invalid_specialty_unit', 'message': 'واحد تخصصی نامعتبر است'},
        }

    header_payload = header_payload or {}

    existing = (
        current_report_queryset(project.id, unit, report_date)
        .select_for_update()
        .first()
    )

    if existing is not None:
        if existing.status == SubReportStatus.APPROVED:
            return {
                'outcome': 'conflict',
                'error': {
                    'code': 'conflict_report_approved',
                    'message': 'گزارش تأیید شده است و قابل ویرایش نیست',
                },
            }

        # Check for divergence between local header payload and server state
        divergent = False
        for key in ('form_code', 'weather_condition', 'site_status'):
            if key in header_payload and header_payload[key] is not None:
                val = getattr(existing, key, None)
                if val != header_payload[key]:
                    divergent = True
                    break

        if divergent:
            return {
                'outcome': 'conflict',
                'error': {
                    'code': 'draft_divergence_conflict',
                    'message': 'پیش‌نویس سرور با داده‌های محلی متفاوت است',
                },
            }

        return {
            'outcome': 'success',
            'report_id': str(existing.id),
            'created': False,
            'status': existing.status,
            'revision': str(existing.sync_revision),
        }

    # No existing report, create a new draft
    report, created = open_unit_report(project=project, unit=unit, report_date=report_date, user=actor)
    update_fields = []
    if 'form_code' in header_payload and header_payload['form_code']:
        report.form_code = header_payload['form_code']
        update_fields.append('form_code')
    if 'weather_condition' in header_payload and header_payload['weather_condition']:
        report.weather_condition = header_payload['weather_condition']
        update_fields.append('weather_condition')
    if 'site_status' in header_payload and header_payload['site_status']:
        report.site_status = header_payload['site_status']
        update_fields.append('site_status')

    if update_fields:
        report.save(update_fields=update_fields)

    return {
        'outcome': 'success',
        'report_id': str(report.id),
        'created': created,
        'status': report.status,
        'revision': str(report.sync_revision),
    }


def _as_date(value):
    if isinstance(value, date):
        return value
    return date.fromisoformat(str(value))


def _operation_result(operation, outcome, **extra):
    body = {'operation_id': str(operation.get('operation_id')), 'outcome': outcome}
    body.update(extra)
    return body


def _error_result(operation, code, field=None, message=None):
    error = {'code': code}
    if field:
        error['field'] = field
    if message:
        error['message'] = message
    return _operation_result(operation, 'validation_error', error=error)


def _section_error(operation, exc):
    item = exc.errors[0] if getattr(exc, 'errors', None) else {}
    target = operation.get('target') or {}
    result = _error_result(
        operation,
        item.get('code') or 'invalid_row_payload',
        field=item.get('field'),
        message=str(item.get('message') or ''),
    )
    result['target'] = {
        'client_id': target.get('client_id'),
        'server_id': target.get('server_id'),
    }
    return result


def _allows_failed_predecessor(operation, dependency_id, recorded):
    return (
        str(operation.get('supersedes_operation_id') or '') == str(dependency_id)
        and (recorded or {}).get('outcome') == 'validation_error'
    )


def _receipt_result(operation_id, project, actor):
    _, record = _operation_record(project.pk, actor.pk, operation_id, 'offline')
    return record['result'] if record is not None else None


def dispatch_operations(*, project, actor, body, request=None):
    """Run each operation in its own transaction and return the v2 envelope."""
    from permissions.project import active_member_has_any_unit_permission, active_member_has_unit_permission

    if not active_member_has_any_unit_permission(actor, project.id, mode='edit'):
        record_access_change(
            actor=actor,
            project=project,
            subject_user=actor,
            role=None,
            action='offline_sync_permission_denied',
            before={'reason': 'edit_reports', 'endpoint': 'sync_operations_v2'},
            after={},
        )
        raise PermissionDenied('Current project edit permission is required')
    operations = body.get('operations') if isinstance(body, dict) else None
    if not isinstance(operations, list) or body.get('contract_version') != 2:
        return {'contract_version': 2, 'synced_ids': [], 'results': []}

    pending = {}
    pending_fingerprints = {}
    results = []
    duplicate_conflicts = []
    for operation in operations:
        if not isinstance(operation, dict):
            results.append(_error_result({}, 'malformed_operation'))
            continue
        try:
            operation_id = UUID(str(operation.get('operation_id')))
        except (TypeError, ValueError, AttributeError):
            results.append(_error_result(operation, 'malformed_operation'))
            continue
        fp = _fingerprint(operation)
        if operation_id in pending:
            if fp != pending_fingerprints[operation_id]:
                duplicate_conflicts.append(
                    _error_result(
                        operation,
                        'operation_id_reused',
                        message=get_lifecycle_msg('operation_id_reused', request),
                    )
                )
            continue
        pending[operation_id] = operation
        pending_fingerprints[operation_id] = fp

    completed = {}
    while pending:
        progressed = False
        for operation_id, operation in list(pending.items()):
            dependency_state = _dependency_state(operation, pending, completed, project, actor)
            if dependency_state == 'waiting':
                continue
            if dependency_state == 'blocked':
                completed[operation_id] = _error_result(operation, 'blocked_dependency')
                _store_terminal(project, actor, operation, completed[operation_id])
            else:
                completed[operation_id] = apply_idempotent_operation(
                    project=project, actor=actor, operation=operation,
                    mutate=lambda operation=operation: _execute_operation(
                        project, actor, operation, completed, request=request,
                    ),
                    request=request,
                    report_id=_resolve_report_id(operation, completed),
                )
            pending.pop(operation_id)
            progressed = True
        if not progressed:
            for operation_id, operation in list(pending.items()):
                completed[operation_id] = _error_result(operation, 'blocked_dependency')
                _store_terminal(project, actor, operation, completed[operation_id])
                pending.pop(operation_id)

    ordered = []
    synced_ids = []
    seen_operation_ids = set()
    can_view_report = member_has_codename(actor, project.id, 'view_reports')
    for operation in operations:
        if not isinstance(operation, dict):
            continue
        try:
            operation_id = UUID(str(operation.get('operation_id')))
        except (TypeError, ValueError):
            continue
        if operation_id in seen_operation_ids:
            continue
        seen_operation_ids.add(operation_id)
        result = completed.get(operation_id)
        if result is None:
            continue
        public_result = _public_operation_result(result)
        public_result.pop('transfer_context', None)
        op_scope = operation.get('scope') if isinstance(operation, dict) else None
        op_unit = op_scope.get('unit') if isinstance(op_scope, dict) else None
        can_view_op = can_view_report or (
            bool(op_unit) and active_member_has_unit_permission(actor, project.id, op_unit, mode='view')
        )
        if not can_view_op and result.get('error', {}).get('code') == 'conflict_report_approved':
            target = public_result.get('target')
            if target:
                public_result['target'] = {key: value for key, value in target.items() if key != 'values'}
        ordered.append(public_result)
        if result.get('outcome') == 'success':
            synced_ids.append(str(operation_id))
    return {'contract_version': 2, 'synced_ids': synced_ids, 'results': results + ordered + duplicate_conflicts}


def _store_terminal(project, actor, operation, result):
    """Record a deterministic non-success that never ran a mutation."""
    if result.get('outcome') not in {'validation_error', 'conflict'}:
        return
    operation_id = UUID(str(operation['operation_id']))
    with transaction.atomic():
        Project.objects.select_for_update().get(pk=project.pk)
        _, record = _operation_record(project.pk, actor.pk, operation_id, 'offline')
        if record is None:
            OfflineOperationReceipt.objects.create(
                project=project, actor=actor, operation_id=operation_id,
                fingerprint=_fingerprint(operation), outcome=result['outcome'], result=result,
            )


def _dependency_state(operation, pending, completed, project, actor):
    depends_on = operation.get('depends_on') or []
    if not isinstance(depends_on, list):
        return 'blocked'
    for raw_id in depends_on:
        try:
            dependency_id = UUID(str(raw_id))
        except (TypeError, ValueError):
            return 'blocked'
        if dependency_id in completed:
            recorded = completed[dependency_id]
            if recorded.get('outcome') != 'success' and not _allows_failed_predecessor(operation, dependency_id, recorded):
                return 'blocked'
            continue
        if dependency_id in pending:
            return 'waiting'
        recorded = _receipt_result(dependency_id, project, actor)
        if recorded is None:
            return 'blocked'
        if recorded.get('outcome') != 'success' and not _allows_failed_predecessor(operation, dependency_id, recorded):
            return 'blocked'
        completed[dependency_id] = recorded
    return 'ready'


def _resolve_report_id(operation, completed):
    scope = operation.get('scope') or {}
    if scope.get('report_id'):
        return scope['report_id']
    local_report_id = operation.get('local_report_id')
    for result in completed.values():
        if result.get('outcome') == 'success' and result.get('local_report_id') == local_report_id:
            target = result.get('target') or {}
            if target.get('report_id'):
                return target['report_id']
    return None


def _resolve_row_dependency(operation, completed, report):
    """Resolve a local row through an explicitly named, scoped receipt."""
    target = operation.get('target') or {}
    client_id = target.get('client_id')
    if not client_id or operation.get('action') not in {'update', 'delete'}:
        return operation, target
    # Only a predecessor for this report, local row and section can supply the
    # mapping and revision. Keep the original operation intact for its receipt.
    for dependency in reversed(operation.get('depends_on') or []):
        try:
            result = completed.get(UUID(str(dependency)))
        except (TypeError, ValueError):
            continue
        previous = (result or {}).get('target') or {}
        if ((result or {}).get('outcome') != 'success'
                or (result or {}).get('local_report_id') != operation.get('local_report_id')
                or previous.get('client_id') != client_id
                or previous.get('kind') != target.get('kind')
                or str(previous.get('report_id')) != str(report.id)):
            continue
        resolved = dict(target)
        if not resolved.get('server_id') or resolved['server_id'] == client_id:
            resolved['server_id'] = previous.get('server_id')
        if str(resolved.get('server_id')) != str(previous.get('server_id')):
            return operation, target
        effective = dict(operation)
        if not effective.get('base_revision'):
            effective['base_revision'] = previous.get('revision')
        return effective, resolved
    return operation, target


def _load_project_report(project, report_id):
    from sub_reports.models import DisciplineSubReport

    if not report_id:
        return None
    try:
        report_uuid = UUID(str(report_id))
    except (TypeError, ValueError):
        return None
    return (
        DisciplineSubReport.objects.select_for_update()
        .filter(pk=report_uuid, project=project, is_deleted=False)
        .first()
    )


def _execute_operation(project, actor, operation, completed, *, request=None):
    action = operation.get('action')
    scope = operation.get('scope') or {}
    target = operation.get('target') or {}
    payload = operation.get('payload')
    if payload is None:
        payload = {}
    if scope.get('kind') == 'project_metadata':
        return _error_result(
            operation, 'derived_readonly', message=get_lifecycle_msg('derived_readonly', request),
        )
    if action == 'create_report':
        matched = match_or_create_unit_draft(
            project=project,
            actor=actor,
            unit=scope.get('unit'),
            report_date=_as_date(scope.get('report_date')),
            header_payload=payload,
        )
        if matched.get('outcome') != 'success':
            body = _operation_result(operation, matched.get('outcome') or 'validation_error')
            if matched.get('error'):
                body['error'] = matched['error']
            if matched.get('outcome') == 'conflict':
                body['status'] = 'sync_conflict'
            return body
        return _operation_result(
            operation, 'success', local_report_id=operation.get('local_report_id'),
            target={
                'client_id': None,
                'server_id': matched['report_id'],
                'report_id': matched['report_id'],
                'revision': matched['revision'],
            },
        )
    report = _load_project_report(project, _resolve_report_id(operation, completed))
    if report is None:
        return _error_result(operation, 'report_not_in_project')
    if action == 'correct_transfer':
        return _correction_transfer(operation, report, actor, request=request)
    locked = _guard_locked_report(operation, report, actor)
    if locked is not None:
        return locked
    kind = target.get('kind')
    if not isinstance(payload, dict):
        return _error_result(operation, 'snapshot_replacement_forbidden')
    if action == 'update' and kind == 'header':
        return _update_header(operation, report, payload)
    if kind in _SECTION_RELATED and action in {'create', 'update', 'delete'}:
        effective, resolved_target = _resolve_row_dependency(operation, completed, report)
        return _mutate_section_row(effective, report, payload, resolved_target, action, kind, request=request)
    return _error_result(operation, 'unsupported_target')


def _guard_locked_report(operation, report, actor):
    """Re-check the locked parent. A sync write never approves or retargets it."""
    if not report.is_current or report.is_deleted:
        return _operation_result(
            operation, 'conflict', status='sync_conflict',
            error={'code': 'non_current_report', 'message': 'نسخه هدف جاری نیست'},
        )
    if report.status == 'approved':
        return _operation_result(
            operation, 'conflict', status='sync_conflict',
            target=_approved_conflict_target(operation, report, actor),
            error={'code': 'conflict_report_approved', 'message': 'گزارش تأیید شده است و قابل ویرایش نیست'},
        )
    if report.status not in {'draft', 'rejected'}:
        return _operation_result(
            operation, 'conflict', status='sync_conflict',
            error={'code': 'report_not_editable', 'message': 'وضعیت گزارش اجازه ویرایش نمی‌دهد'},
        )
    return None


def _approved_conflict_target(operation, report, actor):
    target = operation.get('target')
    target = target if isinstance(target, dict) else {}
    kind = target.get('kind')
    kind = kind if isinstance(kind, str) else None
    snapshot = {
        'report_id': str(report.pk), 'report_version': report.version_number,
        'report_status': report.status, 'kind': kind,
    }
    from permissions.project import active_member_has_unit_permission

    if not active_member_has_unit_permission(actor, report.project_id, report.unit, mode='view'):
        return snapshot

    if kind == 'header':
        values = {
            'notes': report.general_notes,
            'form_code': report.form_code,
            'weather_condition': report.weather_condition,
            'site_status': report.site_status,
        }
    elif isinstance(kind, str) and kind in _SECTION_RELATED:
        row = _section_row(report, kind, target)
        if row is not None:
            values = {
                field.name: getattr(row, field.attname)
                for field in _editable_scalar_fields(row).values()
            }
            if hasattr(row, 'execution_location_ref_id'):
                values['execution_location_ref'] = (
                    str(row.execution_location_ref_id) if row.execution_location_ref_id else None
                )
        else:
            values = None
    else:
        values = None
    snapshot['values'] = json.loads(json.dumps(values, cls=DjangoJSONEncoder))
    return snapshot


def _correction_transfer(operation, report, actor, *, request=None):
    """Official correction only. Replay returns the same destination version."""
    from sub_reports.unit_report_services import UnitReportError, correct_unit_report

    if report.status != 'approved':
        return _correction_destination_unavailable(operation)
    payload = operation.get('payload') or {}
    if not isinstance(payload, dict):
        return _error_result(operation, 'malformed_operation')
    reason = payload.get('reason') or ''
    source = payload.get('source_operation')
    target = {}
    original_row = None
    if source is not None:
        if not isinstance(source, dict):
            return _error_result(operation, 'invalid_transfer_source')
        scope = source.get('scope') or {}
        target = source.get('target') or {}
        if not isinstance(scope, dict) or not isinstance(target, dict):
            return _error_result(operation, 'invalid_transfer_source')
        action = source.get('action')
        kind = target.get('kind')
        if not isinstance(kind, str) or not isinstance(action, str):
            return _error_result(operation, 'invalid_transfer_source')
        try:
            source_id = UUID(str(source.get('operation_id')))
        except (ValueError, TypeError):
            return _error_result(operation, 'invalid_transfer_source')
        receipt = OfflineOperationReceipt.objects.filter(
            project=report.project, actor=actor, operation_id=source_id, outcome='conflict',
        ).first()
        if (receipt is None or receipt.result.get('error', {}).get('code') != 'conflict_report_approved'
                or receipt.fingerprint != _fingerprint(source)
                or source.get('local_report_id') != operation.get('local_report_id')
                or scope.get('kind') != 'unit' or scope.get('unit') != report.unit
                or scope.get('report_id') != str(report.pk)
                or not isinstance(source.get('payload'), dict)):
            return _error_result(operation, 'invalid_transfer_source')
        previous_transfers = OfflineOperationReceipt.objects.filter(
            project=report.project, actor=actor, outcome='success',
            result__target__supersedes=str(report.pk), result__transfer_context__isnull=False,
        )
        applied = previous_transfers.filter(result__transfer_context__source_id=str(source_id)).first()
        if applied:
            return dict(
                {key: value for key, value in applied.result.items() if key not in {'transfer_context', 'channel', 'row_fingerprint', 'operation_aliases'}},
                operation_id=str(operation['operation_id']),
            )
        if kind != 'header' or action != 'update':
            if kind not in _SECTION_RELATED or action not in {'create', 'update', 'delete'}:
                return _error_result(operation, 'unsupported_target')
            if action != 'create':
                original_row = _section_row(report, kind, target)
                if original_row is None:
                    return _error_result(operation, 'target_not_found')
                conflict = _revision_conflict(source, original_row.sync_revision)
                if conflict:
                    return {**conflict, 'operation_id': str(operation['operation_id'])}
    if report.is_current:
        cloned_rows = {}
        try:
            destination = correct_unit_report(report, user=actor, enforce_permission=True, cloned_rows=cloned_rows)
        except UnitReportError as exc:
            return _error_result(operation, getattr(exc, 'code', None) or 'invalid_unit_report_transition', message=str(exc))
        context = {'rows': cloned_rows, 'header_revision': str(destination.sync_revision)}
    else:
        saved = previous_transfers.order_by('-created_at', '-id').first() if source is not None else None
        if saved is None:
            return _correction_destination_unavailable(operation)
        destination = _load_project_report(report.project, saved.result['target']['report_id'])
        if (destination is None or destination.supersedes_id != report.pk
                or not destination.is_current or destination.status != 'draft'):
            return _correction_destination_unavailable(operation)
        context = saved.result['transfer_context']

    if source is not None:
        context['source_id'] = str(source_id)
        if kind == 'header':
            transferred = _update_header(
                {**operation, 'base_revision': context['header_revision']}, destination, source['payload'],
            )
            context['header_revision'] = str(destination.sync_revision)
        else:
            base_revision = None
            if original_row is not None:
                original_id = str(original_row.pk)
                clone = context['rows'].get(original_id)
                if clone is None:
                    return _correction_destination_unavailable(operation)
                target = {**target, 'server_id': clone['id']}
                base_revision = clone['revision']
            transferred = _mutate_section_row(
                {**operation, 'base_revision': base_revision}, destination, source['payload'], target, action, kind,
                request=request,
            )
            if transferred['outcome'] == 'success' and original_row is not None:
                context['rows'][original_id]['revision'] = transferred['target']['revision']
        if transferred['outcome'] != 'success':
            return transferred

    result = _operation_result(
        operation, 'success', local_report_id=operation.get('local_report_id'),
        target={
            'report_id': str(destination.id),
            'server_id': str(destination.id),
            'revision': str(destination.sync_revision),
            'lineage_id': str(destination.lineage_id),
            'supersedes': str(report.id),
            'reason': reason,
        },
    )
    if source is not None:
        result['transfer_context'] = context
    return result


def _correction_destination_unavailable(operation):
    return _operation_result(
        operation, 'conflict', status='sync_conflict',
        error={'code': 'conflict_report_approved', 'message': 'نسخه اصلاحی قابل ویرایش در دسترس نیست'},
    )


def _revision_conflict(operation, current):
    base = operation.get('base_revision')
    if base and str(base) != str(current):
        return _operation_result(
            operation, 'conflict', status='sync_conflict',
            error={'code': 'stale_target_revision', 'message': 'نسخه هدف تغییر کرده است'},
        )
    return None


def _update_header(operation, report, payload, *, check_revision=True):
    conflict = _revision_conflict(operation, report.sync_revision) if check_revision else None
    if conflict:
        return conflict
    fields = []
    for key in ('form_code', 'weather_condition', 'site_status'):
        if key in payload and payload[key] is not None:
            try:
                value = report._meta.get_field(key).clean(payload[key], report)
            except ValidationError:
                return _error_result(operation, 'invalid_row_payload', field=key)
            setattr(report, key, value)
            fields.append(key)
    if 'notes' in payload:
        if not isinstance(payload['notes'], str):
            return _error_result(operation, 'invalid_row_payload', field='notes')
        report.general_notes = payload['notes']
        fields.append('general_notes')
    if not fields:
        return _error_result(operation, 'unsupported_target')
    report.save(update_fields=fields)
    return _operation_result(
        operation, 'success', local_report_id=operation.get('local_report_id'),
        target={'report_id': str(report.id), 'server_id': str(report.id), 'revision': str(report.sync_revision)},
    )


_SECTION_RELATED = {
    'activity': 'activities',
    'labor': 'labor_entries',
    'material': 'material_entries',
    'materials': 'material_entries',
    'machinery': 'machinery_rows',
    'concrete': 'concrete_entries',
    'general': 'general_activities',
    'general_activity': 'general_activities',
    'issue': 'issues',
    'visit': 'visits',
    'incident': 'hse_incidents',
    'hse': 'hse_incidents',
    'note': 'notes',
}

_NARRATIVE_KIND = {
    'general': 'general_activity',
    'general_activity': 'general_activity',
    'issue': 'issue',
    'visit': 'visit',
    'incident': 'hse',
    'hse': 'hse',
    'note': 'note',
}

_SECTION_VALIDATORS = {
    'activity': 'validate_activity_rows',
    'labor': 'validate_labor_rows',
    'material': 'validate_material_rows',
    'materials': 'validate_material_rows',
    'machinery': 'validate_machinery_rows',
    'concrete': 'validate_concrete_rows',
}

_SECTION_UPDATERS = {
    'activity': 'update_activity_row',
    'labor': 'update_labor_row',
    'material': 'update_material_row',
    'materials': 'update_material_row',
    'machinery': 'update_machinery_row',
}


def _saved_rows(result):
    if isinstance(result, list):
        return result
    return [result]


def _section_row(report, kind, target):
    server_id = target.get('server_id')
    if not server_id:
        return None
    try:
        row_id = UUID(str(server_id))
    except (TypeError, ValueError):
        return None
    related = getattr(report, _SECTION_RELATED[kind])
    return related.select_for_update().filter(pk=row_id, is_deleted=False).first()


def _success_row(operation, report, row, target):
    from sub_reports.models import DisciplineSubReportActivity
    from sub_reports.serializers import UnitReportActivitySectionSerializer

    extra = {}
    if isinstance(row, DisciplineSubReportActivity) and not getattr(row, 'is_deleted', False):
        serialized = UnitReportActivitySectionSerializer(row, context={'report': report}).data
        extra['location'] = {
            'execution_location_ref': serialized.get('execution_location_ref'),
            'execution_location_name': serialized.get('execution_location_name'),
            'execution_location_code': serialized.get('execution_location_code'),
            'execution_location_path': serialized.get('execution_location_path'),
            'execution_location_grid_axis': serialized.get('execution_location_grid_axis'),
            'execution_location_elevation': serialized.get('execution_location_elevation'),
            'execution_location_is_active': serialized.get('execution_location_is_active'),
            'parcel': serialized.get('parcel'),
            'block': serialized.get('block'),
            'floor': serialized.get('floor'),
            'zone': serialized.get('zone'),
            'location_detail': serialized.get('location_detail'),
        }
        extra['measurement_readiness'] = {
            'measurement_readiness_status': serialized.get('measurement_readiness_status'),
            'measurement_readiness_label': serialized.get('measurement_readiness_label'),
            'next_action': serialized.get('next_action'),
            'next_action_code': serialized.get('next_action_code'),
            'next_action_owner': serialized.get('next_action_owner'),
            'approval_blockers': serialized.get('approval_blockers'),
        }
    return _operation_result(
        operation, 'success', local_report_id=operation.get('local_report_id'),
        target={
            'client_id': target.get('client_id'),
            'kind': target.get('kind'),
            'server_id': str(row.id),
            'report_id': str(report.id),
            'revision': str(getattr(row, 'sync_revision', '')),
        },
        **extra,
    )


def _editable_scalar_fields(row):
    return {
        field.name: field for field in row._meta.concrete_fields
        if field.editable and not field.primary_key and not field.is_relation
        and field.name not in {'is_deleted', 'deleted_at'}
    }


def _mutate_section_row(operation, report, payload, target, action, kind, *, request=None):
    from sub_reports.services import section_validation
    from sub_reports.services.section_validation import SectionContractError

    if action == 'delete':
        row = _section_row(report, kind, target)
        if row is None:
            return _error_result(operation, 'target_not_found')
        conflict = _revision_conflict(operation, getattr(row, 'sync_revision', None))
        if conflict:
            return conflict
        row.is_deleted = True
        row.deleted_at = timezone.now()
        row.save(update_fields=['is_deleted', 'deleted_at'])
        return _success_row(operation, report, row, target)

    if action == 'update':
        row = _section_row(report, kind, target)
        if row is None:
            return _error_result(operation, 'target_not_found')
        conflict = _revision_conflict(operation, getattr(row, 'sync_revision', None))
        if conflict:
            return conflict
        updater_name = _SECTION_UPDATERS.get(kind)
        try:
            if updater_name:
                updated = getattr(section_validation, updater_name)(
                    report, row, payload, context={'request': request},
                )
            else:
                editable = _editable_scalar_fields(row)
                for key, value in payload.items():
                    field = editable.get(key)
                    if field is None:
                        return _error_result(operation, 'unsupported_target', field=key)
                    try:
                        setattr(row, key, field.clean(value, row))
                    except ValidationError:
                        return _error_result(operation, 'invalid_row_payload', field=key)
                row.save()
                updated = row
        except SectionContractError as exc:
            return _section_error(operation, exc)
        return _success_row(operation, report, updated, target)

    if action == 'create':
        client_id = _client_row_id(target, payload)
        if client_id:
            target = {**target, 'client_id': client_id}
            receipt = _find_client_row_receipt(report.project_id, report.id, kind, client_id)
            if receipt is not None:
                if receipt.result.get('row_fingerprint') != _row_fingerprint(payload, client_id):
                    return _error_result(
                        operation, 'operation_id_reused', message=get_lifecycle_msg('operation_id_reused', request),
                    )
                previous = receipt.result.get('target') or {}
                row = getattr(report, _SECTION_RELATED[kind]).filter(
                    pk=previous.get('server_id'), is_deleted=False,
                ).first()
                if row is None:
                    return _error_result(operation, 'target_not_found')
                return {
                    **_success_row(operation, report, row, target),
                    '_canonical_receipt_id': receipt.pk,
                }

    try:
        if kind in _NARRATIVE_KIND:
            narrative_payload = {**payload, 'kind': _NARRATIVE_KIND[kind]}
            saved = section_validation.validate_narrative_rows(report, [narrative_payload])
        else:
            saved = _saved_rows(
                getattr(section_validation, _SECTION_VALIDATORS[kind])(
                    report, [payload], context={'request': request},
                )
            )
    except SectionContractError as exc:
        return _section_error(operation, exc)
    if not saved:
        return _error_result(operation, 'invalid_row_payload')
    return _success_row(operation, report, saved[0], target)

