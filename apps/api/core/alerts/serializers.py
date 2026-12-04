from rest_framework import serializers

from alerts.models import AlertLog, AlertRule
from notifications.services.a2_visibility import SAFE_TEXT
from subcontractors.services.access import can_view_evaluations


class AlertRuleSerializer(serializers.ModelSerializer):
    threshold_value = serializers.DecimalField(
        source='threshold', max_digits=18, decimal_places=4, required=False, allow_null=True
    )
    is_system = serializers.SerializerMethodField()

    class Meta:
        model = AlertRule
        fields = [
            'id', 'project', 'alert_type', 'name', 'threshold_value', 'notify_roles',
            'recipient_ids', 'cooldown_hours', 'is_active', 'is_system',
        ]
        read_only_fields = ['id', 'project', 'is_system']

    def get_is_system(self, obj):
        return obj.project_id is None


class AlertLogSerializer(serializers.ModelSerializer):
    alert_type = serializers.SerializerMethodField()
    rule_name = serializers.SerializerMethodField()

    class Meta:
        model = AlertLog
        fields = [
            'id', 'rule', 'rule_name', 'alert_type', 'fired_at', 'trigger_reference',
            'message', 'notifications_sent', 'acknowledged_at', 'acknowledged_by',
        ]
        read_only_fields = fields

    def get_alert_type(self, obj):
        return obj.rule.alert_type if obj.rule else ''

    def get_rule_name(self, obj):
        return obj.rule.name if obj.rule else ''

    def to_representation(self, instance):
        data = super().to_representation(instance)
        alert_type = data.get('alert_type')
        if alert_type not in SAFE_TEXT:
            return data
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        project_id = instance.project_id
        if user is not None and project_id and can_view_evaluations(user, project_id):
            return data
        language = 'fa'
        if request is not None:
            language = request.headers.get('Accept-Language', 'fa')
        lang = 'en' if str(language).lower().startswith('en') else 'fa'
        data['message'] = SAFE_TEXT[alert_type][lang][1]
        return data
