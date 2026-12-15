from django.urls import path

from master_data.ref_views import (
    ManagedContractTypeListCreateView,
    OrganizationUnitDetailView,
    OrganizationUnitListCreateView,
    UnitListCreateView,
    UnitAvailabilityView,
)

urlpatterns = [
    path(
        'organization-units/',
        OrganizationUnitListCreateView.as_view(),
        name='organization-unit-list',
    ),
    path(
        'organization-units/<uuid:pk>/',
        OrganizationUnitDetailView.as_view(),
        name='organization-unit-detail',
    ),
    path(
        'contract-types/',
        ManagedContractTypeListCreateView.as_view(),
        name='managed-contract-type-list',
    ),
    path(
        'measurement-units/',
        UnitListCreateView.as_view(),
        name='measurement-unit-list',
    ),
    path(
        'measurement-units/<uuid:pk>/availability/',
        UnitAvailabilityView.as_view(),
        name='measurement-unit-availability',
    ),
]
