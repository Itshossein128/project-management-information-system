from django.urls import path

from subcontractors.views import (
    ContractOptionsView,
    RiskSummaryView,
    ScoreDetailView,
    ScoreListCreateView,
    SubcontractorActivitiesExportView,
    SubcontractorDeleteCheckView,
    SubcontractorDossierInitializeView,
    SubcontractorDossierItemDetailView,
    SubcontractorDossierItemListCreateView,
    SubcontractorDossierView,
    SubcontractorExportDetailView,
    SubcontractorExportListView,
    SubcontractorHomonymsView,
    SubcontractorViewSet,
    WarningListCreateView,
    WarningPatchView,
)

sub_list = SubcontractorViewSet.as_view({'get': 'list', 'post': 'create'})
sub_detail = SubcontractorViewSet.as_view({'get': 'retrieve', 'patch': 'partial_update', 'delete': 'destroy'})

urlpatterns = [
    path('subcontractors/', sub_list, name='subcontractor-list'),
    path('subcontractors/contract-options/', ContractOptionsView.as_view(), name='subcontractor-contract-options'),
    path('subcontractors/homonyms/', SubcontractorHomonymsView.as_view(), name='subcontractor-homonyms'),
    path('subcontractors/export.xlsx', SubcontractorExportListView.as_view(), name='subcontractor-export'),
    path('subcontractors/risk-summary/', RiskSummaryView.as_view(), name='subcontractor-risk-summary'),
    path('subcontractors/<uuid:pk>/export.xlsx', SubcontractorExportDetailView.as_view(), name='subcontractor-export-detail'),
    path(
        'subcontractors/<uuid:pk>/activities/export.xlsx',
        SubcontractorActivitiesExportView.as_view(),
        name='subcontractor-activities-export',
    ),
    path(
        'subcontractors/<uuid:pk>/delete-check/',
        SubcontractorDeleteCheckView.as_view(),
        name='subcontractor-delete-check',
    ),
    path('subcontractors/<uuid:pk>/dossier/', SubcontractorDossierView.as_view(), name='subcontractor-dossier'),
    path(
        'subcontractors/<uuid:pk>/dossier/initialize/',
        SubcontractorDossierInitializeView.as_view(),
        name='subcontractor-dossier-initialize',
    ),
    path(
        'subcontractors/<uuid:pk>/dossier/items/',
        SubcontractorDossierItemListCreateView.as_view(),
        name='subcontractor-dossier-items',
    ),
    path(
        'subcontractors/<uuid:pk>/dossier/items/<uuid:item_id>/',
        SubcontractorDossierItemDetailView.as_view(),
        name='subcontractor-dossier-item-detail',
    ),
    path('subcontractors/<uuid:pk>/', sub_detail, name='subcontractor-detail'),
    path('subcontractors/<uuid:pk>/scores/', ScoreListCreateView.as_view(), name='subcontractor-scores'),
    path(
        'subcontractors/<uuid:pk>/scores/<uuid:scid>/',
        ScoreDetailView.as_view(),
        name='subcontractor-score-detail',
    ),
    path('subcontractors/<uuid:pk>/warnings/', WarningListCreateView.as_view(), name='subcontractor-warnings'),
    path(
        'subcontractors/<uuid:pk>/warnings/<uuid:wid>/',
        WarningPatchView.as_view(),
        name='subcontractor-warning-patch',
    ),
]
