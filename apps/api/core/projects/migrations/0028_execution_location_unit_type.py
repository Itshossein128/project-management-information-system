# Generated manually for ExecutionLocationType.UNIT addition

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('projects', '0026_remove_executionlocation_uniq_exec_location_project_code_and_more'),
    ]

    operations = [
        migrations.AlterField(
            model_name='executionlocation',
            name='location_type',
            field=models.CharField(
                choices=[
                    ('parcel', 'Parcel / Site'),
                    ('phase', 'Phase / Work Front'),
                    ('block', 'Block / Building'),
                    ('floor', 'Floor / Level'),
                    ('unit', 'Unit'),
                    ('zone', 'Zone / Wing'),
                    ('space', 'Space / Unit / Room'),
                    ('outdoor', 'Outdoor / General Area'),
                ],
                default='zone',
                max_length=24,
            ),
        ),
    ]
