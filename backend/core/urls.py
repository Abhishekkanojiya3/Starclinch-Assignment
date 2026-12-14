from django.urls import path

from . import views

urlpatterns = [
    path('auth/register/', views.register),
    path('auth/login/', views.login),
    path('auth/logout/', views.logout),
    path('auth/refresh/', views.refresh),
    path('auth/me/', views.me),
    path('auth/heartbeat/', views.heartbeat),
    path('auth/password-reset/', views.password_reset),
    path('events/triggers/', views.event_triggers),
    path('events/fire/', views.fire_event),

    path('admin/triggers/', views.triggers),
    path('admin/triggers/<int:pk>/', views.trigger_detail),
    path('admin/templates/', views.templates),
    path('admin/templates/<int:pk>/', views.template_detail),
    path('admin/templates/<int:pk>/test/', views.template_test),
    path('admin/templates/<int:pk>/sync/', views.template_sync),
    path('admin/variables/', views.variables),
    path('admin/logs/', views.logs),
    path('admin/run-inactivity-check/', views.inactivity_check),

    path('cron/inactivity/', views.cron_inactivity),
]
