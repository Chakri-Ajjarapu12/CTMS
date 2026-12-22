import {
  BarChart3,
  Bell,
  Bus,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  Compass,
  FileText,
  History,
  IdCard,
  LayoutDashboard,
  MapPin,
  Navigation,
  QrCode,
  Repeat,
  Route,
  Settings,
  UserCheck,
  UserCircle,
  Users,
} from 'lucide-react';

/**
 * Dynamic role-based navigation definitions shared by DesktopSidebar and MobileNavigation.
 * Note: Frontend navigation restrictions are strictly UX; backend RBAC enforces security.
 */
export const ROLE_NAVIGATION = {
  ADMIN: [
    { label: 'Dashboard', to: '/admin/dashboard', icon: LayoutDashboard, mobilePrimary: true },
    { label: 'Vehicle Management', to: '/admin/vehicles', icon: Bus, mobilePrimary: true },
    { label: 'Route Management', to: '/admin/routes', icon: Route, mobilePrimary: true },
    { label: 'Driver Management', to: '/admin/drivers', icon: Users },
    { label: 'Schedule Management', to: '/admin/schedules', icon: CalendarClock },
    { label: 'Transport Applications', to: '/admin/transport-applications', icon: ClipboardList, mobilePrimary: true },
    { label: 'Passengers', to: '/admin/passengers', icon: UserCheck },
    { label: 'Transport Passes', to: '/admin/transport-passes', icon: IdCard },
    { label: 'Pass Verification', to: '/admin/transport-passes/verify', icon: QrCode },
    { label: 'Change Requests', to: '/admin/transport/change-requests', icon: Repeat },
    { label: 'Live Tracking', to: '/admin/live-tracking', icon: MapPin },
    { label: 'Tracking History', to: '/admin/tracking-history', icon: History },
    { label: 'Tracking Settings', to: '/admin/tracking-settings', icon: Settings },
    { label: 'Attendance & Ops', to: '/admin/attendance', icon: ClipboardList },
    { label: 'Attendance Reports', to: '/admin/attendance/reports', icon: FileText },
    { label: 'Analytics', to: '/admin/analytics', icon: BarChart3 },
    { label: 'Reports & Exports', to: '/admin/reports', icon: FileText },
    { label: 'Announcements', to: '/admin/notifications/announcements', icon: Bell },
    { label: 'Notifications', to: '/admin/notifications', icon: Bell },
    { label: 'System Control', to: '/admin/system', icon: Settings },
    { label: 'System Settings', to: '/admin/system/settings', icon: Settings },
  ],
  STUDENT: [
    { label: 'Dashboard', to: '/student/dashboard', icon: LayoutDashboard, mobilePrimary: true },
    { label: 'Transport Portal', to: '/student/transport', icon: Bus, mobilePrimary: true },
    { label: 'Apply Transport', to: '/student/transport/apply', icon: ClipboardList },
    { label: 'My Application', to: '/student/transport/application', icon: ClipboardCheck },
    { label: 'My Transport Pass', to: '/student/transport/pass', icon: QrCode, mobilePrimary: true },
    { label: 'Change Request', to: '/student/transport/change-request', icon: Repeat },
    { label: 'Transport History', to: '/student/transport/history', icon: History },
    { label: 'My Attendance', to: '/student/attendance', icon: UserCheck },
    { label: 'My Schedules', to: '/student/schedules', icon: CalendarClock, mobilePrimary: true },
    { label: 'Bus Routes', to: '/student/routes', icon: Route },
    { label: 'Live Tracking', to: '/student/live-tracking', icon: MapPin },
    { label: 'Notifications', to: '/student/notifications', icon: Bell },
    { label: 'My Profile', to: '/student/profile', icon: UserCircle },
  ],
  DRIVER: [
    { label: 'Dashboard', to: '/driver/dashboard', icon: LayoutDashboard, mobilePrimary: true },
    { label: 'Live Tracking', to: '/driver/tracking', icon: Navigation, mobilePrimary: true },
    { label: 'Trip Attendance', to: '/driver/attendance', icon: UserCheck, mobilePrimary: true },
    { label: 'Attendance History', to: '/driver/attendance/history', icon: History },
    { label: 'Current Trip', to: '/driver/current-trip', icon: MapPin },
    { label: 'My Schedules', to: '/driver/schedules', icon: CalendarClock, mobilePrimary: true },
    { label: 'My Trips', to: '/driver/trips', icon: Compass },
    { label: 'My Availability', to: '/driver/availability', icon: CalendarClock },
    { label: 'Notifications', to: '/driver/notifications', icon: Bell },
    { label: 'My Profile', to: '/driver/profile', icon: UserCircle },
  ],
  STAFF: [
    { label: 'Dashboard', to: '/staff/dashboard', icon: LayoutDashboard, mobilePrimary: true },
    { label: 'Transport Portal', to: '/staff/transport', icon: Bus, mobilePrimary: true },
    { label: 'Live Tracking', to: '/staff/live-tracking', icon: MapPin, mobilePrimary: true },
    { label: 'My Attendance', to: '/staff/attendance', icon: UserCheck },
    { label: 'Notifications', to: '/staff/notifications', icon: Bell },
    { label: 'Apply Transport', to: '/staff/transport/apply', icon: ClipboardList },
    { label: 'My Application', to: '/staff/transport/application', icon: ClipboardCheck },
    { label: 'My Transport Pass', to: '/staff/transport/pass', icon: QrCode, mobilePrimary: true },
    { label: 'Change Request', to: '/staff/transport/change-request', icon: Repeat },
    { label: 'Transport History', to: '/staff/transport/history', icon: History },
    { label: 'My Schedules', to: '/staff/schedules', icon: CalendarClock, mobilePrimary: true },
    { label: 'Bus Routes', to: '/staff/routes', icon: Route },
    { label: 'My Profile', to: '/staff/profile', icon: UserCircle },
  ],
};

export function getNavigationForRole(role) {
  return ROLE_NAVIGATION[String(role || '').toUpperCase()] || [];
}

export function getUserInitials(fullName) {
  if (!fullName) return 'CT';
  const parts = String(fullName).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
