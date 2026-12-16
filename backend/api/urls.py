from django.urls import path

from .views import health, routes

urlpatterns = [
    path("health/", health),
    path("routes/", routes),
]
