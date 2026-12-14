from django.core.management.base import BaseCommand

from core.services import run_inactivity_check


class Command(BaseCommand):
    help = 'Fire inactive_1d / inactive_1w for users who have not been seen. Run hourly.'

    def handle(self, *args, **opts):
        self.stdout.write(run_inactivity_check()['detail'])
