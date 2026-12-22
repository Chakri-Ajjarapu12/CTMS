import { Route, Routes } from 'react-router-dom';
import MainLayout from '../layouts/MainLayout';
import RoleBasedRoute from '../components/auth/RoleBasedRoute';
import Home from '../pages/Home';
import NotFound from '../pages/NotFound';
import Login from '../pages/auth/Login';
import Register from '../pages/auth/Register';
import ForgotPassword from '../pages/auth/ForgotPassword';
import ResetPassword from '../pages/auth/ResetPassword';
import VerifyEmail from '../pages/auth/VerifyEmail';
import RoleDashboardPlaceholder from '../pages/dashboards/RoleDashboardPlaceholder';
import VehicleList from '../pages/admin/vehicles/VehicleList';
import AddVehicle from '../pages/admin/vehicles/AddVehicle';
import EditVehicle from '../pages/admin/vehicles/EditVehicle';
import VehicleDetails from '../pages/admin/vehicles/VehicleDetails';
import VehicleMaintenance from '../pages/admin/vehicles/VehicleMaintenance';
import DriverList from '../pages/admin/drivers/DriverList';
import AddDriver from '../pages/admin/drivers/AddDriver';
import EditDriver from '../pages/admin/drivers/EditDriver';
import DriverDetails from '../pages/admin/drivers/DriverDetails';
import DriverAvailability from '../pages/admin/drivers/DriverAvailability';
import DriverProfile from '../pages/driver/DriverProfile';
import MyTrips from '../pages/driver/MyTrips';
import MyAvailability from '../pages/driver/MyAvailability';
import DriverDashboard from '../pages/driver/DriverDashboard';
import RouteList from '../pages/admin/routes/RouteList';
import AddRoute from '../pages/admin/routes/AddRoute';
import EditRoute from '../pages/admin/routes/EditRoute';
import RouteDetails from '../pages/admin/routes/RouteDetails';
import RouteStops from '../pages/admin/routes/RouteStops';
import RouteMapOverview from '../pages/admin/routes/RouteMapOverview';
import ScheduleList from '../pages/admin/schedules/ScheduleList';
import AddSchedule from '../pages/admin/schedules/AddSchedule';
import EditSchedule from '../pages/admin/schedules/EditSchedule';
import ScheduleDetails from '../pages/admin/schedules/ScheduleDetails';
import ScheduleCalendar from '../pages/admin/schedules/ScheduleCalendar';
import RoleSchedules from '../pages/RoleSchedules';
import TransportPortalOverview from '../pages/transport/TransportPortalOverview';
import TransportApplyPage from '../pages/transport/TransportApplyPage';
import TransportApplicationStatusPage from '../pages/transport/TransportApplicationStatusPage';
import TransportPassPage from '../pages/transport/TransportPassPage';
import TransportHistoryPage from '../pages/transport/TransportHistoryPage';
import TransportChangeRequestPage from '../pages/transport/TransportChangeRequestPage';
import AdminApplicationList from '../pages/admin/transport/AdminApplicationList';
import AdminApplicationDetails from '../pages/admin/transport/AdminApplicationDetails';
import AdminPassengerList from '../pages/admin/transport/AdminPassengerList';
import AdminPassList from '../pages/admin/transport/AdminPassList';
import AdminPassDetails from '../pages/admin/transport/AdminPassDetails';
import AdminPassVerify from '../pages/admin/transport/AdminPassVerify';
import AdminChangeRequests from '../pages/admin/transport/AdminChangeRequests';
import DriverTrackingPage from '../pages/driver/DriverTrackingPage';
import PassengerLiveTrackingPage from '../pages/tracking/PassengerLiveTrackingPage';
import AdminLiveTrackingPage from '../pages/admin/transport/AdminLiveTrackingPage';
import AdminTrackingHistoryPage from '../pages/admin/transport/AdminTrackingHistoryPage';
import AdminTrackingSettingsPage from '../pages/admin/transport/AdminTrackingSettingsPage';
import NotificationCenterPage from '../pages/notifications/NotificationCenterPage';
import AdminAnnouncementsPage from '../pages/admin/operations/AdminAnnouncementsPage';
import DriverAttendancePage from '../pages/driver/DriverAttendancePage';
import DriverAttendanceHistoryPage from '../pages/driver/DriverAttendanceHistoryPage';
import PassengerAttendancePage from '../pages/operations/PassengerAttendancePage';
import AdminAttendanceDashboardPage from '../pages/admin/operations/AdminAttendanceDashboardPage';
import AdminAttendanceReportsPage from '../pages/admin/operations/AdminAttendanceReportsPage';
import AdminSystemOverview from '../pages/admin/system/AdminSystemOverview';
import AdminUsersPage from '../pages/admin/system/AdminUsersPage';
import AdminRolesPage from '../pages/admin/system/AdminRolesPage';
import AdminSettingsPage from '../pages/admin/system/AdminSettingsPage';
import AdminSystemNotificationsPage from '../pages/admin/system/AdminSystemNotificationsPage';
import AdminAuditLogsPage from '../pages/admin/system/AdminAuditLogsPage';
import AdminSystemHealthPage from '../pages/admin/system/AdminSystemHealthPage';
import AdminBackupsPage from '../pages/admin/system/AdminBackupsPage';
import AdminAnalyticsPage from '../pages/admin/system/AdminAnalyticsPage';
import AdminReportsPage from '../pages/admin/system/AdminReportsPage';
import UserProfilePage from '../pages/common/UserProfilePage';
import ActiveRoutesPage from '../pages/transport/ActiveRoutesPage';

