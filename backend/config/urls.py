from django.http import JsonResponse
from django.urls import include, path

urlpatterns = [
    path('', lambda r: JsonResponse({'service': 'notification-system', 'status': 'ok'})),
    path('api/', include('core.urls')),
]
