from django.db import migrations


TECHNICAL_OFFICE_PERMISSIONS = (
    'view_project',
    'view_wbs',
    'view_activities',
    'edit_activities',
    'approve_measurement',
    'view_reports',
    'view_dashboard',
)


def add_approve_measurement_permission(apps, schema_editor):
    Permission = apps.get_model('master_data', 'Permission')
    Role = apps.get_model('master_data', 'Role')
    RolePermission = apps.get_model('master_data', 'RolePermission')

    Permission.objects.get_or_create(
        codename='approve_measurement',
        defaults={'label': 'Approve activity measurement methods'},
    )

    pm_role = Role.objects.filter(role_name='project_manager', project__isnull=True).first()
    if pm_role is not None:
        RolePermission.objects.get_or_create(
            role=pm_role,
            permission_codename='approve_measurement',
        )

    tech_role, _ = Role.objects.get_or_create(
        role_name='technical_office',
        project=None,
        defaults={'description': 'دفتر فنی — تعیین و تأیید روش اندازه‌گیری فعالیت‌ها.'},
    )
    for codename in TECHNICAL_OFFICE_PERMISSIONS:
        RolePermission.objects.get_or_create(
            role=tech_role,
            permission_codename=codename,
        )


def keep_catalog(apps, schema_editor):
    """Keep permission catalog and explicit grants intact on reverse."""
    return None


class Migration(migrations.Migration):

    dependencies = [
        ('master_data', '0018_a2_subcontractor_permissions'),
    ]

    operations = [
        migrations.RunPython(add_approve_measurement_permission, keep_catalog),
    ]
