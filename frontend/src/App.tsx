import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./hooks/useAuth";
import { OrganiserEventProvider } from "./hooks/useOrganiserEvent";
import { TechnicianProvider } from "./hooks/useTechnicianEvent";
import {
  OrganiserLayout,
  PublicLayout,
  RequireRole,
  TechnicianLayout,
} from "./components/Layouts";

// Public
import { LandingPage } from "./pages/public/LandingPage";
import { RegisterEventPage } from "./pages/public/RegisterEventPage";
import { SubmitDevicePage } from "./pages/public/SubmitDevicePage";
import { TrackRepairPage } from "./pages/public/TrackRepairPage";
import { ReceiptPage } from "./pages/public/ReceiptPage";

// Organiser
import { OrganiserLoginPage } from "./pages/organiser/OrganiserLoginPage";
import { OrganiserDashboardPage } from "./pages/organiser/OrganiserDashboardPage";
import { EventsManagePage } from "./pages/organiser/EventsManagePage";
import { RepairsManagePage } from "./pages/organiser/RepairsManagePage";
import { TechniciansManagePage } from "./pages/organiser/TechniciansManagePage";
import { WorkstationsManagePage } from "./pages/organiser/WorkstationsManagePage";
import { InventoryManagePage } from "./pages/organiser/InventoryManagePage";
import { ActivityFeedPage } from "./pages/organiser/ActivityFeedPage";
import { AnalyticsPage } from "./pages/organiser/AnalyticsPage";
import { ReportsPage } from "./pages/organiser/ReportsPage";

// Technician
import { TechnicianLoginPage } from "./pages/technician/TechnicianLoginPage";
import { TechnicianDashboardPage } from "./pages/technician/TechnicianDashboardPage";
import { AvailableRepairsPage } from "./pages/technician/AvailableRepairsPage";
import { MyRepairsPage } from "./pages/technician/MyRepairsPage";
import { InspectionWorkspacePage } from "./pages/technician/InspectionWorkspacePage";
import { TechnicianPartsPage } from "./pages/technician/TechnicianPartsPage";
import { TechnicianHistoryPage } from "./pages/technician/TechnicianHistoryPage";

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Public visitor experience */}
          <Route element={<PublicLayout />}>
            <Route path="/" element={<LandingPage />} />
            <Route path="/register" element={<RegisterEventPage />} />
            <Route path="/events/:eventCode/submit" element={<SubmitDevicePage />} />
            <Route path="/track" element={<TrackRepairPage />} />
            <Route path="/track/:trackingCode" element={<TrackRepairPage />} />
            <Route path="/receipt/:trackingCode" element={<ReceiptPage />} />
            <Route path="/organiser/login" element={<OrganiserLoginPage />} />
            <Route path="/technician/login" element={<TechnicianLoginPage />} />
          </Route>

          {/* Organiser console */}
          <Route
            path="/organiser"
            element={
              <RequireRole role="organiser">
                <OrganiserEventProvider>
                  <OrganiserLayout />
                </OrganiserEventProvider>
              </RequireRole>
            }
          >
            <Route index element={<OrganiserDashboardPage />} />
            <Route path="events" element={<EventsManagePage />} />
            <Route path="repairs" element={<RepairsManagePage />} />
            <Route path="technicians" element={<TechniciansManagePage />} />
            <Route path="workstations" element={<WorkstationsManagePage />} />
            <Route path="inventory" element={<InventoryManagePage />} />
            <Route path="activity" element={<ActivityFeedPage />} />
            <Route path="analytics" element={<AnalyticsPage />} />
            <Route path="reports" element={<ReportsPage />} />
          </Route>

          {/* Technician mobile-first console */}
          <Route
            path="/technician"
            element={
              <RequireRole role="technician">
                <TechnicianProvider>
                  <TechnicianLayout />
                </TechnicianProvider>
              </RequireRole>
            }
          >
            <Route index element={<TechnicianDashboardPage />} />
            <Route path="available" element={<AvailableRepairsPage />} />
            <Route path="my-repairs" element={<MyRepairsPage />} />
            <Route path="repairs/:repairId" element={<InspectionWorkspacePage />} />
            <Route path="parts" element={<TechnicianPartsPage />} />
            <Route path="history" element={<TechnicianHistoryPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
