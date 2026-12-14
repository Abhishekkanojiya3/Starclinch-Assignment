from django.conf import settings
from django.contrib.auth import authenticate
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.response import Response
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from . import services
from .channels import ProviderError, whatsapp
from .models import DeliveryLog, Template, Trigger, User
from .serializers import (DeliveryLogSerializer, RegisterSerializer, TemplateSerializer, TriggerSerializer,
                          UserSerializer)


def _tokens(user):
    refresh = RefreshToken.for_user(user)
    return {'access': str(refresh.access_token), 'refresh': str(refresh), 'user': UserSerializer(user).data}


def _touch(user):
    user.last_seen = timezone.now()
    user.inactivity_notified_days = 0
    user.save(update_fields=['last_seen', 'inactivity_notified_days', 'last_login'])


# ---------------------------------------------------------------- auth / website

@api_view(['POST'])
@permission_classes([AllowAny])
def register(request):
    s = RegisterSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    user = s.save()
    services.fire_in_background('login', user)
    return Response(_tokens(user), status=status.HTTP_201_CREATED)


@api_view(['POST'])
@permission_classes([AllowAny])
def login(request):
    email = (request.data.get('email') or '').strip().lower()
    user = authenticate(request, email=email, password=request.data.get('password') or '')
    if not user:
        return Response({'detail': 'No active account found with the given credentials'}, status=401)
    user.last_login = timezone.now()
    _touch(user)
    services.fire_in_background('login', user)
    return Response(_tokens(user))


@api_view(['POST'])
@permission_classes([AllowAny])
def logout(request):
    user = request.user if request.user.is_authenticated else None
    raw = request.data.get('refresh')
    if raw:
        try:
            token = RefreshToken(raw)
            if not user:
                user = User.objects.filter(pk=token['user_id']).first()
            token.blacklist()
        except TokenError:
            pass
    if user:
        services.fire_in_background('logout', user)
    return Response(status=204)


@api_view(['POST'])
@permission_classes([AllowAny])
def refresh(request):
    try:
        token = RefreshToken(request.data.get('refresh') or '')
    except TokenError:
        return Response({'detail': 'Session expired, log in again.'}, status=401)
    return Response({'access': str(token.access_token)})


@api_view(['GET', 'PATCH'])
def me(request):
    if request.method == 'PATCH':
        s = UserSerializer(request.user, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
    return Response(UserSerializer(request.user).data)


@api_view(['POST'])
def heartbeat(request):
    _touch(request.user)
    return Response({'ok': True})


@api_view(['POST'])
@permission_classes([AllowAny])
def password_reset(request):
    user = User.objects.filter(email__iexact=(request.data.get('email') or '').strip()).first()
    if user:
        services.fire_in_background('password_reset', user)
    return Response({'detail': 'If that email exists, a reset link was sent.'})


@api_view(['GET'])
def event_triggers(request):
    return Response(list(Trigger.objects.filter(is_active=True).values('key', 'name', 'description')))


@api_view(['POST'])
def fire_event(request):
    key = request.data.get('trigger_key')
    context = request.data.get('context') or {}
    try:
        results = services.fire(key, request.user, context if isinstance(context, dict) else {})
    except Trigger.DoesNotExist:
        return Response({'detail': f'Unknown trigger "{key}"'}, status=404)
    return Response({'results': [{'channel': d.channel, 'status': d.status, 'detail': d.detail} for d in results]})


# ---------------------------------------------------------------- admin: triggers

@api_view(['GET', 'POST'])
@permission_classes([IsAdminUser])
def triggers(request):
    if request.method == 'POST':
        s = TriggerSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        s.save()
        return Response(s.data, status=201)
    return Response(TriggerSerializer(Trigger.objects.prefetch_related('templates'), many=True).data)


@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAdminUser])
def trigger_detail(request, pk):
    trigger = get_object_or_404(Trigger, pk=pk)
    if request.method == 'DELETE':
        for tpl in trigger.templates.filter(channel='whatsapp'):
            _delete_on_meta(tpl)
        trigger.delete()
        return Response(status=204)
    s = TriggerSerializer(trigger, data=request.data, partial=True)
    s.is_valid(raise_exception=True)
    s.save()
    return Response(s.data)


# ---------------------------------------------------------------- admin: templates

def _delete_on_meta(tpl):
    if tpl.status:  # was submitted
        try:
            whatsapp.delete_template(tpl)
        except ProviderError:
            pass  # best effort; the local row goes anyway


