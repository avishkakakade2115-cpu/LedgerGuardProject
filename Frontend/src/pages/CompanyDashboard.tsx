


import { useEffect, useState } from "react";
import Sidebar from "../components/Sidebar";
import StatCard from "../components/StatCard";
import Topbar from "../components/Topbar";
import Organization from "./Organization";
import Accounts from "./Accounts";
import Ledger from "./Ledger";
import AllUsers from "./AllUsers";
import Tenants from "./Tenants";
import Analytics from "./Analytics";
import ActivityLogs from "./ActivityLogs";
import Reports from "./Reports";
import Settings from "./Settings";
import {
  getDashboardOverview,
  logoutUser,
  type DashboardResponse,
} from "../services/api";
import "../styles/dashboard.css";
type UserRole = "owner" | "admin" | "member";

const sectionPermissions: Record<string, UserRole[]> = {
  Dashboard: ["owner", "admin", "member"],
  Accounts: ["owner", "admin", "member"],
  Ledger: ["owner", "admin", "member"],
  Organizations: ["owner", "admin", "member"],
  "All Users": ["owner", "admin"],
  Tenants: ["owner"],
  Analytics: ["owner", "admin"],
  "Activity Logs": ["owner", "admin"],
  Reports: ["owner", "admin", "member"],
  Settings: ["owner", "admin", "member"],
};
type CompanyDashboardProps = {
  onLogout: () => void;
  previewMode?: boolean;
};

