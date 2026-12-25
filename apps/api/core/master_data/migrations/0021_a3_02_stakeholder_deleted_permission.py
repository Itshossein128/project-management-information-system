from django.db import migrations


def add_catalog(apps, schema_editor):
    db = schema_editor.connection.alias
    code = 'view_deleted_stakeholders'
    apps.get_model('master_data', 'Permission').objects.using(db).get_or_create(
        codename=code, defaults={'label': 'View deleted stakeholder history'},
    )
    roles = apps.get_model('master_data', 'Role').objects.using(db)
    grants = apps.get_model('master_data', 'RolePermission').objects.using(db)
    for role in roles.filter(role_name='project_manager'):
        grants.get_or_create(role=role, permission_codename=code)


class Migration(migrations.Migration):
    dependencies = [('master_data', '0020_shared_measurement_units')]
    operations = [migrations.RunPython(add_catalog, migrations.RunPython.noop)]
