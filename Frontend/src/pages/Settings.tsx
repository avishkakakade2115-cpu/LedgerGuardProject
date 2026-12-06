import { useState } from "react";
import type { DashboardResponse } from "../services/api";
import "../styles/settings.css";

type SettingsProps = {
  currentUser: DashboardResponse["currentUser"];
  organization: DashboardResponse["organization"];
  userRole: DashboardResponse["currentUser"]["role"];
};

type SettingsSection =
  | "My Profile"
  | "Organization Settings"
  | "Security"
  | "Notifications"
  | "Preferences"
  | "About LedgerGuard";

const sections: {
  label: SettingsSection;
  icon: string;
}[] = [
  { label: "My Profile", icon: "♙" },
  { label: "Organization Settings", icon: "▦" },
  { label: "Security", icon: "♢" },
  { label: "Notifications", icon: "♧" },
  { label: "Preferences", icon: "⚙" },
  { label: "About LedgerGuard", icon: "ⓘ" },
];

const Settings = ({
  currentUser,
  organization,
  userRole,
}: SettingsProps) => {
  const [activeSection, setActiveSection] =
    useState<SettingsSection>("My Profile");

  const [emailNotifications, setEmailNotifications] = useState(true);
  const [loginAlerts, setLoginAlerts] = useState(true);
  const [activityNotifications, setActivityNotifications] = useState(false);
  const [securityAlerts, setSecurityAlerts] = useState(true);
  const [theme, setTheme] = useState("Light");
  const [dateFormat, setDateFormat] = useState("DD/MM/YYYY");
  const [timeZone, setTimeZone] = useState("Asia/Kolkata");
  const [language, setLanguage] = useState("English");

  const isAdmin = userRole === "owner" || userRole === "admin";

  const renderToggle = (
    label: string,
    description: string,
    checked: boolean,
    onChange: (value: boolean) => void,
  ) => (
    <div className="settings-option-row">
      <div>
        <h4>{label}</h4>
        <p>{description}</p>
      </div>
      <label className="settings-switch">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span />
      </label>
    </div>
  );

  const renderProfile = () => (
    <div className="settings-panel">
      <div className="settings-panel-heading">
        <div>
          <h2>My Profile</h2>
          <p>View your personal account information.</p>
        </div>

      </div>

      <div className="settings-profile">
        <div className="settings-avatar">
          {currentUser.name.charAt(0).toUpperCase()}
        </div>
        <div>
          <h3>{currentUser.name}</h3>
          <p>{currentUser.email}</p>
          <span>{currentUser.role.toUpperCase()}</span>
        </div>
      </div>

      <div className="settings-fields">
        <div className="settings-field">
          <label>Full Name</label>
          <input value={currentUser.name} readOnly />
        </div>
        <div className="settings-field">
          <label>Email Address</label>
          <input value={currentUser.email} readOnly />
        </div>
        <div className="settings-field">
          <label>User Role</label>
          <input value={currentUser.role} readOnly />
        </div>
        <div className="settings-field">
          <label>User ID</label>
          <input value={currentUser.id} readOnly />
        </div>
      </div>

      <p className="settings-note">
        Profile editing will be available when the backend profile update API
        is connected.
      </p>
    </div>
  );

  const renderOrganization = () => (
    <div className="settings-panel">
      <div className="settings-panel-heading">
        <div>
          <h2>Organization Settings</h2>
          <p>View your organization's registered information.</p>
        </div>
        <span className="settings-status">{organization.status}</span>
      </div>

      <div className="settings-fields">
        <div className="settings-field">
          <label>Organization Name</label>
          <input value={organization.name} readOnly />
        </div>
        <div className="settings-field">
          <label>Company Email</label>
          <input value={organization.companyEmail || ""} readOnly />
        </div>
        <div className="settings-field">
          <label>Company Domain</label>
          <input value={organization.companyDomain || ""} readOnly />
        </div>
        <div className="settings-field">
          <label>Contact Number</label>
          <input value={organization.contactNumber || ""} readOnly />
        </div>
        <div className="settings-field">
          <label>Company Size</label>
          <input value={organization.companySize || ""} readOnly />
        </div>
        <div className="settings-field">
          <label>Organization Slug</label>
          <input value={organization.slug} readOnly />
        </div>
        <div className="settings-field settings-field-full">
          <label>Company Address</label>
          <input value={organization.companyAddress || ""} readOnly />
        </div>
        <div className="settings-field settings-field-full">
          <label>Organization ID</label>
          <input value={organization.id} readOnly />
        </div>
      </div>

      {!isAdmin && (
        <p className="settings-note">
          You have view-only access to organization information.
        </p>
      )}
      {isAdmin && (
        <p className="settings-note">
          Organization editing will be enabled when the backend update API is
          connected.
        </p>
      )}
    </div>
  );

  const renderSecurity = () => (
    <div className="settings-panel">
      <div className="settings-panel-heading">
        <div>
          <h2>Security</h2>
          <p>Review your account security settings.</p>
        </div>
      </div>

      <div className="settings-security-item">
        <div>
          <h4>Password</h4>
          <p>Keep your account protected with a strong password.</p>
        </div>
        <button type="button" disabled>
          Change Password
        </button>
      </div>

      <div className="settings-security-item">
        <div>
          <h4>Two-Factor Authentication</h4>
          <p>Additional verification is not currently configured.</p>
        </div>
        <span className="settings-tag">Not configured</span>
      </div>

      <div className="settings-security-item">
        <div>
          <h4>Active Sessions</h4>
          <p>Session management will be available through the backend.</p>
        </div>
        <span className="settings-tag">Coming soon</span>
      </div>

      <p className="settings-note">
        Security actions are informational until the required backend APIs are
        available.
      </p>
    </div>
  );

  const renderNotifications = () => (
    <div className="settings-panel">
      <div className="settings-panel-heading">
        <div>
          <h2>Notifications</h2>
          <p>Choose which notifications you want to enable.</p>
        </div>
      </div>

      {renderToggle(
        "Email Notifications",
        "Receive general updates through email.",
        emailNotifications,
        setEmailNotifications,
      )}
      {renderToggle(
        "Login Alerts",
        "Get notified about account login activity.",
        loginAlerts,
        setLoginAlerts,
      )}
      {renderToggle(
        "User Activity",
        "Receive updates about organization user activity.",
        activityNotifications,
        setActivityNotifications,
      )}
      {renderToggle(
        "Security Alerts",
        "Enable important account security alerts.",
        securityAlerts,
        setSecurityAlerts,
      )}

      <p className="settings-note">
        These preferences currently apply only to this page session and are
        not saved to the backend.
      </p>
    </div>
  );

  const renderPreferences = () => (
    <div className="settings-panel">
      <div className="settings-panel-heading">
        <div>
          <h2>Preferences</h2>
          <p>Customize your LedgerGuard experience.</p>
        </div>
      </div>

      <div className="settings-preference-field">
        <label htmlFor="settings-theme">Appearance</label>
        <select
          id="settings-theme"
          value={theme}
          onChange={(event) => setTheme(event.target.value)}
        >
          <option>Light</option>
          <option>Dark</option>
          <option>System Default</option>
        </select>
      </div>

      <div className="settings-preference-field">
        <label htmlFor="settings-date">Date Format</label>
        <select
          id="settings-date"
          value={dateFormat}
          onChange={(event) => setDateFormat(event.target.value)}
        >
          <option>DD/MM/YYYY</option>
          <option>MM/DD/YYYY</option>
          <option>YYYY-MM-DD</option>
        </select>
      </div>

      <div className="settings-preference-field">
        <label htmlFor="settings-timezone">Time Zone</label>
        <select
          id="settings-timezone"
          value={timeZone}
          onChange={(event) => setTimeZone(event.target.value)}
        >
          <option value="Asia/Kolkata">India Standard Time (IST)</option>
          <option value="UTC">UTC</option>
          <option value="Europe/London">London</option>
          <option value="America/New_York">New York</option>
        </select>
      </div>

      <div className="settings-preference-field">
        <label htmlFor="settings-language">Language</label>
        <select
          id="settings-language"
          value={language}
          onChange={(event) => setLanguage(event.target.value)}
        >
          <option>English</option>
          <option>Hindi</option>
          <option>Marathi</option>
        </select>
      </div>

      <p className="settings-note">
        Preference selections are currently temporary and will reset when the
        page is refreshed.
      </p>
    </div>
  );

  const renderAbout = () => (
    <div className="settings-panel">
      <div className="settings-panel-heading">
        <div>
          <h2>About LedgerGuard</h2>
          <p>Application information and support.</p>
        </div>
      </div>

      <div className="settings-about-brand">
        <div className="settings-about-logo">L</div>
        <div>
          <h3>LedgerGuard</h3>
          <p>Organization Management Platform</p>
        </div>
      </div>

      <div className="settings-detail-row">
        <span>Application</span>
        <strong>LedgerGuard</strong>
      </div>
      <div className="settings-detail-row">
        <span>Version</span>
        <strong>0.0.0</strong>
      </div>
      <div className="settings-detail-row">
        <span>Organization</span>
        <strong>{organization.name}</strong>
      </div>
      <div className="settings-detail-row">
        <span>Organization Email</span>
        <strong>{organization.companyEmail || "Not available"}</strong>
      </div>

      <p className="settings-note">
        Privacy policy and terms of service links can be added when the official
        documents are available.
      </p>
    </div>
  );

  const renderContent = () => {
    switch (activeSection) {
      case "My Profile":
        return renderProfile();
      case "Organization Settings":
        return renderOrganization();
      case "Security":
        return renderSecurity();
      case "Notifications":
        return renderNotifications();
      case "Preferences":
        return renderPreferences();
      case "About LedgerGuard":
        return renderAbout();
    }
  };

  return (
    <div className="settings-page">
      <div className="settings-header">
        <div>
          <p className="settings-eyebrow">ACCOUNT CONFIGURATION</p>
          <h1>Settings</h1>
          <p>Manage your account, organization, and application preferences.</p>
        </div>
      </div>

      <div className="settings-layout">
        <aside className="settings-navigation">
          <p className="settings-navigation-title">GENERAL SETTINGS</p>
          {sections.map((section) => (
            <button
              type="button"
              key={section.label}
              className={`settings-nav-item ${
                activeSection === section.label ? "active" : ""
              }`}
              onClick={() => setActiveSection(section.label)}
            >
              <span>{section.icon}</span>
              {section.label}
            </button>
          ))}
        </aside>

        <div className="settings-content">{renderContent()}</div>
      </div>
    </div>
  );
};

export default Settings;
