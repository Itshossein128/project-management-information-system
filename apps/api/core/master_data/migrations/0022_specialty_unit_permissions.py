from django.db import migrations


UNIT_PERMISSIONS = (
    ('view_unit_buildings', 'View buildings unit reports'),
    ('edit_unit_buildings', 'Edit buildings unit reports'),
    ('view_unit_electrical', 'View electrical unit reports'),
    ('edit_unit_electrical', 'Edit electrical unit reports'),
    ('view_unit_mechanical', 'View mechanical unit reports'),
    ('edit_unit_mechanical', 'Edit mechanical unit reports'),
    ('view_unit_machinery', 'View machinery unit reports'),
    ('edit_unit_machinery', 'Edit machinery unit reports'),
    ('view_unit_warehouse', 'View warehouse unit reports'),
    ('edit_unit_warehouse', 'Edit warehouse unit reports'),
    ('view_unit_security', 'View security/HSE unit reports'),
    ('edit_unit_security', 'Edit security/HSE unit reports'),
)

UNIT_ROLES = {
    'buildings_reporter': (
        'ثبت و مدیریت گزارش روزانه واحد ابنیه.',
        ['view_project', 'view_wbs', 'view_activities', 'view_unit_buildings', 'edit_unit_buildings'],
    ),
    'electrical_reporter': (
        'ثبت و مدیریت گزارش روزانه واحد تأسیسات برقی.',
        ['view_project', 'view_wbs', 'view_activities', 'view_unit_electrical', 'edit_unit_electrical'],
    ),
    'mechanical_reporter': (
        'ثبت و مدیریت گزارش روزانه واحد تأسیسات مکانیکی.',
        ['view_project', 'view_wbs', 'view_activities', 'view_unit_mechanical', 'edit_unit_mechanical'],
    ),
    'machinery_reporter': (
        'ثبت و مدیریت گزارش روزانه واحد ماشین‌آلات.',
        ['view_project', 'view_wbs', 'view_activities', 'view_unit_machinery', 'edit_unit_machinery'],
    ),
    'warehouse_reporter': (
        'ثبت و مدیریت گزارش روزانه واحد انبار.',
        ['view_project', 'view_wbs', 'view_activities', 'view_unit_warehouse', 'edit_unit_warehouse'],
    ),
    'security_reporter': (
        'ثبت و مدیریت گزارش روزانه واحد حراست و HSE.',
        ['view_project', 'view_wbs', 'view_activities', 'view_unit_security', 'edit_unit_security'],
    ),
}


def add_specialty_unit_permissions(apps, schema_editor):
    db = schema_editor.connection.alias
    Permission = apps.get_model('master_data', 'Permission')
    Role = apps.get_model('master_data', 'Role')
    RolePermission = apps.get_model('master_data', 'RolePermission')

    for codename, label in UNIT_PERMISSIONS:
        Permission.objects.using(db).get_or_create(
            codename=codename,
            defaults={'label': label},
        )

    for role in Role.objects.using(db).filter(role_name='project_manager', project__isnull=True):
        for codename, _ in UNIT_PERMISSIONS:
            RolePermission.objects.using(db).get_or_create(
                role=role,
                permission_codename=codename,
            )

    for role_name, (description, codenames) in UNIT_ROLES.items():
        role, _ = Role.objects.using(db).get_or_create(
            role_name=role_name,
            project=None,
            defaults={'description': description},
        )
        for codename in codenames:
            RolePermission.objects.using(db).get_or_create(
                role=role,
                permission_codename=codename,
            )


class Migration(migrations.Migration):
    dependencies = [('master_data', '0021_a3_02_stakeholder_deleted_permission')]
    operations = [migrations.RunPython(add_specialty_unit_permissions, migrations.RunPython.noop)]
