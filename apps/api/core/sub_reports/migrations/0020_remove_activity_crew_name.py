# Generated manually for crew_name removal from unit-report activities.

from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ('sub_reports', '0019_remove_activity_hydrostatic_fields'),
    ]

    operations = [
        # Reverse must re-add a NOT NULL column with a default so rollback tests
        # (and any intentional reverse) succeed against existing activity rows.
        migrations.SeparateDatabaseAndState(
            state_operations=[
                migrations.RemoveField(
                    model_name='disciplinesubreportactivity',
                    name='crew_name',
                ),
            ],
            database_operations=[
                migrations.RunSQL(
                    sql=(
                        'ALTER TABLE discipline_sub_report_activities '
                        'DROP COLUMN IF EXISTS crew_name CASCADE;'
                    ),
                    reverse_sql=(
                        "ALTER TABLE discipline_sub_report_activities "
                        "ADD COLUMN crew_name varchar(120) DEFAULT '' NOT NULL;"
                    ),
                ),
            ],
        ),
    ]
