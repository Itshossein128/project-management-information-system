from django.db import migrations


UNIT_REPORTER_ROLES = (
    'buildings_reporter',
    'electrical_reporter',
    'mechanical_reporter',
    'machinery_reporter',
    'warehouse_reporter',
    'security_reporter',
)

REVOKED_PLANNING_PERMISSIONS = (
    'view_wbs',
    'view_activities',
)


def enforce_unit_reporter_least_privilege(apps, schema_editor):
    db = schema_editor.connection.alias
    Role = apps.get_model('master_data', 'Role')
    RolePermission = apps.get_model('master_data', 'RolePermission')

    role_ids = list(
        Role.objects.using(db)
        .filter(role_name__in=UNIT_REPORTER_ROLES, project__isnull=True)
        .values_list('id', flat=True)
    )
    if role_ids:
        RolePermission.objects.using(db).filter(
            role_id__in=role_ids,
            permission_codename__in=REVOKED_PLANNING_PERMISSIONS,
        ).delete()


class Migration(migrations.Migration):
    dependencies = [('master_data', '0022_specialty_unit_permissions')]
    operations = [
        migrations.RunPython(
            enforce_unit_reporter_least_privilege,
            migrations.RunPython.noop,
        ),
    ]
