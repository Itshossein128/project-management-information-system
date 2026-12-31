import type { TFunction } from "i18next";
import type { TourStepConfig } from "./useProductTour";

/**
 * Driver.js product tour definitions for all delivery-plan completed routes
 * (R.0, A.6, A.7, A.1, A.2, and A.3). Every key is statically verified against
 * `en.json` and `fa.json` by `apps/web/e2e/tests/tours-wiring.spec.ts`.
 */

export function buildDeliveryPlanTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='delivery-plan-header']",
      popover: {
        title: t("tour.deliveryPlan.headerTitle"),
        description: t("tour.deliveryPlan.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='delivery-plan-summary']",
      popover: {
        title: t("tour.deliveryPlan.summaryTitle"),
        description: t("tour.deliveryPlan.summaryDesc"),
        side: "bottom",
        align: "center",
      },
    },
    {
      element: "[data-tour='delivery-plan-filters']",
      popover: {
        title: t("tour.deliveryPlan.filtersTitle"),
        description: t("tour.deliveryPlan.filtersDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='delivery-plan-phases']",
      popover: {
        title: t("tour.deliveryPlan.phasesTitle"),
        description: t("tour.deliveryPlan.phasesDesc"),
        side: "top",
        align: "start",
      },
    },
  ];
}

export function buildHrHubTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='hr-hub-header']",
      popover: {
        title: t("tour.hrHub.headerTitle"),
        description: t("tour.hrHub.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='hr-hub-cards']",
      popover: {
        title: t("tour.hrHub.cardsTitle"),
        description: t("tour.hrHub.cardsDesc"),
        side: "bottom",
        align: "start",
      },
    },
  ];
}

export function buildHrUsersTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='hr-users-header']",
      popover: {
        title: t("tour.hrUsers.headerTitle"),
        description: t("tour.hrUsers.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='hr-users-actions']",
      popover: {
        title: t("tour.hrUsers.actionsTitle"),
        description: t("tour.hrUsers.actionsDesc"),
        side: "bottom",
        align: "end",
      },
    },
    {
      element: "[data-tour='hr-users-table']",
      popover: {
        title: t("tour.hrUsers.tableTitle"),
        description: t("tour.hrUsers.tableDesc"),
        side: "top",
        align: "center",
      },
    },
  ];
}

export function buildHrJobPositionsTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='hr-job-positions-overview']",
      popover: {
        title: t("tour.hrJobPositions.overviewTitle"),
        description: t("tour.hrJobPositions.overviewDesc"),
        side: "bottom",
        align: "start",
      },
    },
  ];
}

export function buildSettingsRolesTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='settings-roles-header']",
      popover: {
        title: t("tour.settingsRoles.headerTitle"),
        description: t("tour.settingsRoles.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='settings-roles-list']",
      popover: {
        title: t("tour.settingsRoles.listTitle"),
        description: t("tour.settingsRoles.listDesc"),
        side: "right",
        align: "start",
      },
    },
    {
      element: "[data-tour='settings-roles-matrix']",
      popover: {
        title: t("tour.settingsRoles.matrixTitle"),
        description: t("tour.settingsRoles.matrixDesc"),
        side: "left",
        align: "start",
      },
    },
  ];
}

export function buildAccessHistoryTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='access-history-header']",
      popover: {
        title: t("tour.accessHistory.headerTitle"),
        description: t("tour.accessHistory.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='access-history-filters']",
      popover: {
        title: t("tour.accessHistory.filtersTitle"),
        description: t("tour.accessHistory.filtersDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='access-history-list']",
      popover: {
        title: t("tour.accessHistory.listTitle"),
        description: t("tour.accessHistory.listDesc"),
        side: "top",
        align: "start",
      },
    },
  ];
}

export function buildProjectMembersTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='project-members-header']",
      popover: {
        title: t("tour.projectMembers.headerTitle"),
        description: t("tour.projectMembers.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='project-members-local-roles']",
      popover: {
        title: t("tour.projectMembers.localRolesTitle"),
        description: t("tour.projectMembers.localRolesDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='project-members-table']",
      popover: {
        title: t("tour.projectMembers.tableTitle"),
        description: t("tour.projectMembers.tableDesc"),
        side: "top",
        align: "center",
      },
    },
  ];
}

export function buildBusinessUsersTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='business-users-header']",
      popover: {
        title: t("tour.businessUsers.headerTitle"),
        description: t("tour.businessUsers.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='business-users-table']",
      popover: {
        title: t("tour.businessUsers.tableTitle"),
        description: t("tour.businessUsers.tableDesc"),
        side: "top",
        align: "center",
      },
    },
  ];
}

export function buildBusinessJobPositionsTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='business-job-positions-header']",
      popover: {
        title: t("tour.businessJobPositions.headerTitle"),
        description: t("tour.businessJobPositions.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='business-job-positions-table']",
      popover: {
        title: t("tour.businessJobPositions.tableTitle"),
        description: t("tour.businessJobPositions.tableDesc"),
        side: "top",
        align: "center",
      },
    },
  ];
}

export function buildProjectListTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='project-list-header']",
      popover: {
        title: t("tour.projectList.headerTitle"),
        description: t("tour.projectList.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='project-list-summary']",
      popover: {
        title: t("tour.projectList.summaryTitle"),
        description: t("tour.projectList.summaryDesc"),
        side: "bottom",
        align: "center",
      },
    },
    {
      element: "[data-tour='project-list-directory']",
      popover: {
        title: t("tour.projectList.directoryTitle"),
        description: t("tour.projectList.directoryDesc"),
        side: "top",
        align: "start",
      },
    },
  ];
}

export function buildProjectCreateWizardTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='project-wizard-header']",
      popover: {
        title: t("tour.projectCreateWizard.headerTitle"),
        description: t("tour.projectCreateWizard.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='project-wizard-stepper']",
      popover: {
        title: t("tour.projectCreateWizard.stepperTitle"),
        description: t("tour.projectCreateWizard.stepperDesc"),
        side: "bottom",
        align: "center",
      },
    },
    {
      element: "[data-tour='project-wizard-form']",
      popover: {
        title: t("tour.projectCreateWizard.formTitle"),
        description: t("tour.projectCreateWizard.formDesc"),
        side: "top",
        align: "start",
      },
    },
  ];
}

export function buildBusinessSetupTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='business-setup-header']",
      popover: {
        title: t("tour.businessSetup.headerTitle"),
        description: t("tour.businessSetup.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='business-setup-actions']",
      popover: {
        title: t("tour.businessSetup.actionsTitle"),
        description: t("tour.businessSetup.actionsDesc"),
        side: "bottom",
        align: "end",
      },
    },
    {
      element: "[data-tour='business-setup-table']",
      popover: {
        title: t("tour.businessSetup.tableTitle"),
        description: t("tour.businessSetup.tableDesc"),
        side: "top",
        align: "center",
      },
    },
  ];
}

export function buildSettingsOrgRefsTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='org-refs-units']",
      popover: {
        title: t("tour.settingsOrgRefs.unitsTitle"),
        description: t("tour.settingsOrgRefs.unitsDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='org-refs-contract-types']",
      popover: {
        title: t("tour.settingsOrgRefs.contractTypesTitle"),
        description: t("tour.settingsOrgRefs.contractTypesDesc"),
        side: "top",
        align: "start",
      },
    },
    {
      element: "[data-tour='org-refs-measures']",
      popover: {
        title: t("tour.settingsOrgRefs.measuresTitle"),
        description: t("tour.settingsOrgRefs.measuresDesc"),
        side: "top",
        align: "start",
      },
    },
  ];
}

export function buildSettingsTemplatesTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='settings-templates-header']",
      popover: {
        title: t("tour.settingsTemplates.headerTitle"),
        description: t("tour.settingsTemplates.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='settings-templates-list']",
      popover: {
        title: t("tour.settingsTemplates.listTitle"),
        description: t("tour.settingsTemplates.listDesc"),
        side: "top",
        align: "start",
      },
    },
  ];
}

export function buildProjectOverviewTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='project-overview-header']",
      popover: {
        title: t("tour.projectOverview.headerTitle"),
        description: t("tour.projectOverview.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='project-overview-summary']",
      popover: {
        title: t("tour.projectOverview.summaryTitle"),
        description: t("tour.projectOverview.summaryDesc"),
        side: "bottom",
        align: "center",
      },
    },
    {
      element: "[data-tour='project-overview-modules']",
      popover: {
        title: t("tour.projectOverview.modulesTitle"),
        description: t("tour.projectOverview.modulesDesc"),
        side: "top",
        align: "start",
      },
    },
    {
      element: "[data-tour='project-overview-charter']",
      popover: {
        title: t("tour.projectOverview.charterTitle"),
        description: t("tour.projectOverview.charterDesc"),
        side: "top",
        align: "start",
      },
    },
  ];
}

