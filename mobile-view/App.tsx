import 'react-native-gesture-handler';
import React, { useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { rootNavigationRef } from './src/navigation/navigationRef';
import MainTabs from './src/navigation/MainTabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { View, ActivityIndicator, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { stopDayTracking } from './src/services/tracking';
import LoginScreen from './src/screens/Auth/LoginScreen';
import FirstTimeAttendanceScreen from './src/screens/Attendance/FirstTimeAttendanceScreen';
import CheckInGate from './src/components/CheckInGate';
import TermsGate from './src/components/TermsGate';
import DashboardScreen from './src/screens/Dashboard/DashboardScreen';
import DCCaptureScreen from './src/screens/DC/DCCaptureScreen';
import DCListScreen from './src/screens/DC/DCListScreen';
import DCHubScreen from './src/screens/DC/DCHubScreen';
import DCClosedScreen from './src/screens/DC/DCClosedScreen';
import DCCompletedScreen from './src/screens/DC/DCCompletedScreen';
import PaymentListScreen from './src/screens/Payments/PaymentListScreen';
import ExpenseListScreen from './src/screens/Expenses/ExpenseListScreen';
import ExpenseCreateScreen from './src/screens/Expenses/ExpenseCreateScreen';
import { AdvanceRequestScreen, AdvanceStatusScreen, AdvanceHistoryScreen, AdvanceApprovalsScreen } from './src/screens/Advance/AdvanceScreens';
import ExpenseEditScreen from './src/screens/Expenses/ExpenseEditScreen';
import ExpensePendingScreen from './src/screens/Expenses/ExpensePendingScreen';
import ExpenseFinancePendingScreen from './src/screens/Expenses/ExpenseFinancePendingScreen';
import ExpenseMyScreen from './src/screens/Expenses/ExpenseMyScreen';
import ExpenseManagerUpdateScreen from './src/screens/Expenses/ExpenseManagerUpdateScreen';
import LeaveListScreen from './src/screens/Leaves/LeaveListScreen';
import LeadsListScreen from './src/screens/Leads/LeadsListScreen';
import LeadAddNewSchoolScreen from './src/screens/Leads/LeadAddNewSchoolScreen';
import LeadAddRenewalScreen from './src/screens/Leads/LeadAddRenewalScreen';
import MySchoolsScreen from './src/screens/Leads/MySchoolsScreen';
import LeadFollowupScreen from './src/screens/Leads/LeadFollowupScreen';
import LeadEditScreen from './src/screens/Leads/LeadEditScreen';
import LeadCloseScreen from './src/screens/Leads/LeadCloseScreen';
import SchoolVisitScreen from './src/screens/Visits/SchoolVisitScreen';
import DCCreateScreen from './src/screens/DC/DCCreateScreen';
import DCCreateSaleScreen from './src/screens/DC/DCCreateSaleScreen';
import DCSavedScreen from './src/screens/DC/DCSavedScreen';
import DCPendingScreen from './src/screens/DC/DCPendingScreen';
import DCPendingOpenScreen from './src/screens/DC/DCPendingOpenScreen';
import DCAdminMyScreen from './src/screens/DC/DCAdminMyScreen';
import DCEditScreen from './src/screens/DC/DCEditScreen';
import DCManagerScreen from './src/screens/DC/DCManagerScreen';
import DCClientScreen from './src/screens/DC/DCClientScreen';
import ModuleHubScreen from './src/screens/Navigation/ModuleHubScreen';
import DCRequestSummaryScreen from './src/screens/DC/DCRequestSummaryScreen';
import ClientEditPOScreen from './src/screens/Clients/ClientEditPOScreen';
import DCEmpScreen from './src/screens/DC/DCEmpScreen';
import EmployeeNewScreen from './src/screens/Employees/EmployeeNewScreen';
import EmployeeEditScreen from './src/screens/Employees/EmployeeEditScreen';
import EmployeeDetailsScreen from './src/screens/Employees/EmployeeDetailsScreen';
import EmployeesActiveScreen from './src/screens/Employees/EmployeesActiveScreen';
import EmployeesInactiveScreen from './src/screens/Employees/EmployeesInactiveScreen';
import EmployeesLeavesScreen from './src/screens/Employees/EmployeesLeavesScreen';
import ExecutiveManagersScreen from './src/screens/ExecutiveManagers/ExecutiveManagersScreen';
import ExecutiveManagerNewScreen from './src/screens/ExecutiveManagers/ExecutiveManagerNewScreen';
import ExecutiveManagerDashboardScreen from './src/screens/ExecutiveManagers/ExecutiveManagerDashboardScreen';
import HierarchyDashboardScreen from './src/screens/Hierarchy/HierarchyDashboardScreen';
import HierarchyAssignScreen from './src/screens/Hierarchy/HierarchyAssignScreen';
import MoveZoneScreen from './src/screens/Hierarchy/MoveZoneScreen';
import MyZonesScreen from './src/screens/Hierarchy/MyZonesScreen';
import MyTargetsScreen from './src/screens/Targets/MyTargetsScreen';
import TeamTargetsScreen from './src/screens/Targets/TeamTargetsScreen';
import SchoolTrainingsScreen from './src/screens/Training/SchoolTrainingsScreen';
import ProductManagerScreen from './src/screens/ProductManager/ProductManagerScreen';
import ProductManagerAssignScreen from './src/screens/ProductManager/ProductManagerAssignScreen';
import ExecutiveManagerLeavesScreen from './src/screens/ExecutiveManagers/ExecutiveManagerLeavesScreen';
import POChangeRequestsScreen from './src/screens/ExecutiveManagers/POChangeRequestsScreen';
import POChangeRequestDetailScreen from './src/screens/ExecutiveManagers/POChangeRequestDetailScreen';
import LeavesPendingScreen from './src/screens/Leaves/LeavesPendingScreen';
import LeavesReportScreen from './src/screens/Leaves/LeavesReportScreen';
import LeaveRequestScreen from './src/screens/Leaves/LeaveRequestScreen';
import LeavesApprovedScreen from './src/screens/Leaves/LeavesApprovedScreen';
import TrainingListScreen from './src/screens/Training/TrainingListScreen';
import TrainingDashboardScreen from './src/screens/Training/TrainingDashboardScreen';
import TrainingEditScreen from './src/screens/Training/TrainingEditScreen';
import TrainersNewScreen from './src/screens/Training/TrainersNewScreen';
import TrainersEditScreen from './src/screens/Training/TrainersEditScreen';
import TrainersActiveScreen from './src/screens/Training/TrainersActiveScreen';
import TrainersInactiveScreen from './src/screens/Training/TrainersInactiveScreen';
import ServicesListScreen from './src/screens/Training/ServicesListScreen';
import ServiceEditScreen from './src/screens/Training/ServiceEditScreen';
import TrainingTrainerMyScreen from './src/screens/Training/TrainingTrainerMyScreen';
import TrainingTrainerCompletedScreen from './src/screens/Training/TrainingTrainerCompletedScreen';
import WarehouseInventoryItemsScreen from './src/screens/Warehouse/WarehouseInventoryItemsScreen';
import WarehouseInventoryItemNewScreen from './src/screens/Warehouse/WarehouseInventoryItemNewScreen';
import WarehouseInventoryItemEditScreen from './src/screens/Warehouse/WarehouseInventoryItemEditScreen';
import WarehouseStockScreen from './src/screens/Warehouse/WarehouseStockScreen';
import WarehouseStockAddScreen from './src/screens/Warehouse/WarehouseStockAddScreen';
import WarehouseStockApprovalsScreen from './src/screens/Warehouse/WarehouseStockApprovalsScreen';
import WarehouseDCAtWarehouseScreen from './src/screens/Warehouse/WarehouseDCAtWarehouseScreen';
import WarehouseDCAtWarehouseDetailScreen from './src/screens/Warehouse/WarehouseDCAtWarehouseDetailScreen';
import WarehouseCompletedDCScreen from './src/screens/Warehouse/WarehouseCompletedDCScreen';
import WarehouseHoldDCScreen from './src/screens/Warehouse/WarehouseHoldDCScreen';
import WarehouseDCListedScreen from './src/screens/Warehouse/WarehouseDCListedScreen';
import WarehouseSearchDCScreen from './src/screens/Warehouse/WarehouseSearchDCScreen';
import DCTermWiseScreen from './src/screens/DC/DCTermWiseScreen';
import DCTermWiseRequestDCScreen from './src/screens/DC/DCTermWiseRequestDCScreen';
import ProductsListScreen from './src/screens/Products/ProductsListScreen';
import ProductNewScreen from './src/screens/Products/ProductNewScreen';
import ProductEditScreen from './src/screens/Products/ProductEditScreen';
import SalesScreen from './src/screens/Sales/SalesScreen';
import ClientsClosedSalesScreen from './src/screens/Clients/ClientsClosedSalesScreen';
import InventoryScreen from './src/screens/Inventory/InventoryScreen';
import ReturnsEmployeeScreen from './src/screens/Returns/ReturnsEmployeeScreen';
import StockReturnAddScreen from './src/screens/Returns/StockReturnAddScreen';
import ReturnsWarehouseScreen from './src/screens/Returns/ReturnsWarehouseScreen';
import ReturnsWarehouseExecutiveScreen from './src/screens/Returns/ReturnsWarehouseExecutiveScreen';
import StockReturnWarehouseVerifyScreen from './src/screens/Returns/StockReturnWarehouseVerifyScreen';
import ReturnsWarehouseManagerScreen from './src/screens/Returns/ReturnsWarehouseManagerScreen';
import StockReturnWarehouseManagerReviewScreen from './src/screens/Returns/StockReturnWarehouseManagerReviewScreen';
import ReturnsAdminScreen from './src/screens/Returns/ReturnsAdminScreen';
import SamplesRequestScreen from './src/screens/Samples/SamplesRequestScreen';
import ExecutivesAssignAreasScreen from './src/screens/Executives/ExecutivesAssignAreasScreen';
import PaymentAddScreen from './src/screens/Payments/PaymentAddScreen';
import PaymentApprovalPendingCashScreen from './src/screens/Payments/PaymentApprovalPendingCashScreen';
import PaymentApprovalPendingCashDetailScreen from './src/screens/Payments/PaymentApprovalPendingCashDetailScreen';
import PaymentApprovalPendingChequesScreen from './src/screens/Payments/PaymentApprovalPendingChequesScreen';
import PaymentApprovalPendingChequesDetailScreen from './src/screens/Payments/PaymentApprovalPendingChequesDetailScreen';
import PaymentApprovedScreen from './src/screens/Payments/PaymentApprovedScreen';
import PaymentDoneScreen from './src/screens/Payments/PaymentDoneScreen';
import SchoolPaymentsScreen from './src/screens/Payments/SchoolPaymentsScreen';
import PaymentHoldScreen from './src/screens/Payments/PaymentHoldScreen';
import PaymentTransactionReportScreen from './src/screens/Payments/PaymentTransactionReportScreen';
import ReportsLeadsScreen from './src/screens/Reports/ReportsLeadsScreen';
import ReportsLeadsOpenScreen from './src/screens/Reports/ReportsLeadsOpenScreen';
import ReportsLeadsFollowupScreen from './src/screens/Reports/ReportsLeadsFollowupScreen';
import ReportsLeadsClosedScreen from './src/screens/Reports/ReportsLeadsClosedScreen';
import ReportsSalesVisitScreen from './src/screens/Reports/ReportsSalesVisitScreen';
import ReportsEmployeeTrackScreen from './src/screens/Reports/ReportsEmployeeTrackScreen';
import ReportsContactQueriesScreen from './src/screens/Reports/ReportsContactQueriesScreen';
import ReportsChangeLogsScreen from './src/screens/Reports/ReportsChangeLogsScreen';
import ReportsStockScreen from './src/screens/Reports/ReportsStockScreen';
import ReportsDCScreen from './src/screens/Reports/ReportsDCScreen';
import ReportsReturnsScreen from './src/screens/Reports/ReportsReturnsScreen';
import ReportsExpensesScreen from './src/screens/Reports/ReportsExpensesScreen';
import ReportsTrainingServiceScreen from './src/screens/Reports/ReportsTrainingServiceScreen';
import DCAdminScreen from './src/screens/DC/DCAdminScreen';
import ExpenseExecutiveManagerPendingScreen from './src/screens/Expenses/ExpenseExecutiveManagerPendingScreen';
import ExpenseDetailScreen from './src/screens/Expenses/ExpenseDetailScreen';
import ExpenseResubmitScreen from './src/screens/Expenses/ExpenseResubmitScreen';
import EmployeesZonesScreen from './src/screens/Employees/EmployeesZonesScreen';
import EmployeesZonesClustersScreen from './src/screens/Employees/EmployeesZonesClustersScreen';
import EmployeesClustersScreen from './src/screens/Employees/EmployeesClustersScreen';
import PartnerStocksScreen from './src/screens/Partner/PartnerStocksScreen';
import PartnerDCsScreen from './src/screens/Partner/PartnerDCsScreen';
import VendorsListScreen from './src/screens/Products/VendorsListScreen';
import VendorNewScreen from './src/screens/Products/VendorNewScreen';
import VendorDetailScreen from './src/screens/Products/VendorDetailScreen';
import VendorAssignCostScreen from './src/screens/Products/VendorAssignCostScreen';
import DeliverablesListScreen from './src/screens/Products/DeliverablesListScreen';
import DeliverableViewScreen from './src/screens/Products/DeliverableViewScreen';
import DeliverableAddScreen from './src/screens/Products/DeliverableAddScreen';
import LeadsRenewalListScreen from './src/screens/Leads/LeadsRenewalListScreen';
import ExecutiveManagerExecutivesScreen from './src/screens/ExecutiveManagers/ExecutiveManagerExecutivesScreen';
import FranchiseDetailScreen from './src/screens/Franchises/FranchiseDetailScreen';
import SettingsPasswordScreen from './src/screens/Settings/SettingsPasswordScreen';
import SettingsExpensesScreen from './src/screens/Settings/SettingsExpensesScreen';
import SettingsUploadScreen from './src/screens/Settings/SettingsUploadScreen';
import SettingsSMSScreen from './src/screens/Settings/SettingsSMSScreen';
import SettingsBackupScreen from './src/screens/Settings/SettingsBackupScreen';
import ExpenseApproversScreen from './src/screens/Expenses/ExpenseApproversScreen';
import MyAttendanceScreen from './src/screens/Attendance/MyAttendanceScreen';
import AttendanceRosterScreen from './src/screens/Attendance/AttendanceRosterScreen';
import FieldDayScreen from './src/screens/Attendance/FieldDayScreen';
import FieldApprovalsScreen from './src/screens/Attendance/FieldApprovalsScreen';
import DistanceExceptionsScreen from './src/screens/Attendance/DistanceExceptionsScreen';
import PjpListScreen from './src/screens/Pjp/PjpListScreen';
import HolidayCalendarScreen from './src/screens/Leaves/HolidayCalendarScreen';
import PjpEditScreen from './src/screens/Pjp/PjpEditScreen';
import PjpDetailScreen from './src/screens/Pjp/PjpDetailScreen';
import EmployeeVerificationScreen from './src/screens/Employees/EmployeeVerificationScreen';
import MyPayslipsScreen from './src/screens/Employees/MyPayslipsScreen';
import CrossSaleLeadsScreen from './src/screens/Leads/CrossSaleLeadsScreen';
import RaiseTicketScreen from './src/screens/Tickets/RaiseTicketScreen';
import ViewTicketsScreen from './src/screens/Tickets/ViewTicketsScreen';
import DCGridScreen from './src/screens/DC/DCGridScreen';
import PayrollScreen from './src/screens/Employees/PayrollScreen';
import FinancePayoutsScreen from './src/screens/Finance/FinancePayoutsScreen';
import SalaryScreen from './src/screens/Employees/SalaryScreen';
import EmployeeHistoryScreen from './src/screens/Employees/EmployeeHistoryScreen';
import MoveSchoolsScreen from './src/screens/Employees/MoveSchoolsScreen';
import ClusterSchoolsScreen from './src/screens/Employees/ClusterSchoolsScreen';
import ChainScreen from './src/screens/Employees/ChainScreen';
import TrainingRequestScreen from './src/screens/Training/TrainingRequestScreen';
import TrainingRequestsReviewScreen from './src/screens/Training/TrainingRequestsReviewScreen';
import SalesCollateralScreen from './src/screens/Collateral/SalesCollateralScreen';
import ReportsOperationalScreen from './src/screens/Reports/ReportsOperationalScreen';
import SettingsRolesScreen from './src/screens/Settings/SettingsRolesScreen';
import MyTripsScreen from './src/screens/Expenses/MyTripsScreen';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { InAppCameraHost } from './src/components/InAppCamera';
import { askAppPermissions } from './src/services/appPermissions';
import { Component } from 'react';

const Stack = createNativeStackNavigator();

class ErrorBoundary extends Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('App crash:', error);
  }

  render() {
    if (this.state.error) {
      return (
        <View style={styles.loadingContainer}>
          <Text style={{ color: '#171717', fontSize: 16, fontWeight: '600', marginBottom: 8 }}>
            Something went wrong
          </Text>
          <Text style={{ color: '#666', textAlign: 'center', paddingHorizontal: 24 }}>
            {this.state.error.message}
          </Text>
          <TouchableOpacity
            style={[styles.logoutHeaderButton, { backgroundColor: '#2563EB', marginTop: 16 }]}
            onPress={() => this.setState({ error: null })}
          >
            <Text style={styles.logoutHeaderText}>Try again</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

function AuthStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Login" component={LoginScreen} />
    </Stack.Navigator>
  );
}

function AuthenticatedStack() {
  const defaultScreenOptions = {
    headerShown: false,
    headerStyle: {
      backgroundColor: '#FFFFFF',
    },
    headerTintColor: '#171717',
    headerTitleStyle: {
      fontWeight: '600' as const,
      fontSize: 17,
    },
    animation: 'slide_from_right' as const,
  };

  return (
    <Stack.Navigator screenOptions={defaultScreenOptions} initialRouteName="MainTabs">
        <Stack.Screen 
          name="FirstTimeAttendance" 
          component={FirstTimeAttendanceScreen} 
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="MainTabs"
          component={MainTabs}
          options={{ headerShown: false, gestureEnabled: false }}
        />
        {/* Alias for deep links / older resets */}
        <Stack.Screen
          name="MainDrawer"
          component={MainTabs}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="Dashboard"
          component={DashboardScreen}
          options={{ headerShown: false }}
        />
        {/* Leads */}
        <Stack.Screen name="LeadsList" component={LeadsListScreen} />
        <Stack.Screen name="MySchools" component={MySchoolsScreen} />
        {/* Add Lead opens the New School form directly (no type chooser). */}
        <Stack.Screen name="LeadAdd" component={LeadAddNewSchoolScreen} />
        <Stack.Screen name="LeadAddNewSchool" component={LeadAddNewSchoolScreen} />
        <Stack.Screen name="LeadAddRenewal" component={LeadAddRenewalScreen} />
        <Stack.Screen name="LeadFollowup" component={LeadFollowupScreen} />
        <Stack.Screen name="LeadEdit" component={LeadEditScreen} />
        <Stack.Screen name="LeadClose" component={LeadCloseScreen} />
        <Stack.Screen name="LeadsRenewalList" component={LeadsRenewalListScreen} />
        <Stack.Screen name="SchoolVisits" component={SchoolVisitScreen} />
        <Stack.Screen name="Visits" component={SchoolVisitScreen} />

        {/* DC Management */}
        <Stack.Screen name="DCHub" component={DCHubScreen} />
        <Stack.Screen name="DCList" component={DCListScreen} />
        <Stack.Screen name="DCCapture" component={DCCaptureScreen} />
        <Stack.Screen name="DCClosed" component={DCClosedScreen} />
        <Stack.Screen name="DCCompleted" component={DCCompletedScreen} />
        <Stack.Screen name="DCCreate" component={DCCreateScreen} />
        <Stack.Screen name="DCCreateSale" component={DCCreateSaleScreen} />
        <Stack.Screen name="DCSaved" component={DCSavedScreen} />
        <Stack.Screen name="DCPending" component={DCPendingScreen} />
        <Stack.Screen name="DCPendingOpen" component={DCPendingOpenScreen} />
        <Stack.Screen name="DCAdminMy" component={DCAdminMyScreen} />
        <Stack.Screen name="DCEdit" component={DCEditScreen} />
        <Stack.Screen name="DCManager" component={DCManagerScreen} />
        <Stack.Screen name="DCClient" component={DCClientScreen} />
        <Stack.Screen name="ModuleHub" component={ModuleHubScreen} />
        <Stack.Screen name="DCRequestSummary" component={DCRequestSummaryScreen} />
        <Stack.Screen name="ClientEditPO" component={ClientEditPOScreen} />
        <Stack.Screen name="DCEmp" component={DCEmpScreen} />
        <Stack.Screen name="DCAdmin" component={DCAdminScreen} />

        {/* Employees */}
        <Stack.Screen name="EmployeeNew" component={EmployeeNewScreen} />
        <Stack.Screen name="EmployeeEdit" component={EmployeeEditScreen} />
        <Stack.Screen name="EmployeeDetails" component={EmployeeDetailsScreen} />
        <Stack.Screen name="EmployeesZones" component={EmployeesZonesScreen} />
        <Stack.Screen name="EmployeesZonesClusters" component={EmployeesZonesClustersScreen} />
        <Stack.Screen name="EmployeesClusters" component={EmployeesClustersScreen} />
        <Stack.Screen name="EmployeesActive" component={EmployeesActiveScreen} />
        <Stack.Screen name="EmployeesInactive" component={EmployeesInactiveScreen} />
        <Stack.Screen name="EmployeesLeaves" component={EmployeesLeavesScreen} />
        
        {/* Executive Managers */}
        <Stack.Screen name="ExecutiveManagers" component={ExecutiveManagersScreen} />
        <Stack.Screen name="ExecutiveManagerNew" component={ExecutiveManagerNewScreen} />
        <Stack.Screen name="ExecutiveManagerDashboard" component={ExecutiveManagerDashboardScreen} />
        <Stack.Screen name="HierarchyDashboard" component={HierarchyDashboardScreen} />
        <Stack.Screen name="HierarchyAssign" component={HierarchyAssignScreen} />
        <Stack.Screen name="MoveZone" component={MoveZoneScreen} />
        <Stack.Screen name="MyZones" component={MyZonesScreen} />
        <Stack.Screen name="MyTargets" component={MyTargetsScreen} />
        <Stack.Screen name="TeamTargets" component={TeamTargetsScreen} />
        <Stack.Screen name="SchoolTrainings" component={SchoolTrainingsScreen} />
        <Stack.Screen name="ProductManager" component={ProductManagerScreen} />
        <Stack.Screen name="ProductManagerAssign" component={ProductManagerAssignScreen} />
        <Stack.Screen name="ExecutiveManagerLeaves" component={ExecutiveManagerLeavesScreen} />
        <Stack.Screen name="POChangeRequests" component={POChangeRequestsScreen} />
        <Stack.Screen name="POChangeRequestDetail" component={POChangeRequestDetailScreen} />
        <Stack.Screen name="ExecutiveManagerExecutives" component={ExecutiveManagerExecutivesScreen} />

        {/* Leave Management */}
        <Stack.Screen name="LeavesPending" component={LeavesPendingScreen} />
        <Stack.Screen name="LeavesReport" component={LeavesReportScreen} />
        <Stack.Screen name="LeaveRequest" component={LeaveRequestScreen} />
        <Stack.Screen name="LeavesApproved" component={LeavesApprovedScreen} />
        
        {/* Training & Services */}
        <Stack.Screen name="TrainingList" component={TrainingListScreen} />
        <Stack.Screen name="TrainingDashboard" component={TrainingDashboardScreen} />
        <Stack.Screen name="TrainingEdit" component={TrainingEditScreen} />
        <Stack.Screen name="TrainersNew" component={TrainersNewScreen} />
        <Stack.Screen name="TrainersEdit" component={TrainersEditScreen} />
        <Stack.Screen name="TrainersActive" component={TrainersActiveScreen} />
        <Stack.Screen name="TrainersInactive" component={TrainersInactiveScreen} />
        <Stack.Screen name="ServicesList" component={ServicesListScreen} />
        <Stack.Screen name="ServiceEdit" component={ServiceEditScreen} />
        <Stack.Screen name="TrainingTrainerMy" component={TrainingTrainerMyScreen} />
        <Stack.Screen name="TrainingTrainerCompleted" component={TrainingTrainerCompletedScreen} />
        
        {/* Warehouse */}
        <Stack.Screen name="WarehouseInventoryItems" component={WarehouseInventoryItemsScreen} />
        <Stack.Screen name="WarehouseInventoryItemNew" component={WarehouseInventoryItemNewScreen} />
        <Stack.Screen name="WarehouseInventoryItemEdit" component={WarehouseInventoryItemEditScreen} />
        <Stack.Screen name="WarehouseStock" component={WarehouseStockScreen} />
        <Stack.Screen name="WarehouseStockAdd" component={WarehouseStockAddScreen} />
        <Stack.Screen name="WarehouseStockApprovals" component={WarehouseStockApprovalsScreen} />
        <Stack.Screen name="WarehouseDCAtWarehouse" component={WarehouseDCAtWarehouseScreen} />
        <Stack.Screen name="WarehouseDCAtWarehouseDetail" component={WarehouseDCAtWarehouseDetailScreen} />
        <Stack.Screen name="WarehouseCompletedDC" component={WarehouseCompletedDCScreen} />
        <Stack.Screen name="WarehouseHoldDC" component={WarehouseHoldDCScreen} />
        <Stack.Screen name="WarehouseDCListed" component={WarehouseDCListedScreen} />
        <Stack.Screen name="WarehouseSearchDC" component={WarehouseSearchDCScreen} />
        
        {/* Term-Wise DC */}
        <Stack.Screen name="DCTermWise" component={DCTermWiseScreen} />
        <Stack.Screen name="DCTermWiseRequestDC" component={DCTermWiseRequestDCScreen} />
        
        {/* Payments */}
        <Stack.Screen name="PaymentList" component={PaymentListScreen} />
        <Stack.Screen name="PaymentAdd" component={PaymentAddScreen} />
        <Stack.Screen name="PaymentTransactionReport" component={PaymentTransactionReportScreen} />
        <Stack.Screen name="PaymentApprovalPendingCash" component={PaymentApprovalPendingCashScreen} />
        <Stack.Screen name="PaymentApprovalPendingCashDetail" component={PaymentApprovalPendingCashDetailScreen} />
        <Stack.Screen name="PaymentApprovalPendingCheques" component={PaymentApprovalPendingChequesScreen} />
        <Stack.Screen name="PaymentApprovalPendingChequesDetail" component={PaymentApprovalPendingChequesDetailScreen} />
        <Stack.Screen name="PaymentApproved" component={PaymentApprovedScreen} />
        <Stack.Screen name="PaymentDone" component={PaymentDoneScreen} />
        <Stack.Screen name="SchoolPayments" component={SchoolPaymentsScreen} />
        <Stack.Screen name="PaymentHold" component={PaymentHoldScreen} />
        
        {/* Expenses */}
        <Stack.Screen name="AdvanceRequest" component={AdvanceRequestScreen} />
        <Stack.Screen name="AdvanceStatus" component={AdvanceStatusScreen} />
        <Stack.Screen name="AdvanceHistory" component={AdvanceHistoryScreen} />
        <Stack.Screen name="AdvanceApprovals" component={AdvanceApprovalsScreen} />
        <Stack.Screen name="ExpenseList" component={ExpenseListScreen} />
        <Stack.Screen name="ExpenseCreate" component={ExpenseCreateScreen} />
        <Stack.Screen name="ExpenseEdit" component={ExpenseEditScreen} />
        <Stack.Screen name="ExpensePending" component={ExpensePendingScreen} />
        <Stack.Screen name="ExpenseFinancePending" component={ExpenseFinancePendingScreen} />
        <Stack.Screen name="ExpenseMy" component={ExpenseMyScreen} />
        <Stack.Screen name="ExpenseManagerUpdate" component={ExpenseManagerUpdateScreen} />
        <Stack.Screen name="ExpenseExecutiveManagerPending" component={ExpenseExecutiveManagerPendingScreen} />
        <Stack.Screen name="ExpenseDetail" component={ExpenseDetailScreen} />
        <Stack.Screen name="ExpenseResubmit" component={ExpenseResubmitScreen} />

        {/* Reports */}
        <Stack.Screen name="ReportsLeads" component={ReportsLeadsScreen} />
        <Stack.Screen name="ReportsLeadsOpen" component={ReportsLeadsOpenScreen} />
        <Stack.Screen name="ReportsLeadsFollowup" component={ReportsLeadsFollowupScreen} />
        <Stack.Screen name="ReportsLeadsClosed" component={ReportsLeadsClosedScreen} />
        <Stack.Screen name="ReportsSalesVisit" component={ReportsSalesVisitScreen} />
        <Stack.Screen name="ReportsEmployeeTrack" component={ReportsEmployeeTrackScreen} />
        <Stack.Screen name="ReportsContactQueries" component={ReportsContactQueriesScreen} />
        <Stack.Screen name="ReportsChangeLogs" component={ReportsChangeLogsScreen} />
        <Stack.Screen name="ReportsStock" component={ReportsStockScreen} />
        <Stack.Screen name="ReportsDC" component={ReportsDCScreen} />
        <Stack.Screen name="ReportsReturns" component={ReportsReturnsScreen} />
        <Stack.Screen name="ReportsExpenses" component={ReportsExpensesScreen} />
        <Stack.Screen name="ReportsTrainingService" component={ReportsTrainingServiceScreen} />
        
        {/* Products */}
        <Stack.Screen name="ProductsList" component={ProductsListScreen} />
        <Stack.Screen name="ProductNew" component={ProductNewScreen} />
        <Stack.Screen name="ProductEdit" component={ProductEditScreen} />
        <Stack.Screen name="VendorsList" component={VendorsListScreen} />
        <Stack.Screen name="VendorNew" component={VendorNewScreen} />
        <Stack.Screen name="VendorDetail" component={VendorDetailScreen} />
        <Stack.Screen name="VendorAssignCost" component={VendorAssignCostScreen} />
        <Stack.Screen name="DeliverablesList" component={DeliverablesListScreen} />
        <Stack.Screen name="DeliverableView" component={DeliverableViewScreen} />
        <Stack.Screen name="DeliverableAdd" component={DeliverableAddScreen} />

        {/* Partner */}
        <Stack.Screen name="PartnerStocks" component={PartnerStocksScreen} />
        <Stack.Screen name="PartnerDCs" component={PartnerDCsScreen} />

        {/* Franchises */}
        <Stack.Screen name="FranchiseDetail" component={FranchiseDetailScreen} />

        {/* Sales */}
        <Stack.Screen name="Sales" component={SalesScreen} />
        
        {/* Inventory */}
        <Stack.Screen name="Inventory" component={InventoryScreen} />
        
        {/* Returns */}
        <Stack.Screen name="ReturnsEmployee" component={ReturnsEmployeeScreen} />
        <Stack.Screen name="ReturnsExecutive" component={ReturnsEmployeeScreen} />
        <Stack.Screen name="StockReturnAdd" component={StockReturnAddScreen} />
        <Stack.Screen name="ReturnsWarehouse" component={ReturnsWarehouseScreen} />
        <Stack.Screen name="ReturnsWarehouseExecutive" component={ReturnsWarehouseExecutiveScreen} />
        <Stack.Screen name="StockReturnWarehouseVerify" component={StockReturnWarehouseVerifyScreen} />
        <Stack.Screen name="ReturnsWarehouseManager" component={ReturnsWarehouseManagerScreen} />
        <Stack.Screen name="ReturnsAdmin" component={ReturnsAdminScreen} />
        <Stack.Screen name="StockReturnWarehouseManagerReview" component={StockReturnWarehouseManagerReviewScreen} />        
        {/* Clients (Executive Manager PO Edit) */}
        <Stack.Screen name="ClientsClosedSales" component={ClientsClosedSalesScreen} />
        
        {/* Samples */}
        <Stack.Screen name="SamplesRequest" component={SamplesRequestScreen} />
        
        {/* Executives */}
        <Stack.Screen name="ExecutivesAssignAreas" component={ExecutivesAssignAreasScreen} />
        
        {/* Settings */}
        <Stack.Screen name="SettingsPassword" component={SettingsPasswordScreen} />
        <Stack.Screen name="SettingsUpload" component={SettingsUploadScreen} />
        <Stack.Screen name="SettingsSMS" component={SettingsSMSScreen} />
        <Stack.Screen name="SettingsBackup" component={SettingsBackupScreen} />
        <Stack.Screen name="SettingsExpenses" component={SettingsExpensesScreen} />

        {/* Leaves */}
        <Stack.Screen name="LeaveList" component={LeaveListScreen} />
        <Stack.Screen name="ExpenseApprovers" component={ExpenseApproversScreen} />
        <Stack.Screen name="MyAttendance" component={MyAttendanceScreen} />
        <Stack.Screen name="AttendanceRoster" component={AttendanceRosterScreen} />
        <Stack.Screen name="FieldDay" component={FieldDayScreen} />
        <Stack.Screen name="FieldApprovals" component={FieldApprovalsScreen} />
        <Stack.Screen name="DistanceExceptions" component={DistanceExceptionsScreen} />
        <Stack.Screen name="PjpList" component={PjpListScreen} />
        <Stack.Screen name="HolidayCalendar" component={HolidayCalendarScreen} />
        <Stack.Screen name="PjpEdit" component={PjpEditScreen} />
        <Stack.Screen name="PjpDetail" component={PjpDetailScreen} />
        <Stack.Screen name="EmployeeVerification" component={EmployeeVerificationScreen} />
        <Stack.Screen name="MyPayslips" component={MyPayslipsScreen} />
        <Stack.Screen name="CrossSaleLeads" component={CrossSaleLeadsScreen} />
        <Stack.Screen name="RaiseTicket" component={RaiseTicketScreen} />
        <Stack.Screen name="ViewTickets" component={ViewTicketsScreen} />
        <Stack.Screen name="DCGrid" component={DCGridScreen} />
        <Stack.Screen name="EmployeesPayroll" component={PayrollScreen} />
        <Stack.Screen name="FinancePayouts" component={FinancePayoutsScreen} />
        <Stack.Screen name="FinanceBankSheet" component={FinancePayoutsScreen} />
        <Stack.Screen name="FinanceCreditStatus" component={FinancePayoutsScreen} />
        <Stack.Screen name="FinanceSalarySheet" component={FinancePayoutsScreen} />
        <Stack.Screen name="EmployeesSalary" component={SalaryScreen} />
        <Stack.Screen name="EmployeesHistory" component={EmployeeHistoryScreen} />
        <Stack.Screen name="EmployeesMoveSchools" component={MoveSchoolsScreen} />
        <Stack.Screen name="EmployeesClusterSchools" component={ClusterSchoolsScreen} />
        <Stack.Screen name="EmployeesChain" component={ChainScreen} />
        <Stack.Screen name="TrainingRequest" component={TrainingRequestScreen} />
        <Stack.Screen name="TrainingRequests" component={TrainingRequestsReviewScreen} />
        <Stack.Screen name="SalesCollateral" component={SalesCollateralScreen} />
        <Stack.Screen name="ReportsOperational" component={ReportsOperationalScreen} />
        <Stack.Screen name="SettingsRoles" component={SettingsRolesScreen} />
        <Stack.Screen name="MyTrips" component={MyTripsScreen} />
    </Stack.Navigator>
  );
}

function AppNavigator() {
  const { user, loading } = useAuth();

  useEffect(() => {
    // GPS follows the day: CheckInGate starts it at Start Day and AttendanceCard stops it at End Day.
    if (!user) void stopDayTracking();
    return undefined;
  }, [user]);

  // Camera, location and notifications are asked right after login, not in the middle of a check-in.
  const userId = (user as { _id?: string } | null)?._id;
  useEffect(() => {
    if (userId) void askAppPermissions();
  }, [userId]);

  return (
    <View style={{ flex: 1 }}>
      <NavigationContainer ref={rootNavigationRef}>
        <StatusBar style="dark" />
        {user ? <TermsGate><CheckInGate><AuthenticatedStack /></CheckInGate></TermsGate> : <AuthStack />}
      </NavigationContainer>
      {loading && !user ? (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFillObject, styles.loadingOverlay]}
        >
          <ActivityIndicator size="large" color="#007AFF" />
        </View>
      ) : null}
    </View>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SafeAreaProvider>
        <AuthProvider>
          <AppNavigator />
          <InAppCameraHost />
        </AuthProvider>
      </SafeAreaProvider>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
  },
  loadingOverlay: {
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(245,245,245,0.72)',
  },
  logoutHeaderButton: {
    marginRight: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  logoutHeaderText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
});

