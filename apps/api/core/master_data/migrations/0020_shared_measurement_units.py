from django.db import migrations, models
from django.db.models import Q


# Keep familiar choices from the construction form available in the shared
# catalogue. Aliases preserve installations that already have a matching unit.
CONSTRUCTION_UNITS = (
    ('Millimeter', 'mm', ()),
    ('Centimeter', 'cm', ()),
    ('Linear meter', 'm', ('متر طول', 'متر')),
    ('Kilometer', 'km', ()),
    ('Inch', 'in', ()),
    ('Foot', 'ft', ()),
    ('Square meter', 'm2', ('m²', 'متر مربع')),
    ('Square centimeter', 'cm2', ('cm²',)),
    ('Square kilometer', 'km2', ('km²',)),
    ('Square foot', 'ft2', ('ft²',)),
    ('Hectare', 'ha', ()),
    ('Cubic meter', 'm3', ('m³', 'متر مکعب')),
    ('Cubic centimeter', 'cm3', ('cm³',)),
    ('Liter', 'L', ('لیتر',)),
    ('Cubic foot', 'ft3', ('ft³',)),
    ('Gram', 'g', ()),
    ('Kilogram', 'kg', ('کیلوگرم',)),
    ('Metric ton', 'ton', ('t', 'تن')),
    ('Pound', 'lb', ()),
    ('Each', 'ea', ('pcs', 'عدد')),
    ('Set', 'set', ()),
    ('Lot', 'lot', ()),
    ('Bag', 'bag', ()),
    ('Hour', 'h', ()),
    ('Day', 'day', ()),
    ('Week', 'week', ()),
    ('Month', 'month', ()),
    ('Percent', '%', ()),
    ('Lump sum', 'LS', ()),
    ('شعله / نقطه', '', ()),
    ('دستگاه تابلو', '', ()),
    ('شاخه', '', ()),
    ('دستگاه', '', ()),
)


def seed_construction_units(apps, schema_editor):
    units = apps.get_model('master_data', 'Unit').objects.using(schema_editor.connection.alias)
    for name, symbol, aliases in CONSTRUCTION_UNITS:
        match = Q(unit_name__iexact=name)
        for token in filter(None, (symbol, *aliases)):
            match |= Q(unit_symbol__iexact=token) | Q(unit_name__iexact=token)
        if not units.filter(match).exists():
            units.create(unit_name=name, unit_symbol=symbol)


class Migration(migrations.Migration):
    dependencies = [('master_data', '0019_approve_measurement_permission')]

    operations = [
        migrations.AddField(
            model_name='unit',
            name='is_active',
            field=models.BooleanField(default=True),
        ),
        migrations.RunPython(seed_construction_units, migrations.RunPython.noop),
    ]
