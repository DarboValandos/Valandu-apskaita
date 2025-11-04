export interface Profile {
  id: string;
  first_name: string | null;
  last_name: string | null;
  role: string;
  avatar_url: string | null;
  email: string | null;
  company_id: string | null;
  company_details?: { name: string } | null; // Naudojame šį lauką nuosekliai
  job_title?: string | null;
  phone_number: string; // Naujas laukas
  added_by_user_id?: string | null;
  created_at: string;
  start_date?: string | null;
  annual_leave_days: number; // NEW: Metinė atostogų teisė
  remaining_leave_days: number; // NEW: Likutis atostogų dienų
  individual_weekly_hours_norm: number | null; // NEW: Individuali savaitės valandų norma (jei ne pilnu etatu)
  has_hourly_rate?: boolean; // NEW: Indicates if an employee has any hourly rate set
  projects_worked_on?: { id: string; name: string }[]; // NEW: Pridėti dirbtų projektų sąrašą
  termination_date?: string | null; // NEW: Darbuotojo atleidimo data
}

export interface Company {
  id: string;
  name: string;
  created_at: string;
  added_by_user_id: string | null;
  addedByProfile?: { // Make optional as it's a joined field
    first_name: string | null;
    last_name: string | null;
    email: string | null;
  } | null;
  address: string | null;
  vat_code: string | null;
  company_code: string | null;
  workweek_type: 5 | 6; // NEW: 5 or 6 working days per week
  daily_hours_norm: number; // NEW: Daily working hours norm (e.g., 8)
  annual_leave_days_norm: number; // NEW: Annual leave days norm (20 or 24)
  work_hour_entry_mode: 'half_hour_precision' | 'minute_precision' | 'manual_entry'; // NEW: Work hour entry mode
}

export interface Project {
  id: string;
  name: string;
  description: string | null;
  company_id: string;
  created_at: string; // Pridėtas laukas
  // Nauji laukai projektų valdymui
  client_name: string;
  start_date: string; // ISO date string 'YYYY-MM-DD'
  end_date: string;   // ISO date string 'YYYY-MM-DD'
  status: 'active' | 'completed' | 'on_hold' | 'cancelled'; // Galimi statusai
  progress_percentage: number;
  material_cost: number; // Initial estimate or budgeted amount
  other_cost: number;    // Initial estimate or budgeted amount
  revenue: number;       // Sąmata
  desired_profit_margin: number; // Pageidaujama pelno marža (%)
  total_hours: number; // NEW: Sumines darbo valandos
  total_labor_cost: number; // NEW: Sumines darbo islaidos
}

export interface ProjectExpense {
  id: string;
  project_id: string;
  date: string; // ISO date string 'YYYY-MM-DD'
  amount: number;
  category: string; // Changed from enum to string
  created_at: string;
}

// NEW: ProjectInvoice interface
export interface ProjectInvoice {
  id: string;
  project_id: string;
  invoice_date: string; // ISO date string 'YYYY-MM-DD'
  amount: number;
  created_at: string;
  created_by_user_id: string | null;
}

export interface WorkEntry {
  id: string;
  user_id: string;
  project_id: string | null;
  date: string; // ISO date string 'YYYY-MM-DD'
  hours: number | null;
  entry_type: 'hours' | 'leave' | 'absence' | 'no_show'; // 'Darbo valandos', 'A', 'L', 'N'
  description: string | null;
  created_at: string;
  updated_at: string;
  created_by_user_id: string; // New field
  approved: boolean; // New field
  paid_leave?: boolean; // NEW: Indicates if leave is paid
  projects?: { name: string } | null; // For joining project name
  entry_mode_at_creation: 'half_hour_precision' | 'minute_precision' | 'manual_entry'; // NEW: Mode at the time of entry
  start_time: string | null; // NEW: Start time for manual entry
  end_time: string | null;   // NEW: End time for manual entry
  break_time: string | null; // NEW: Break time for manual entry
}

