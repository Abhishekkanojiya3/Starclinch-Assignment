from django.contrib.auth.models import AbstractUser, BaseUserManager
from django.db import models
from django.utils import timezone


class UserManager(BaseUserManager):
    use_in_migrations = True

    def create_user(self, email, password=None, **extra):
        if not email:
            raise ValueError('Email is required')
        user = self.model(email=self.normalize_email(email).lower(), **extra)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra):
        extra.setdefault('is_staff', True)
        extra.setdefault('is_superuser', True)
        return self.create_user(email, password, **extra)


class User(AbstractUser):
    """Logs in with email. is_staff = admin of the notification panel."""
    username = None
    first_name = None
    last_name = None
    email = models.EmailField(unique=True)
    name = models.CharField(max_length=120, blank=True)
    phone = models.CharField(max_length=20, blank=True, help_text='E.164, e.g. +919876543210')
    push_subscription_id = models.CharField(max_length=100, blank=True, null=True)
    last_seen = models.DateTimeField(default=timezone.now)
    # Highest inactivity trigger already sent since the user was last seen: 0, 1 (day) or 7 (week).
    inactivity_notified_days = models.PositiveSmallIntegerField(default=0)

    USERNAME_FIELD = 'email'
    REQUIRED_FIELDS = []
    objects = UserManager()

    def __str__(self):
        return self.email


class Channel(models.TextChoices):
    WHATSAPP = 'whatsapp', 'WhatsApp'
    EMAIL = 'email', 'Email'
    WEBPUSH = 'webpush', 'Web Push'


class Trigger(models.Model):
    key = models.SlugField(max_length=60, unique=True)
    name = models.CharField(max_length=120)
    description = models.CharField(max_length=255, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['id']

    def __str__(self):
        return self.key


class Template(models.Model):
    """One cell of the admin table: the template for (trigger, channel)."""

    class WaStatus(models.TextChoices):
        PENDING = 'PENDING'
        APPROVED = 'APPROVED'
        REJECTED = 'REJECTED'
        PAUSED = 'PAUSED'
        DISABLED = 'DISABLED'
        ERROR = 'ERROR'

    trigger = models.ForeignKey(Trigger, on_delete=models.CASCADE, related_name='templates')
    channel = models.CharField(max_length=10, choices=Channel.choices)
    enabled = models.BooleanField(default=True)

    # Email + WhatsApp + Web Push
    body = models.TextField(blank=True)
    # Email
    subject = models.CharField(max_length=255, blank=True)
    # Web Push
    title = models.CharField(max_length=120, blank=True)
    url = models.CharField(max_length=500, blank=True)
    platforms = models.JSONField(default=dict, blank=True)
    # WhatsApp (Meta template)
    name = models.CharField(max_length=512, blank=True, help_text='Meta template name')
    language = models.CharField(max_length=10, default='en_US', blank=True)
    category = models.CharField(max_length=20, default='UTILITY', blank=True)
    variables = models.JSONField(default=list, blank=True, help_text='[{"position": 1, "source": "name"}]')
    status = models.CharField(max_length=10, choices=WaStatus.choices, blank=True)
    rejected_reason = models.CharField(max_length=255, blank=True)
    meta_template_id = models.CharField(max_length=64, blank=True)

    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['trigger', 'channel'], name='one_template_per_cell')]

    def __str__(self):
        return f'{self.trigger.key}/{self.channel}'


class DeliveryLog(models.Model):
    class Status(models.TextChoices):
        SENT = 'sent'
        FAILED = 'failed'
        SKIPPED = 'skipped'

    created_at = models.DateTimeField(auto_now_add=True)
    trigger_key = models.CharField(max_length=60)
    channel = models.CharField(max_length=10, choices=Channel.choices)
    user = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL)
    recipient = models.CharField(max_length=255, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices)
    detail = models.TextField(blank=True)
    provider_id = models.CharField(max_length=128, blank=True)
    is_test = models.BooleanField(default=False)

    class Meta:
        ordering = ['-created_at']
