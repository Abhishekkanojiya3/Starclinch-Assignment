import re

from rest_framework import serializers

from .models import DeliveryLog, Template, Trigger, User

E164 = re.compile(r'^\+[1-9]\d{7,14}$')


def clean_phone(v):
    v = (v or '').replace(' ', '').replace('-', '')
    if v and not E164.match(v):
        raise serializers.ValidationError('Use international format, e.g. +919876543210')
    return v


class UserSerializer(serializers.ModelSerializer):
    is_admin = serializers.BooleanField(source='is_staff', read_only=True)

    class Meta:
        model = User
        fields = ['id', 'name', 'email', 'phone', 'is_admin', 'push_subscription_id']
        read_only_fields = ['id', 'email', 'is_admin']

    def validate_phone(self, v):
        return clean_phone(v)

    def validate_push_subscription_id(self, v):
        # OneSignal's SDK uses temporary local-<uuid> ids until its server confirms the subscription.
        return None if v and str(v).startswith('local-') else v


class RegisterSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=120)
    email = serializers.EmailField()
    phone = serializers.CharField(required=False, allow_blank=True)
    password = serializers.CharField(min_length=6, write_only=True)

    def validate_email(self, v):
        if User.objects.filter(email__iexact=v).exists():
            raise serializers.ValidationError('A user with that email already exists.')
        return v.lower()

    def validate_phone(self, v):
        return clean_phone(v)

    def create(self, data):
        return User.objects.create_user(**data)


class TemplateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Template
        fields = ['id', 'trigger', 'channel', 'enabled', 'body', 'subject', 'title', 'url', 'platforms',
                  'name', 'language', 'category', 'variables', 'status', 'rejected_reason', 'updated_at']
        read_only_fields = ['id', 'status', 'rejected_reason', 'updated_at']

    def validate(self, data):
        inst = self.instance
        channel = data.get('channel', inst.channel if inst else None)
        if inst and 'channel' in data and data['channel'] != inst.channel:
            raise serializers.ValidationError({'channel': 'Channel cannot change.'})
        if inst and 'trigger' in data and data['trigger'] != inst.trigger:
            raise serializers.ValidationError({'trigger': 'Trigger cannot change.'})
        if not inst and Template.objects.filter(trigger=data['trigger'], channel=channel).exists():
            raise serializers.ValidationError('A template already exists for this trigger and channel.')

        get = lambda k: data.get(k, getattr(inst, k, '') if inst else '')  # noqa: E731
        if channel == 'whatsapp':
            if not re.fullmatch(r'[a-z0-9_]{1,512}', get('name') or ''):
                raise serializers.ValidationError({'name': 'Lowercase letters, digits and underscores only.'})
            body = get('body') or ''
            if not body.strip():
                raise serializers.ValidationError({'body': 'Body is required.'})
            positions = sorted({int(p) for p in re.findall(r'\{\{\s*(\d+)\s*\}\}', body)})
            if positions != list(range(1, len(positions) + 1)):
                raise serializers.ValidationError({'body': 'Variables must be {{1}}, {{2}}, â€¦ in order.'})
            if re.search(r'^[\W_]*\{\{\s*\d+\s*\}\}|\{\{\s*\d+\s*\}\}[\W_]*$', body):
                raise serializers.ValidationError({'body': "Meta rejects templates that start or end with a variable. Add words before/after it."})
            mapped = {int(v.get('position', 0)): v.get('source') for v in (get('variables') or [])}
            if any(not mapped.get(p) for p in positions):
                raise serializers.ValidationError({'variables': 'Map every {{n}} to a value.'})
            data['variables'] = [{'position': p, 'source': mapped[p]} for p in positions]
        elif channel == 'email':
            if not (get('subject') or '').strip() or not (get('body') or '').strip():
                raise serializers.ValidationError('Subject and body are required.')
        elif channel == 'webpush':
            if not (get('title') or '').strip() or not (get('body') or '').strip():
                raise serializers.ValidationError('Title and body are required.')
            data['platforms'] = {'web': True, 'ios': False, 'android': False}
        return data


class TriggerSerializer(serializers.ModelSerializer):
    templates = serializers.SerializerMethodField()

    class Meta:
        model = Trigger
        fields = ['id', 'key', 'name', 'description', 'is_active', 'templates']

    def validate_key(self, v):
        if self.instance and v != self.instance.key:
            raise serializers.ValidationError('Key cannot change.')
        if not re.fullmatch(r'[a-z][a-z0-9_]*', v):
            raise serializers.ValidationError('Use lowercase letters, digits and underscores, e.g. order_placed')
        return v

    def get_templates(self, obj):
        by_channel = {t.channel: TemplateSerializer(t).data for t in obj.templates.all()}
        return {c: by_channel.get(c) for c in ('whatsapp', 'email', 'webpush')}


class DeliveryLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = DeliveryLog
        fields = ['id', 'created_at', 'trigger_key', 'channel', 'recipient', 'status', 'detail', 'is_test']
