from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('sub_reports', '0016_b03_workflow_attribution')]

    operations = [
        migrations.AddField(
            model_name='disciplinesubreport',
            name='general_notes',
            field=models.TextField(blank=True, default=''),
        ),
    ]
