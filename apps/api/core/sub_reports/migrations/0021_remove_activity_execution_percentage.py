# Generated manually for execution_percentage removal from unit-report activities.

from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ('sub_reports', '0020_remove_activity_crew_name'),
    ]

    operations = [
        migrations.SeparateDatabaseAndState(
            state_operations=[
                migrations.RemoveField(
                    model_name='disciplinesubreportactivity',
                    name='execution_percentage',
                ),
            ],
            database_operations=[
                migrations.RunSQL(
                    sql=(
                        'ALTER TABLE discipline_sub_report_activities '
                        'DROP COLUMN IF EXISTS execution_percentage CASCADE;'
                    ),
                    reverse_sql=(
                        'ALTER TABLE discipline_sub_report_activities '
                        'ADD COLUMN execution_percentage '
                        'numeric(5, 2) NULL;'
                    ),
                ),
            ],
        ),
    ]
