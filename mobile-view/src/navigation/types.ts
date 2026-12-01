export type RootStackParamList = {
  AdvanceRequest: undefined;
  AdvanceStatus: undefined;
  AdvanceHistory: undefined;
  AdvanceApprovals: undefined;
  Login: undefined;
  FirstTimeAttendance: undefined;
  Dashboard: undefined;
  
  // Leads
  LeadsList: undefined;
  LeadAdd: undefined;
  LeadAddNewSchool: undefined;
  LeadAddRenewal: undefined;
  LeadEdit: { id: string };
  LeadFollowup: undefined;
  LeadClose: { id: string };
  SchoolVisits: { leadId?: string; schoolName?: string } | undefined;
  Visits: { leadId?: string; schoolName?: string } | undefined;
  
  // DC Management
  DCCreate: { dealId?: string; mode?: 'raise' | 'update' };
  DCCreateSale: undefined;
  DCClosed: undefined;
  DCSaved: undefined;
  DCPending: undefined;
  DCAdminMy: undefined;
  DCEdit: { id: string };
  DCManager: undefined;
  DCClient: undefined;
  DCRequestSummary: { orderId: string; client?: any };
  ClientEditPO: { orderId: string };
  DCEmp: undefined;
  DCAdmin: undefined;
  DCList: { type?: string };
  DCCapture: { type?: string };
  
  // Employees
  EmployeeNew: undefined;
  EmployeeEdit: { id: string };
  EmployeeDetails: { id: string };
  EmployeesActive: undefined;
  EmployeesInactive: undefined;
  EmployeesLeaves: undefined;
  
  // Executive Managers
  ExecutiveManagers: undefined;
  ExecutiveManagerNew: undefined;
  ExecutiveManagerDashboard: { managerId: string };
  HierarchyDashboard: { level: 'regional-manager' | 'regional-head' | 'national-head'; personId?: string };
  HierarchyAssign: undefined;
  MoveZone: undefined;
  MyZones: undefined;
  MyTargets: undefined;
  TeamTargets: undefined;
  SchoolTrainings: undefined;
  ProductManager: { managerId?: string } | undefined;
  ProductManagerAssign: undefined;
  ExecutiveManagerLeaves: { managerId?: string } | undefined;
  POChangeRequests: undefined;
  POChangeRequestDetail: { orderId: string };
  
  // Leave Management
  LeavesPending: undefined;
  LeavesReport: undefined;
  LeaveRequest: undefined;
  LeavesApproved: undefined;
  
  // Training & Services
  TrainingList: undefined;
  TrainingDashboard: undefined;
  TrainingEdit: { id: string };
  TrainersNew: undefined;
  TrainersEdit: { id: string };
  TrainersActive: undefined;
  TrainersInactive: undefined;
  ServicesList: undefined;
  ServiceEdit: { id: string };
  
  // Warehouse
  WarehouseInventoryItems: undefined;
  WarehouseInventoryItemNew: undefined;
  WarehouseInventoryItemEdit: { id: string };
  WarehouseStock: undefined;
  WarehouseStockAdd: undefined;
  WarehouseStockApprovals: undefined;
  WarehouseDCAtWarehouse: undefined;
  WarehouseDCAtWarehouseDetail: { id: string };
  WarehouseCompletedDC: undefined;
  WarehouseHoldDC: undefined;
  WarehouseDCListed: undefined;
  
  // Stock Returns
  ReturnsEmployee: undefined;
  ReturnsExecutive: undefined;
  ReturnsWarehouse: undefined;
  ReturnsWarehouseExecutive: undefined;
  ReturnsWarehouseManager: undefined;
  ReturnsAdmin: undefined;
  StockReturnAdd: { returnId?: string; dcId?: string; orderId?: string; schoolCode?: string } | undefined;
  StockReturnWarehouseVerify: { returnId: string };
  StockReturnWarehouseManagerReview: { returnId: string };
  
  // Payments
  PaymentList: undefined;
  PaymentAdd: undefined;
  PaymentTransactionReport: undefined;
  PaymentApprovalPendingCash: undefined;
  PaymentApprovalPendingCashDetail: { id: string };
  PaymentApprovalPendingCheques: undefined;
  PaymentApprovalPendingChequesDetail: { id: string };
  PaymentApproved: undefined;
  PaymentDone: undefined;
  SchoolPayments: { schoolCode: string };
  PaymentHold: undefined;
  
  // Expenses
  ExpenseList: { myExpenses?: boolean };
  ExpenseCreate: undefined;
  ExpenseEdit: { id: string };
  ExpensePending: undefined;
  ExpenseFinancePending: undefined;
  ExpenseMy: { view?: 'pending' | 'completed' } | undefined;
  ViewTickets: { view?: 'all' | 'solved' | 'pending' } | undefined;
  RaiseTicket: undefined;
  DCGrid: { dcId?: string; action?: 'new' | 'sub' } | undefined;
  EmployeesPayroll: undefined;
  FinancePayouts: undefined;
  FinanceBankSheet: undefined;
  FinanceCreditStatus: undefined;
  FinanceSalarySheet: undefined;
  EmployeesSalary: undefined;
  EmployeesHistory: undefined;
  EmployeesMoveSchools: undefined;
  EmployeesClusterSchools: { zoneId?: string; clusterId?: string } | undefined;
  EmployeesChain: undefined;
  TrainingRequest: undefined;
  TrainingRequests: undefined;
  SalesCollateral: undefined;
  ReportsOperational: undefined;
  SettingsRoles: undefined;
  MyTrips: undefined;
  ExpenseExecutiveManagerPending: { tab?: 'pending' | 'decided' } | undefined;
  CrossSaleLeads: undefined;
  MyPayslips: undefined;
  EmployeeVerification: undefined;
  AttendanceRoster: undefined;
  MyAttendance: undefined;
  DistanceExceptions: undefined;
  ExpenseApprovers: undefined;
  ExpenseManagerUpdate: { employeeId: string; employeeName?: string };
  
  // Reports
  ReportsLeads: undefined;
  ReportsLeadsOpen: undefined;
  ReportsLeadsFollowup: undefined;
  ReportsLeadsClosed: undefined;
  ReportsSalesVisit: undefined;
  ReportsEmployeeTrack: undefined;
  ReportsContactQueries: undefined;
  ReportsChangeLogs: undefined;
  ReportsStock: undefined;
  ReportsDC: undefined;
  ReportsReturns: undefined;
  ReportsExpenses: undefined;
  ReportsTrainingService: undefined;
  
  // Products
  ProductsList: undefined;
  ProductNew: undefined;
  ProductEdit: { id: string };
  
  // Sales
  Sales: undefined;
  
  // Inventory
  Inventory: undefined;
  
  // Samples
  SamplesRequest: undefined;
  
  // Executives
  ExecutivesAssignAreas: undefined;
  
  // Settings
  SettingsPassword: undefined;
  SettingsUpload: undefined;
  SettingsSMS: undefined;
  SettingsBackup: undefined;
};