export interface MonthlyNorm {
  id: string;
  company_id: string;
  year: number;
  month: number;
  hours_norm: number;
  created_at: string;
}

export interface EmployeeSalary {
  id: string;
  user_id: string;
  hourly_rate: number;
  effective_date: string; // ISO date string 'YYYY-MM-DD'
  created_at: string;
  updated_at: string;
}

export interface CompanySubscription {
  id: string;
  company_id: string;
  plan_name: string;
  activated_until: string; // ISO date string 'YYYY-MM-DD'
  created_at: string;
}

export interface SubscriptionOrder {
  id: string;
  company_id: string;
  ordered_by_user_id: string | null;
  order_date: string; // ISO date string
  plan_name: string;
  quantity_months: number;
  status: 'pending' | 'approved' | 'rejected';
  total_amount: number | null;
  payer_company_name: string;
  payer_company_code: string;
  payer_address: string;
  payer_vat_code: string | null;
  payer_email: string;
  created_at: string;
  companies?: { name: string } | null; // For joining company name
  profiles?: { first_name: string | null; last_name: string | null; email: string | null } | null; // For joining ordered_by user details
}

// New analytics types
export interface UserLogin {
  id: string;
  user_id: string;
  login_at: string;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
  profiles?: { first_name: string | null; last_name: string | null; email: string | null } | null;
}

export interface UserActivity {
  id: string;
  user_id: string;
  activity_type: string;
  page_path: string | null;
  feature_name: string | null;
  session_id: string | null;
  duration_seconds: number | null;
  created_at: string;
  profiles?: { first_name: string | null; last_name: string | null; email: string | null } | null;
}

export interface UserAcquisition {
  id: string;
  user_id: string;
  source: string;
  medium: string | null;
  campaign: string | null;
  term: string | null;
  content: string | null;
  referrer_url: string | null;
  created_at: string;
  profiles?: { first_name: string | null; last_name: string | null; email: string | null } | null;
}

export interface AppError {
  id: string;
  user_id: string | null;
  error_message: string;
  error_stack: string | null;
  severity: string | null;
  page_path: string | null;
  created_at: string;
  profiles?: { first_name: string | null; last_name: string | null; email: string | null } | null;
}

export interface UserLocation {
  id: string;
  user_id: string;
  country: string;
  city: string | null;
  region: string | null;
  language: string | null;
  recorded_at: string;
  profiles?: { first_name: string | null; last_name: string | null; email: string | null } | null;
}

// NEW: EmployeeSummary interface
export interface EmployeeSummary {
  id: string;
  employee_id: string;
  month: string; // YYYY-MM format
  company_id: string;
  total_hours: number;
  total_costs: number;
  avg_daily_hours: number;
  assigned_projects: Array<{ id: string; name: string }>;
  created_at: string;
  updated_at: string;
}

// NEW: MonthlyTotals interface
export interface MonthlyTotals {
  id: string;
  month: string; // YYYY-MM format
  company_id: string;
  total_hours: number;
  total_labor_costs: number;
  total_material_costs: number;
  total_other_costs: number;
  total_expenses: number;
  total_revenue: number;
  total_profit: number;
  created_at: string;
  updated_at: string;
}

// NEW: WorkHoursSummary interface
export interface WorkHoursSummary {
  id: string;
  company_id: string;
  employee_id: string;
  project_id: string | null;
  year: number;
  month: number;
  total_hours: number;
  normal_hours: number;
  overtime_hours: number;
  last_updated: string;
}

// NEW: EmployeeProjectMonthlySummary interface
export interface EmployeeProjectMonthlySummary {
  id: string;
  employee_id: string;
  company_id: string;
  project_id: string | null;
  month: string; // YYYY-MM format
  year: number;
  month_num: number;
  total_hours: number;
  normal_hours: number;
  overtime_hours: number;
  total_cost: number;
  has_unspecified_rate: boolean;
  last_updated: string;
  profiles?: { first_name: string | null; last_name: string | null; email: string | null; job_title: string | null } | null; // Joined profile data
  projects?: { name: string } | null; // Joined project name
}