/**
 * Centralized application route table with role-based access guards.
 */
export function AppRoutes() {
  return (
    <MainLayout>
      <Routes>
        {/* Public pages */}
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/verify-email" element={<VerifyEmail />} />

        {/* Role-protected dashboard placeholders (full modules begin in Prompt 4) */}
        <Route
          path="/admin/dashboard"
          element={
            <RoleBasedRoute allowedRoles={['ADMIN']}>
              <RoleDashboardPlaceholder expectedRole="ADMIN" />
            </RoleBasedRoute>
          }
        />
        <Route path="/admin/vehicles" element={<RoleBasedRoute allowedRoles={['ADMIN']}><VehicleList /></RoleBasedRoute>} />
        <Route path="/admin/vehicles/add" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AddVehicle /></RoleBasedRoute>} />
        <Route path="/admin/vehicles/:id" element={<RoleBasedRoute allowedRoles={['ADMIN']}><VehicleDetails /></RoleBasedRoute>} />
        <Route path="/admin/vehicles/:id/edit" element={<RoleBasedRoute allowedRoles={['ADMIN']}><EditVehicle /></RoleBasedRoute>} />
        <Route path="/admin/vehicles/:id/maintenance" element={<RoleBasedRoute allowedRoles={['ADMIN']}><VehicleMaintenance /></RoleBasedRoute>} />
        <Route path="/admin/routes" element={<RoleBasedRoute allowedRoles={['ADMIN']}><RouteList /></RoleBasedRoute>} />
        <Route path="/admin/routes/add" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AddRoute /></RoleBasedRoute>} />
        <Route path="/admin/routes/map" element={<RoleBasedRoute allowedRoles={['ADMIN']}><RouteMapOverview /></RoleBasedRoute>} />
        <Route path="/admin/routes/:id/edit" element={<RoleBasedRoute allowedRoles={['ADMIN']}><EditRoute /></RoleBasedRoute>} />
        <Route path="/admin/routes/:id/stops" element={<RoleBasedRoute allowedRoles={['ADMIN']}><RouteStops /></RoleBasedRoute>} />
        <Route path="/admin/routes/:id" element={<RoleBasedRoute allowedRoles={['ADMIN']}><RouteDetails /></RoleBasedRoute>} />
        <Route path="/admin/schedules" element={<RoleBasedRoute allowedRoles={['ADMIN']}><ScheduleList /></RoleBasedRoute>} />
        <Route path="/admin/schedules/add" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AddSchedule /></RoleBasedRoute>} />
        <Route path="/admin/schedules/calendar" element={<RoleBasedRoute allowedRoles={['ADMIN']}><ScheduleCalendar /></RoleBasedRoute>} />
        <Route path="/admin/schedules/assignments" element={<RoleBasedRoute allowedRoles={['ADMIN']}><ScheduleList /></RoleBasedRoute>} />
        <Route path="/admin/schedules/:id/edit" element={<RoleBasedRoute allowedRoles={['ADMIN']}><EditSchedule /></RoleBasedRoute>} />
        <Route path="/admin/schedules/:id" element={<RoleBasedRoute allowedRoles={['ADMIN']}><ScheduleDetails /></RoleBasedRoute>} />
        <Route path="/student/schedules" element={<RoleBasedRoute allowedRoles={['STUDENT']}><RoleSchedules role="STUDENT" /></RoleBasedRoute>} />
        <Route path="/staff/schedules" element={<RoleBasedRoute allowedRoles={['STAFF']}><RoleSchedules role="STAFF" /></RoleBasedRoute>} />
        <Route path="/driver/schedules" element={<RoleBasedRoute allowedRoles={['DRIVER']}><RoleSchedules role="DRIVER" /></RoleBasedRoute>} />
        <Route path="/admin/drivers" element={<RoleBasedRoute allowedRoles={['ADMIN']}><DriverList /></RoleBasedRoute>} />
        <Route path="/admin/drivers/add" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AddDriver /></RoleBasedRoute>} />
        <Route path="/admin/drivers/:id" element={<RoleBasedRoute allowedRoles={['ADMIN']}><DriverDetails /></RoleBasedRoute>} />
        <Route path="/admin/drivers/:id/edit" element={<RoleBasedRoute allowedRoles={['ADMIN']}><EditDriver /></RoleBasedRoute>} />
        <Route path="/admin/drivers/:id/availability" element={<RoleBasedRoute allowedRoles={['ADMIN']}><DriverAvailability /></RoleBasedRoute>} />
        <Route path="/admin/drivers/:id/trips" element={<RoleBasedRoute allowedRoles={['ADMIN']}><DriverDetails /></RoleBasedRoute>} />
        <Route path="/admin/transport-applications" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminApplicationList /></RoleBasedRoute>} />
        <Route path="/admin/transport-applications/:id" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminApplicationDetails /></RoleBasedRoute>} />
        <Route path="/admin/passengers" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminPassengerList /></RoleBasedRoute>} />
        <Route path="/admin/transport-passes" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminPassList /></RoleBasedRoute>} />
        <Route path="/admin/transport-passes/verify" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminPassVerify /></RoleBasedRoute>} />
        <Route path="/admin/transport-passes/:id" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminPassDetails /></RoleBasedRoute>} />
        <Route path="/admin/transport/change-requests" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminChangeRequests /></RoleBasedRoute>} />
        <Route path="/admin/live-tracking" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminLiveTrackingPage /></RoleBasedRoute>} />
        <Route path="/admin/live-tracking/:tripId" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminLiveTrackingPage /></RoleBasedRoute>} />
        <Route path="/admin/tracking-history" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminTrackingHistoryPage /></RoleBasedRoute>} />
        <Route path="/admin/tracking-settings" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminTrackingSettingsPage /></RoleBasedRoute>} />
        <Route path="/admin/notifications" element={<RoleBasedRoute allowedRoles={['ADMIN']}><NotificationCenterPage /></RoleBasedRoute>} />
        <Route path="/admin/notifications/announcements" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminAnnouncementsPage /></RoleBasedRoute>} />
        <Route path="/admin/attendance" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminAttendanceDashboardPage /></RoleBasedRoute>} />
        <Route path="/admin/attendance/reports" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminAttendanceReportsPage /></RoleBasedRoute>} />
        <Route path="/admin/attendance/:tripId" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminAttendanceDashboardPage /></RoleBasedRoute>} />
        <Route path="/admin/analytics" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminAnalyticsPage /></RoleBasedRoute>} />
        <Route path="/admin/reports" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminReportsPage /></RoleBasedRoute>} />
        <Route path="/admin/system" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminSystemOverview /></RoleBasedRoute>} />
        <Route path="/admin/system/users" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminUsersPage /></RoleBasedRoute>} />
        <Route path="/admin/system/roles" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminRolesPage /></RoleBasedRoute>} />
        <Route path="/admin/system/settings" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminSettingsPage /></RoleBasedRoute>} />
        <Route path="/admin/system/notifications" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminSystemNotificationsPage /></RoleBasedRoute>} />
        <Route path="/admin/system/audit-logs" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminAuditLogsPage /></RoleBasedRoute>} />
        <Route path="/admin/system/health" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminSystemHealthPage /></RoleBasedRoute>} />
        <Route path="/admin/system/backups" element={<RoleBasedRoute allowedRoles={['ADMIN']}><AdminBackupsPage /></RoleBasedRoute>} />
        <Route
          path="/student/dashboard"
          element={
            <RoleBasedRoute allowedRoles={['STUDENT']}>
              <RoleDashboardPlaceholder expectedRole="STUDENT" />
            </RoleBasedRoute>
          }
        />
        <Route path="/student/transport" element={<RoleBasedRoute allowedRoles={['STUDENT']}><TransportPortalOverview role="STUDENT" /></RoleBasedRoute>} />
        <Route path="/student/transport/apply" element={<RoleBasedRoute allowedRoles={['STUDENT']}><TransportApplyPage role="STUDENT" /></RoleBasedRoute>} />
        <Route path="/student/transport/application" element={<RoleBasedRoute allowedRoles={['STUDENT']}><TransportApplicationStatusPage role="STUDENT" /></RoleBasedRoute>} />
        <Route path="/student/transport/pass" element={<RoleBasedRoute allowedRoles={['STUDENT']}><TransportPassPage role="STUDENT" /></RoleBasedRoute>} />
        <Route path="/student/transport/history" element={<RoleBasedRoute allowedRoles={['STUDENT']}><TransportHistoryPage role="STUDENT" /></RoleBasedRoute>} />
        <Route path="/student/transport/change-request" element={<RoleBasedRoute allowedRoles={['STUDENT']}><TransportChangeRequestPage role="STUDENT" /></RoleBasedRoute>} />
        <Route path="/student/live-tracking" element={<RoleBasedRoute allowedRoles={['STUDENT']}><PassengerLiveTrackingPage role="STUDENT" /></RoleBasedRoute>} />
        <Route path="/student/live-tracking/:tripId" element={<RoleBasedRoute allowedRoles={['STUDENT']}><PassengerLiveTrackingPage role="STUDENT" /></RoleBasedRoute>} />
        <Route path="/student/attendance" element={<RoleBasedRoute allowedRoles={['STUDENT']}><PassengerAttendancePage role="STUDENT" /></RoleBasedRoute>} />
        <Route path="/student/routes" element={<RoleBasedRoute allowedRoles={['STUDENT']}><ActiveRoutesPage role="STUDENT" /></RoleBasedRoute>} />
        <Route path="/student/notifications" element={<RoleBasedRoute allowedRoles={['STUDENT']}><NotificationCenterPage /></RoleBasedRoute>} />
        <Route path="/student/profile" element={<RoleBasedRoute allowedRoles={['STUDENT']}><UserProfilePage /></RoleBasedRoute>} />
        <Route
          path="/driver/dashboard"
          element={
            <RoleBasedRoute allowedRoles={['DRIVER']}>
              <DriverDashboard />
            </RoleBasedRoute>
          }
        />
        <Route path="/driver/profile" element={<RoleBasedRoute allowedRoles={['DRIVER']}><DriverProfile /></RoleBasedRoute>} />
        <Route path="/driver/trips" element={<RoleBasedRoute allowedRoles={['DRIVER']}><MyTrips /></RoleBasedRoute>} />
        <Route path="/driver/availability" element={<RoleBasedRoute allowedRoles={['DRIVER']}><MyAvailability /></RoleBasedRoute>} />
        <Route path="/driver/tracking" element={<RoleBasedRoute allowedRoles={['DRIVER']}><DriverTrackingPage /></RoleBasedRoute>} />
        <Route path="/driver/tracking/:tripId" element={<RoleBasedRoute allowedRoles={['DRIVER']}><DriverTrackingPage /></RoleBasedRoute>} />
        <Route path="/driver/current-trip" element={<RoleBasedRoute allowedRoles={['DRIVER']}><DriverTrackingPage /></RoleBasedRoute>} />
        <Route path="/driver/attendance" element={<RoleBasedRoute allowedRoles={['DRIVER']}><DriverAttendancePage /></RoleBasedRoute>} />
        <Route path="/driver/attendance/history" element={<RoleBasedRoute allowedRoles={['DRIVER']}><DriverAttendanceHistoryPage /></RoleBasedRoute>} />
        <Route path="/driver/attendance/:tripId" element={<RoleBasedRoute allowedRoles={['DRIVER']}><DriverAttendancePage /></RoleBasedRoute>} />
        <Route path="/driver/notifications" element={<RoleBasedRoute allowedRoles={['DRIVER']}><NotificationCenterPage /></RoleBasedRoute>} />
        <Route
          path="/staff/dashboard"
          element={
            <RoleBasedRoute allowedRoles={['STAFF']}>
              <RoleDashboardPlaceholder expectedRole="STAFF" />
            </RoleBasedRoute>
          }
        />
        <Route path="/staff/transport" element={<RoleBasedRoute allowedRoles={['STAFF']}><TransportPortalOverview role="STAFF" /></RoleBasedRoute>} />
        <Route path="/staff/transport/apply" element={<RoleBasedRoute allowedRoles={['STAFF']}><TransportApplyPage role="STAFF" /></RoleBasedRoute>} />
        <Route path="/staff/transport/application" element={<RoleBasedRoute allowedRoles={['STAFF']}><TransportApplicationStatusPage role="STAFF" /></RoleBasedRoute>} />
        <Route path="/staff/transport/pass" element={<RoleBasedRoute allowedRoles={['STAFF']}><TransportPassPage role="STAFF" /></RoleBasedRoute>} />
        <Route path="/staff/transport/history" element={<RoleBasedRoute allowedRoles={['STAFF']}><TransportHistoryPage role="STAFF" /></RoleBasedRoute>} />
        <Route path="/staff/transport/change-request" element={<RoleBasedRoute allowedRoles={['STAFF']}><TransportChangeRequestPage role="STAFF" /></RoleBasedRoute>} />
        <Route path="/staff/live-tracking" element={<RoleBasedRoute allowedRoles={['STAFF']}><PassengerLiveTrackingPage role="STAFF" /></RoleBasedRoute>} />
        <Route path="/staff/live-tracking/:tripId" element={<RoleBasedRoute allowedRoles={['STAFF']}><PassengerLiveTrackingPage role="STAFF" /></RoleBasedRoute>} />
        <Route path="/staff/attendance" element={<RoleBasedRoute allowedRoles={['STAFF']}><PassengerAttendancePage role="STAFF" /></RoleBasedRoute>} />
        <Route path="/staff/routes" element={<RoleBasedRoute allowedRoles={['STAFF']}><ActiveRoutesPage role="STAFF" /></RoleBasedRoute>} />
        <Route path="/staff/notifications" element={<RoleBasedRoute allowedRoles={['STAFF']}><NotificationCenterPage /></RoleBasedRoute>} />
        <Route path="/staff/profile" element={<RoleBasedRoute allowedRoles={['STAFF']}><UserProfilePage /></RoleBasedRoute>} />

        {/* Fallback */}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </MainLayout>
  );
}

export default AppRoutes;
