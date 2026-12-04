from django.db import migrations


CATALOG = (
    ('view_subcontractor_evaluations', 'View subcontractor evaluations'),
    ('export_subcontractors', 'Export subcontractors'),
)


def add_catalog(apps, schema_editor):
    Permission = apps.get_model('master_data', 'Permission')
    for codename, label in CATALOG:
        Permission.objects.get_or_create(codename=codename, defaults={'label': label})


def keep_catalog(apps, schema_editor):
    """Keep catalog rows and any explicit grants made after release."""
    return None


class Migration(migrations.Migration):

    dependencies = [
        ('master_data', '0017_role_access_change_indexes'),
    ]

    operations = [
        migrations.RunPython(add_catalog, keep_catalog),
    ]
