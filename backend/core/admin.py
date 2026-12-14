from django.contrib import admin

from .models import DeliveryLog, Template, Trigger, User

admin.site.register(User)
admin.site.register(Trigger)
admin.site.register(Template)
admin.site.register(DeliveryLog)