def _submit_to_meta(tpl):
    """Create the template on Meta, adopting it if a template with that name already exists there."""
    try:
        tpl.meta_template_id, tpl.status = whatsapp.create_template(tpl, services.EXAMPLES)
    except ProviderError as e:
        msg = str(e).lower()
        if not any(s in msg for s in ('already exists', 'same name', 'already', 'content for this template')):
            raise
        existing = whatsapp.find_by_name(tpl)
        if not existing:
            raise
        tpl.meta_template_id = existing['id']
        tpl.category = existing.get('category') or tpl.category
        if whatsapp.body_of(existing) == tpl.body:
            tpl.status, tpl.rejected_reason = existing.get('status', 'PENDING'), ''
        else:
            # Same name, different text: update the existing Meta template instead of creating one.
            try:
                whatsapp.edit_template(tpl, services.EXAMPLES)
            except ProviderError as edit_err:
                raise ProviderError(
                    f'"{tpl.name}" already exists on Meta with different text and Meta refused the edit '
                    f'({edit_err}). Use a new template name, e.g. {tpl.name}_v2.') from edit_err
            tpl.status, tpl.rejected_reason = 'PENDING', ''
    tpl.rejected_reason = tpl.rejected_reason or ''


@api_view(['POST'])
@permission_classes([IsAdminUser])
def templates(request):
    s = TemplateSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    tpl = Template(**s.validated_data)
    if tpl.channel == 'whatsapp':
        try:
            _submit_to_meta(tpl)
        except ProviderError as e:
            raise ValidationError({'detail': str(e)})
    tpl.save()
    return Response(TemplateSerializer(tpl).data, status=201)


WA_CONTENT_FIELDS = ('body', 'name', 'language', 'category', 'variables')


@api_view(['PATCH', 'DELETE'])
@permission_classes([IsAdminUser])
def template_detail(request, pk):
    tpl = get_object_or_404(Template, pk=pk)
    if request.method == 'DELETE':
        if tpl.channel == 'whatsapp':
            _delete_on_meta(tpl)
        tpl.delete()
        return Response(status=204)

    old = {f: getattr(tpl, f) for f in WA_CONTENT_FIELDS}
    s = TemplateSerializer(tpl, data=request.data, partial=True)
    s.is_valid(raise_exception=True)
    with transaction.atomic():
        tpl = s.save()
        if tpl.channel == 'whatsapp' and any(getattr(tpl, f) != old[f] for f in WA_CONTENT_FIELDS):
            try:
                if tpl.name != old['name'] or tpl.language != old['language'] or not tpl.meta_template_id:
                    tpl.meta_template_id = ''
                    _submit_to_meta(tpl)
                else:
                    whatsapp.edit_template(tpl, services.EXAMPLES)
                    tpl.status, tpl.rejected_reason = 'PENDING', ''
            except ProviderError as e:
                transaction.set_rollback(True)
                raise ValidationError({'detail': str(e)})
            tpl.save()
    return Response(TemplateSerializer(tpl).data)


@api_view(['POST'])
@permission_classes([IsAdminUser])
def template_test(request, pk):
    tpl = get_object_or_404(Template.objects.select_related('trigger'), pk=pk)
    to = (request.data.get('to') or '').strip() or None
    entry = services.deliver(tpl, request.user, is_test=True, to=to)
    if entry.status != 'sent':
        return Response({'detail': entry.detail, 'status': entry.status}, status=400)
    return Response({'status': entry.status, 'detail': entry.detail})


@api_view(['POST'])
@permission_classes([IsAdminUser])
def template_sync(request, pk):
    tpl = get_object_or_404(Template, pk=pk, channel='whatsapp')
    try:
        tpl.status, tpl.rejected_reason, tpl.meta_template_id = whatsapp.fetch_status(tpl)
    except ProviderError as e:
        return Response({'detail': str(e)}, status=400)
    tpl.save(update_fields=['status', 'rejected_reason', 'meta_template_id', 'category', 'updated_at'])
    return Response(TemplateSerializer(tpl).data)


# ---------------------------------------------------------------- admin: misc

@api_view(['GET'])
@permission_classes([IsAdminUser])
def variables(request):
    return Response(services.VARIABLES)


@api_view(['GET'])
@permission_classes([IsAdminUser])
def logs(request):
    return Response(DeliveryLogSerializer(DeliveryLog.objects.all()[:100], many=True).data)


@api_view(['POST'])
@permission_classes([IsAdminUser])
def inactivity_check(request):
    return Response(services.run_inactivity_check())


@api_view(['GET', 'POST'])
@permission_classes([AllowAny])
def cron_inactivity(request):
    """For an external scheduler (e.g. cron-job.org): /api/cron/inactivity/?key=CRON_SECRET"""
    if not settings.CRON_SECRET or request.query_params.get('key') != settings.CRON_SECRET:
        return Response({'detail': 'Forbidden'}, status=403)
    return Response(services.run_inactivity_check())
