import logging
import re

from django.db import migrations, models

logger = logging.getLogger(__name__)

_DIGITS = str.maketrans('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789')
_LETTERS = str.maketrans('يكةأإ\u06c0', 'یکهااه')

_CANONICAL_ROLE_ALIASES = {
    'owner': 'owner',
    'کارفرما': 'owner',
    'consultant': 'consultant',
    'مشاور': 'consultant',
    'contractor': 'contractor',
    'پیمانکار': 'contractor',
    'subcontractor': 'subcontractor',
    'پیمانکار فرعی': 'subcontractor',
    'پیمانکارفرعی': 'subcontractor',
    'supplier': 'supplier',
    'تامین کننده': 'supplier',
    'تامینکننده': 'supplier',
    'designer': 'designer',
    'طراح': 'designer',
    'supervisor': 'supervisor',
    'ناظر': 'supervisor',
    'permitting_authority': 'permitting_authority',
    'permitting authority': 'permitting_authority',
    'مرجع مجوز': 'permitting_authority',
    'community_representative': 'community_representative',
    'community representative': 'community_representative',
    'نماینده جامعه محلی': 'community_representative',
    'other': 'other',
    'سایر': 'other',
}


def _normalize_text(value):
    text = (value or '').translate(_DIGITS).translate(_LETTERS).casefold()
    text = re.sub(r'[\u0640\u064b-\u065f\u0670]', '', text)
    return re.sub(r'[\s\u200c]+', ' ', text).strip()


def _normalize_role(value):
    cleaned = _normalize_text(value)
    if not cleaned:
        return ''
    return _CANONICAL_ROLE_ALIASES.get(cleaned, cleaned)


def backfill_a3_normalized_fields(apps, schema_editor):
    Stakeholder = apps.get_model('projects', 'Stakeholder')
    db = schema_editor.connection.alias
    rows = Stakeholder._base_manager.using(db)

    org_max_len = Stakeholder._meta.get_field('normalized_organization_name').max_length
    role_max_len = Stakeholder._meta.get_field('normalized_role').max_length

    # Pre-scan existing active identity keys so normalized_role alignment never
    # causes a unique-constraint crash or silent merge.
    active_keys: dict[tuple, list[str]] = {}
    for row in rows.filter(is_deleted=False, status='active').exclude(entity_type='').exclude(
        normalized_identity_number=''
    ).order_by('pk'):
        target_role = _normalize_role(row.role)[:role_max_len]
        key = (row.project_id, row.entity_type, row.normalized_identity_number, target_role)
        active_keys.setdefault(key, []).append(str(row.pk))

    colliding_ids: set[str] = set()
    for key, ids in active_keys.items():
        if len(ids) > 1:
            colliding_ids.update(ids)
            logger.warning(
                'Stakeholder role normalization collision skipped for project=%s ids=%s; resolve manually.',
                key[0],
                ids,
            )

    batch = []
    for row in rows.order_by('pk').iterator(chunk_size=500):
        row.normalized_organization_name = _normalize_text(row.organization_name)[:org_max_len]
        if str(row.pk) not in colliding_ids:
            row.normalized_role = _normalize_role(row.role)[:role_max_len]
        batch.append(row)
        if len(batch) == 500:
            rows.bulk_update(batch, ['normalized_organization_name', 'normalized_role'])
            batch.clear()
    if batch:
        rows.bulk_update(batch, ['normalized_organization_name', 'normalized_role'])


class Migration(migrations.Migration):

    dependencies = [
        ('projects', '0028_execution_location_unit_type'),
    ]

    operations = [
        migrations.AddField(
            model_name='stakeholder',
            name='normalized_organization_name',
            field=models.CharField(blank=True, default='', editable=False, max_length=220),
        ),
        migrations.RunPython(backfill_a3_normalized_fields, migrations.RunPython.noop),
        migrations.AddIndex(
            model_name='stakeholder',
            index=models.Index(
                fields=['project', 'is_deleted', 'normalized_organization_name'],
                name='idx_stakeholder_proj_del_org',
            ),
        ),
    ]
