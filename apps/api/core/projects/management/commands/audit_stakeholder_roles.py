"""Dry-run audit of stakeholder role values and active D06 key collisions."""

import json
from collections import Counter, defaultdict

from django.core.management.base import BaseCommand

from projects.contractor_utils import CANONICAL_STAKEHOLDER_ROLES, normalize_role_key
from projects.models import Stakeholder, StakeholderStatus


class Command(BaseCommand):
    help = (
        'Dry-run audit of raw stakeholder roles, unrecognized legacy values, and '
        'potential active D06 identity collisions per project without modifying data.'
    )

    def add_arguments(self, parser):
        parser.add_argument(
            '--project-id',
            dest='project_id',
            default=None,
            help='Optional project UUID to limit the report.',
        )
        parser.add_argument(
            '--json',
            action='store_true',
            dest='as_json',
            help='Emit machine-readable JSON output.',
        )

    def handle(self, *args, **options):
        qs = Stakeholder.objects.filter(is_deleted=False)
        if options.get('project_id'):
            qs = qs.filter(project_id=options['project_id'])

        canonical_set = set(CANONICAL_STAKEHOLDER_ROLES)
        per_project_roles: dict[str, Counter] = defaultdict(Counter)
        unknown_roles: dict[str, list[dict]] = defaultdict(list)
        active_key_buckets: dict[tuple, list[str]] = defaultdict(list)

        # Select only pre-0029 columns so dry-run audit works safely on the 0028 schema before migration 0029.
        rows = (
            qs.order_by('project_id', 'pk')
            .values('pk', 'project_id', 'role', 'status', 'entity_type', 'normalized_identity_number')
            .iterator(chunk_size=500)
        )
        for row in rows:
            pid = str(row['project_id'])
            raw_role = (row['role'] or '').strip()
            target_role = normalize_role_key(raw_role)
            per_project_roles[pid][f'{row["status"]}:{raw_role or "<empty>"}->{target_role or "<empty>"}'] += 1

            if raw_role and target_role not in canonical_set:
                unknown_roles[pid].append({'id': str(row['pk']), 'raw_role': raw_role, 'normalized_role': target_role})

            if (
                row['status'] == StakeholderStatus.ACTIVE
                and row['entity_type']
                and row['normalized_identity_number']
            ):
                key = (pid, row['entity_type'], row['normalized_identity_number'], target_role)
                active_key_buckets[key].append(str(row['pk']))

        collisions = [
            {
                'project_id': key[0],
                'entity_type': key[1],
                'target_role': key[3],
                'stakeholder_ids': ids,
            }
            for key, ids in active_key_buckets.items()
            if len(ids) > 1
        ]

        report = {
            'total_non_deleted': qs.count(),
            'projects_scanned': len(per_project_roles),
            'role_distribution': {pid: dict(counter) for pid, counter in per_project_roles.items()},
            'unknown_legacy_roles': dict(unknown_roles),
            'active_key_collisions': collisions,
        }

        if options.get('as_json'):
            self.stdout.write(json.dumps(report, ensure_ascii=False, indent=2))
            return

        self.stdout.write(
            f"Stakeholder role audit: {report['total_non_deleted']} rows across "
            f"{report['projects_scanned']} project(s); {len(collisions)} active collision(s)."
        )
        for collision in collisions:
            self.stdout.write(
                self.style.WARNING(
                    f"  COLLISION project={collision['project_id']} role={collision['target_role']} "
                    f"ids={collision['stakeholder_ids']}"
                )
            )