export function buildProjectSettingsTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='project-settings-form']",
      popover: {
        title: t("tour.projectSettings.formTitle"),
        description: t("tour.projectSettings.formDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='project-settings-weights']",
      popover: {
        title: t("tour.projectSettings.weightsTitle"),
        description: t("tour.projectSettings.weightsDesc"),
        side: "top",
        align: "start",
      },
    },
    {
      element: "[data-tour='project-settings-capabilities']",
      popover: {
        title: t("tour.projectSettings.capabilitiesTitle"),
        description: t("tour.projectSettings.capabilitiesDesc"),
        side: "top",
        align: "start",
      },
    },
    {
      element: "[data-tour='project-settings-fiscal-locks']",
      popover: {
        title: t("tour.projectSettings.fiscalLocksTitle"),
        description: t("tour.projectSettings.fiscalLocksDesc"),
        side: "top",
        align: "start",
      },
    },
  ];
}

export function buildProjectWbsTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='project-wbs-header']",
      popover: {
        title: t("tour.projectWbs.headerTitle"),
        description: t("tour.projectWbs.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='project-wbs-summary']",
      popover: {
        title: t("tour.projectWbs.summaryTitle"),
        description: t("tour.projectWbs.summaryDesc"),
        side: "bottom",
        align: "center",
      },
    },
    {
      element: "[data-tour='project-wbs-tree']",
      popover: {
        title: t("tour.projectWbs.treeTitle"),
        description: t("tour.projectWbs.treeDesc"),
        side: "top",
        align: "start",
      },
    },
  ];
}

export function buildProjectActivitiesTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='project-activities-header']",
      popover: {
        title: t("tour.projectActivities.headerTitle"),
        description: t("tour.projectActivities.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='project-activities-calendar']",
      popover: {
        title: t("tour.projectActivities.calendarTitle"),
        description: t("tour.projectActivities.calendarDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='project-activities-grid']",
      popover: {
        title: t("tour.projectActivities.gridTitle"),
        description: t("tour.projectActivities.gridDesc"),
        side: "top",
        align: "center",
      },
    },
  ];
}

export function buildProjectScheduleGanttTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='gantt-toolbar']",
      popover: {
        title: t("tour.projectScheduleGantt.toolbarTitle"),
        description: t("tour.projectScheduleGantt.toolbarDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='gantt-baselines']",
      popover: {
        title: t("tour.projectScheduleGantt.baselinesTitle"),
        description: t("tour.projectScheduleGantt.baselinesDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='gantt-chart']",
      popover: {
        title: t("tour.projectScheduleGantt.chartTitle"),
        description: t("tour.projectScheduleGantt.chartDesc"),
        side: "top",
        align: "center",
      },
    },
    {
      element: "[data-tour='gantt-change-requests']",
      popover: {
        title: t("tour.projectScheduleGantt.changeRequestsTitle"),
        description: t("tour.projectScheduleGantt.changeRequestsDesc"),
        side: "top",
        align: "start",
      },
    },
  ];
}

export function buildProjectDataHubTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='project-data-hub-cards']",
      popover: {
        title: t("tour.projectDataHub.cardsTitle"),
        description: t("tour.projectDataHub.cardsDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='project-data-hub-assignments']",
      popover: {
        title: t("tour.projectDataHub.assignmentsTitle"),
        description: t("tour.projectDataHub.assignmentsDesc"),
        side: "top",
        align: "start",
      },
    },
    {
      element: "[data-tour='project-data-hub-tables']",
      popover: {
        title: t("tour.projectDataHub.tablesTitle"),
        description: t("tour.projectDataHub.tablesDesc"),
        side: "top",
        align: "start",
      },
    },
  ];
}

export function buildProjectSchemaSetupTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='schema-setup-header']",
      popover: {
        title: t("tour.projectSchemaSetup.headerTitle"),
        description: t("tour.projectSchemaSetup.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='schema-setup-tables']",
      popover: {
        title: t("tour.projectSchemaSetup.tablesTitle"),
        description: t("tour.projectSchemaSetup.tablesDesc"),
        side: "top",
        align: "start",
      },
    },
  ];
}

export function buildProjectDataTableTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='data-table-header']",
      popover: {
        title: t("tour.projectDataTable.headerTitle"),
        description: t("tour.projectDataTable.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='data-table-toolbar']",
      popover: {
        title: t("tour.projectDataTable.toolbarTitle"),
        description: t("tour.projectDataTable.toolbarDesc"),
        side: "bottom",
        align: "end",
      },
    },
    {
      element: "[data-tour='data-table-grid']",
      popover: {
        title: t("tour.projectDataTable.gridTitle"),
        description: t("tour.projectDataTable.gridDesc"),
        side: "top",
        align: "center",
      },
    },
  ];
}

export function buildDailyReportEditTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='daily-report-approval-status']",
      popover: {
        title: t("tour.projectDailyReportEdit.approvalTitle"),
        description: t("tour.projectDailyReportEdit.approvalDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='daily-report-header']",
      popover: {
        title: t("tour.projectDailyReportEdit.headerTitle"),
        description: t("tour.projectDailyReportEdit.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='daily-report-save-header']",
      popover: {
        title: t("tour.projectDailyReportEdit.saveTitle"),
        description: t("tour.projectDailyReportEdit.saveDesc"),
        side: "bottom",
        align: "end",
      },
    },
    {
      element: "[data-tour='daily-report-tabs']",
      popover: {
        title: t("tour.projectDailyReportEdit.tabsTitle"),
        description: t("tour.projectDailyReportEdit.tabsDesc"),
        side: "top",
        align: "start",
      },
    },
  ];
}

export function buildExecutionLocationsTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='execution-locations-header']",
      popover: {
        title: t("tour.projectExecutionLocations.headerTitle"),
        description: t("tour.projectExecutionLocations.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='execution-locations-toolbar']",
      popover: {
        title: t("tour.projectExecutionLocations.toolbarTitle"),
        description: t("tour.projectExecutionLocations.toolbarDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='execution-locations-tree']",
      popover: {
        title: t("tour.projectExecutionLocations.treeTitle"),
        description: t("tour.projectExecutionLocations.treeDesc"),
        side: "top",
        align: "start",
      },
    },
  ];
}

export function buildProjectWeatherTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='project-weather-header']",
      popover: {
        title: t("tour.projectWeather.headerTitle"),
        description: t("tour.projectWeather.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='project-weather-grid']",
      popover: {
        title: t("tour.projectWeather.gridTitle"),
        description: t("tour.projectWeather.gridDesc"),
        side: "top",
        align: "center",
      },
    },
  ];
}

export function buildProjectBarriersTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='project-barriers-header']",
      popover: {
        title: t("tour.projectBarriers.headerTitle"),
        description: t("tour.projectBarriers.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='project-barriers-grid']",
      popover: {
        title: t("tour.projectBarriers.gridTitle"),
        description: t("tour.projectBarriers.gridDesc"),
        side: "top",
        align: "center",
      },
    },
  ];
}

export function buildProjectSubcontractorsTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='subcontractors-header']",
      popover: {
        title: t("tour.projectSubcontractors.headerTitle"),
        description: t("tour.projectSubcontractors.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='subcontractors-kpi']",
      popover: {
        title: t("tour.projectSubcontractors.kpiTitle"),
        description: t("tour.projectSubcontractors.kpiDesc"),
        side: "bottom",
        align: "center",
      },
    },
    {
      element: "[data-tour='subcontractors-filters']",
      popover: {
        title: t("tour.projectSubcontractors.filtersTitle"),
        description: t("tour.projectSubcontractors.filtersDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='subcontractors-table']",
      popover: {
        title: t("tour.projectSubcontractors.tableTitle"),
        description: t("tour.projectSubcontractors.tableDesc"),
        side: "top",
        align: "center",
      },
    },
  ];
}

export function buildProjectSubcontractorDetailTour(t: TFunction): TourStepConfig[] {
  return [
    {
      element: "[data-tour='subcontractor-detail-header']",
      popover: {
        title: t("tour.projectSubcontractorDetail.headerTitle"),
        description: t("tour.projectSubcontractorDetail.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='subcontractor-detail-tabs']",
      popover: {
        title: t("tour.projectSubcontractorDetail.tabsTitle"),
        description: t("tour.projectSubcontractorDetail.tabsDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='subcontractor-detail-panel']",
      popover: {
        title: t("tour.projectSubcontractorDetail.panelTitle"),
        description: t("tour.projectSubcontractorDetail.panelDesc"),
        side: "top",
        align: "start",
      },
    },
  ];
}

export interface ProjectStakeholdersTourCallbacks {
  onSelectAnalyticsTab?: (tab: "role-status" | "coverage" | "completeness" | "matrix") => void;
}

export function buildProjectStakeholdersTour(
  t: TFunction,
  callbacks?: ProjectStakeholdersTourCallbacks,
): TourStepConfig[] {
  return [
    {
      element: "[data-tour='stakeholders-header']",
      popover: {
        title: t("tour.projectStakeholders.headerTitle"),
        description: t("tour.projectStakeholders.headerDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='stakeholders-export']",
      popover: {
        title: t("tour.projectStakeholders.exportTitle"),
        description: t("tour.projectStakeholders.exportDesc"),
        side: "bottom",
        align: "end",
      },
    },
    {
      element: "[data-tour='stakeholders-kpi']",
      popover: {
        title: t("tour.projectStakeholders.kpiTitle"),
        description: t("tour.projectStakeholders.kpiDesc"),
        side: "bottom",
        align: "center",
      },
    },
    {
      element: "[data-tour='stakeholders-tab-role-status']",
      popover: {
        title: t("tour.projectStakeholders.roleStatusTitle"),
        description: t("tour.projectStakeholders.roleStatusDesc"),
        side: "bottom",
        align: "start",
      },
      onHighlight: () => callbacks?.onSelectAnalyticsTab?.("role-status"),
    },
    {
      element: "[data-tour='stakeholders-tab-coverage']",
      popover: {
        title: t("tour.projectStakeholders.coverageTitle"),
        description: t("tour.projectStakeholders.coverageDesc"),
        side: "bottom",
        align: "start",
      },
      onHighlight: () => callbacks?.onSelectAnalyticsTab?.("coverage"),
    },
    {
      element: "[data-tour='stakeholders-tab-completeness']",
      popover: {
        title: t("tour.projectStakeholders.completenessTitle"),
        description: t("tour.projectStakeholders.completenessDesc"),
        side: "bottom",
        align: "start",
      },
      onHighlight: () => callbacks?.onSelectAnalyticsTab?.("completeness"),
    },
    {
      element: "[data-tour='stakeholders-tab-matrix']",
      popover: {
        title: t("tour.projectStakeholders.matrixTitle"),
        description: t("tour.projectStakeholders.matrixDesc"),
        side: "bottom",
        align: "start",
      },
      onHighlight: () => callbacks?.onSelectAnalyticsTab?.("matrix"),
    },
    {
      element: "[data-tour='stakeholders-filters']",
      popover: {
        title: t("tour.projectStakeholders.filtersTitle"),
        description: t("tour.projectStakeholders.filtersDesc"),
        side: "bottom",
        align: "start",
      },
    },
    {
      element: "[data-tour='stakeholders-table']",
      popover: {
        title: t("tour.projectStakeholders.tableTitle"),
        description: t("tour.projectStakeholders.tableDesc"),
        side: "top",
        align: "center",
      },
    },
    {
      element: "[data-tour='stakeholders-comm-plans']",
      popover: {
        title: t("tour.projectStakeholders.commPlansTitle"),
        description: t("tour.projectStakeholders.commPlansDesc"),
        side: "top",
        align: "start",
      },
    },
    {
      element: "[data-tour='stakeholders-form-identity']",
      popover: {
        title: t("tour.projectStakeholders.formIdentityTitle"),
        description: t("tour.projectStakeholders.formIdentityDesc"),
        side: "top",
        align: "start",
      },
    },
    {
      element: "[data-tour='stakeholders-form-owner']",
      popover: {
        title: t("tour.projectStakeholders.formOwnerTitle"),
        description: t("tour.projectStakeholders.formOwnerDesc"),
        side: "top",
        align: "start",
      },
    },
  ];
}
