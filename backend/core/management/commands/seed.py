import os

from django.core.management.base import BaseCommand

from core.models import Trigger, User

TRIGGERS = [
    ('login', 'Login', 'User signs in on the website'),
    ('logout', 'Logout', 'User signs out'),
    ('inactive_1d', 'Not logged in for 1 day', 'User has not visited the website for 24 hours'),
    ('inactive_1w', 'Not logged in for 1 week', 'User has not visited for 7 days'),
    ('password_reset', 'Password reset', 'User asks to reset password'),
    ('order_placed', 'Order placed', 'User completes a purchase'),
]


class Command(BaseCommand):
    help = 'Create default triggers and the admin user (ADMIN_EMAIL / ADMIN_PASSWORD). Safe to re-run.'

    def handle(self, *args, **opts):
        for key, name, desc in TRIGGERS:
            Trigger.objects.get_or_create(key=key, defaults={'name': name, 'description': desc})
        self.stdout.write(f'Triggers: {Trigger.objects.count()}')

        email, password = os.getenv('ADMIN_EMAIL'), os.getenv('ADMIN_PASSWORD')
        if not email or not password:
            self.stdout.write('ADMIN_EMAIL/ADMIN_PASSWORD not set: skipping admin user')
            return
        user = User.objects.filter(email__iexact=email).first()
        if user:
            # Render's ADMIN_PASSWORD is the source of truth: re-applied on every deploy.
            user.is_staff = user.is_superuser = user.is_active = True
            changed = not user.check_password(password)
            if changed:
                user.set_password(password)
            user.save()
            self.stdout.write(f'Admin exists: {email}' + (' (password updated from ADMIN_PASSWORD)' if changed else ''))
        else:
            User.objects.create_superuser(email=email, password=password, name=os.getenv('ADMIN_NAME', 'Admin'),
                                          phone=os.getenv('ADMIN_PHONE', ''))
            self.stdout.write(f'Admin created: {email}')