const CompanyDashboard = ({
  onLogout,
  previewMode = false,
}: CompanyDashboardProps) => {
  const [navigationOpen, setNavigationOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("Dashboard");
  const [selectedLedgerAccountId, setSelectedLedgerAccountId] = useState("");
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  // Load sample data or real dashboard data
  useEffect(() => {
    if (previewMode) {
      setDashboard({
        organization: {
          id: "preview-org-01",
          name: "LedgerGuard Technologies",
          slug: "ledgerguard-technologies",
          companyEmail: "contact@ledgerguard.com",
          companyDomain: "ledgerguard.com",
          contactNumber: "+91 9876543210",
          companySize: "51-200",
          companyAddress: "Pune, Maharashtra, India",
          status: "Active",
          createdAt: new Date().toISOString(),
        },
        currentUser: {
          id: "preview-user-01",
          name: "Avishka Kakade",
          email: "admin@ledgerguard.com",
          role: "owner",
        },
        statistics: {
          totalUsers: 125,
          activeUsers: 108,
          inactiveUsers: 17,
        },
      });

      setErrorMessage("");
      setLoading(false);
      return;
    }

    let isMounted = true;

    const loadDashboard = async () => {
      try {
        setLoading(true);
        setErrorMessage("");

        const response = await getDashboardOverview();

        if (isMounted) {
          setDashboard(response.data);
        }
      } catch (error) {
        if (isMounted) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Unable to load dashboard."
          );
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadDashboard();

    return () => {
      isMounted = false;
    };
  }, [previewMode]);

  // Close mobile navigation with Escape
  useEffect(() => {
    if (!navigationOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setNavigationOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [navigationOpen]);

  const handleLogout = () => {
    logoutUser();
    onLogout();
  };

  const handleNavigate = (section: string) => {
    const role = dashboard?.currentUser.role as UserRole | undefined;

    if (!role) return;

    const allowedRoles = sectionPermissions[section];

    if (allowedRoles?.includes(role)) {
      setActiveSection(section);
    }
  };

  if (loading) {
    return (
      <div className="dashboard-layout">
        <main className="dashboard-content">
          <p>Loading your organization dashboard...</p>
        </main>
      </div>
    );
  }

  if (errorMessage || !dashboard) {
    return (
      <div className="dashboard-layout">
        <main className="dashboard-content">
          <section className="dashboard-panel">
            <h2>Unable to load dashboard</h2>
            <p>{errorMessage || "Dashboard data is unavailable."}</p>
            <button type="button" onClick={handleLogout}>
              Return to Login
            </button>
          </section>
        </main>
      </div>
    );
  }

  const { organization, currentUser, statistics } = dashboard;

  const stats = statistics
    ? [
        {
          label: "Total Users",
          value: String(statistics.totalUsers),
          detail: "Organization users",
          icon: "♙",
          accent: "blue" as const,
        },
        {
          label: "Active Users",
          value: String(statistics.activeUsers),
          detail: "Currently active",
          icon: "✓",
          accent: "green" as const,
        },
        {
          label: "Inactive Users",
          value: String(statistics.inactiveUsers),
          detail: "Currently inactive",
          icon: "!",
          accent: "amber" as const,
        },
      ]
    : [];

  return (
    <div className="dashboard-layout">
      <div
        id="primary-sidebar"
        className={`dashboard-sidebar${navigationOpen ? " is-open" : ""}`}
        onClick={(event) => {
          if (
            event.target instanceof Element &&
            event.target.closest(".sidebar-link")
          ) {
            setNavigationOpen(false);
          }
        }}
      >
        <Sidebar
          activeItem={activeSection}
          onNavigate={handleNavigate}
          userName={currentUser.name}
          userRole={currentUser.role}
        />
      </div>

      {navigationOpen && (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setNavigationOpen(false)}
        />
      )}

      <main className="dashboard-content">
        <Topbar
          activeSection={activeSection}
          navigationOpen={navigationOpen}
          onMenuToggle={() => setNavigationOpen((open) => !open)}
          userName={currentUser.name}
          userRole={currentUser.role}
          onLogout={handleLogout}
        />

        <section className="dashboard-main">
          {activeSection === "Dashboard" ? (
            <>
              <div className="dashboard-welcome">
                <div>
                  <p className="dashboard-eyebrow">
                    {currentUser.role === "owner"
                      ? "Organization Overview"
                      : currentUser.role === "admin"
                        ? "Organization Management"
                        : "My Workspace"}
                  </p>

                  <h1>Welcome back, {currentUser.name}</h1>

                  <p className="dashboard-description">
                    {currentUser.role === "member"
                      ? `Welcome to your workspace at ${organization.name}.`
                      : `Here's an overview of ${organization.name}.`}
                  </p>
                </div>

                <span className="sample-data-badge">
                  {previewMode ? "Preview Mode" : organization.status}
                </span>
              </div>

              {currentUser.role !== "member" && (
                <div className="dashboard-stat-grid">
                  {stats.map((stat) => (
                    <StatCard key={stat.label} {...stat} />
                  ))}
                </div>
              )}

              <div className="dashboard-panels">
                <section className="dashboard-panel">
                  <h2>Organization Details</h2>

                  <p>
                    <strong>Name:</strong> {organization.name}
                  </p>

                  <p>
                    <strong>Official Email:</strong>{" "}
                    {organization.companyEmail || "Not specified"}
                  </p>

                  <p>
                    <strong>Domain:</strong>{" "}
                    {organization.companyDomain || "Not specified"}
                  </p>

                  <p>
                    <strong>Contact:</strong>{" "}
                    {organization.contactNumber || "Not specified"}
                  </p>

                  <p>
                    <strong>Size:</strong>{" "}
                    {organization.companySize
                      ? `${organization.companySize} employees`
                      : "Not specified"}
                  </p>

                  <p>
                    <strong>Address:</strong>{" "}
                    {organization.companyAddress || "Not specified"}
                  </p>

                  <p>
                    <strong>Slug:</strong> {organization.slug}
                  </p>

                  <p>
                    <strong>Status:</strong> {organization.status}
                  </p>
                </section>

                <section className="dashboard-panel">
                  <h2>Account Details</h2>

                  <p>
                    <strong>Name:</strong> {currentUser.name}
                  </p>

                  <p>
                    <strong>Email:</strong> {currentUser.email}
                  </p>

                  <p>
                    <strong>Role:</strong> {currentUser.role}
                  </p>
                </section>
              </div>
            </>
          
) : activeSection === "Accounts" &&
  sectionPermissions.Accounts.includes(currentUser.role) ? (
  <Accounts
    currentUserId={currentUser.id}
    userRole={currentUser.role}
    onOpenLedger={(accountId) => {
      setSelectedLedgerAccountId(accountId);
      setActiveSection("Ledger");
    }}
  />
) : activeSection === "Ledger" &&
  sectionPermissions.Ledger.includes(currentUser.role) ? (
  <Ledger
    currentUserId={currentUser.id}
    initialAccountId={selectedLedgerAccountId}
  />
) : activeSection === "Organizations" &&
  sectionPermissions.Organizations.includes(currentUser.role) ? (
  <Organization
    userRole={currentUser.role}
    organization={organization}
  />
) : activeSection === "All Users" &&
  (currentUser.role === "owner" || currentUser.role === "admin") &&
  statistics ? (
  <AllUsers
    userRole={currentUser.role}
    totalUsers={statistics.totalUsers}
    activeUsers={statistics.activeUsers}
    inactiveUsers={statistics.inactiveUsers}
  />
) : activeSection === "Tenants" &&
  sectionPermissions.Tenants.includes(currentUser.role) ? (
  <Tenants />
) : activeSection === "Analytics" &&
  sectionPermissions.Analytics.includes(currentUser.role) ? (
  <Analytics statistics={statistics} />
) : activeSection === "Activity Logs" &&
  sectionPermissions["Activity Logs"].includes(currentUser.role) ? (
  <ActivityLogs />
) : activeSection === "Reports" &&
  sectionPermissions.Reports.includes(currentUser.role) ? (
  <Reports statistics={statistics} />
) : activeSection === "Settings" &&
  sectionPermissions.Settings.includes(currentUser.role) ? (
  <Settings
    currentUser={currentUser}
    organization={organization}
    userRole={currentUser.role}
  />
) : (

            <div className="dashboard-panel">
              <p className="dashboard-eyebrow">
                Organization management
              </p>

              <h2>{activeSection}</h2>

              <p>
                The {activeSection} interface will be developed separately.
              </p>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

export default CompanyDashboard;
