from django.db import migrations


CATALOG = (
    ('export_stakeholders', 'Export stakeholders'),
)


def add_catalog(apps, schema_editor):
    db = schema_editor.connection.alias
    Permission = apps.get_model('master_data', 'Permission')
    for codename, label in CATALOG:
        Permission.objects.using(db).get_or_create(codename=codename, defaults={'label': label})


def keep_catalog(apps, schema_editor):
    """Keep catalog rows and any explicit grants made after release."""
    return None


class Migration(migrations.Migration):

    dependencies = [
        ('master_data', '0023_unit_reporter_least_privilege'),
    ]

    operations = [
        migrations.RunPython(add_catalog, keep_catalog),
    ]
