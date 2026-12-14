
import "../styles/dashboard.css";

type UserRole = "owner" | "admin" | "member";

type SidebarProps = {
  activeItem: string;
  onNavigate: (item: string) => void;
  userName?: string;
  userRole?: string;
};

type MenuItem = {
  name: string;
  icon: string;
  allowedRoles: UserRole[];
};

const menuItems: MenuItem[] = [
  {
    name: "Dashboard",
    icon: "⌂",
    allowedRoles: ["owner", "admin", "member"],
  },
  {
    name: "Accounts",
    icon: "◈",
    allowedRoles: ["owner", "admin", "member"],
  },
  {
    name: "Ledger",
    icon: "⇄",
    allowedRoles: ["owner", "admin", "member"],
  },
  {
    name: "Organizations",
    icon: "▣",
    allowedRoles: ["owner", "admin", "member"],
  },
  {
    name: "All Users",
    icon: "♙",
    allowedRoles: ["owner", "admin"],
  },
  {
    name: "Tenants",
    icon: "▤",
    allowedRoles: ["owner"],
  },
  {
    name: "Analytics",
    icon: "▥",
    allowedRoles: ["owner", "admin"],
  },
  {
    name: "Activity Logs",
    icon: "◷",
    allowedRoles: ["owner", "admin"],
  },
  {
    name: "Reports",
    icon: "▧",
    allowedRoles: ["owner", "admin", "member"],
  },
];

const Sidebar = ({
  activeItem,
  onNavigate,
  userName,
  userRole,
}: SidebarProps) => {
  const role: UserRole | null =
    userRole === "owner" ||
    userRole === "admin" ||
    userRole === "member"
      ? userRole
      : null;

  const visibleMenuItems = role
    ? menuItems.filter((item) => item.allowedRoles.includes(role))
    : [];

  return (
    <aside className="sidebar">
      {/* Logo */}
      <div className="sidebar-logo">
        <div className="logo-icon">L</div>
        <div>
          <h2>LedgerGuard</h2>
          <span>Organization Dashboard</span>
        </div>
      </div>

      {/* Navigation */}
      <div className="sidebar-section">
        <p className="sidebar-heading">MAIN MENU</p>

        <nav className="sidebar-nav">
          {visibleMenuItems.map((item) => (
            <button
              key={item.name}
              type="button"
              className={`sidebar-link ${
                activeItem === item.name ? "active" : ""
              }`}
              aria-current={
                activeItem === item.name ? "page" : undefined
              }
              onClick={() => onNavigate(item.name)}
            >
              <span className="sidebar-icon" aria-hidden="true">
                {item.icon}
              </span>
              <span>{item.name}</span>
            </button>
          ))}
        </nav>
      </div>

      {/* Bottom Menu */}
      <div className="sidebar-bottom">
        <button
          type="button"
          className={`sidebar-link ${
            activeItem === "Settings" ? "active" : ""
          }`}
          aria-current={
            activeItem === "Settings" ? "page" : undefined
          }
          onClick={() => onNavigate("Settings")}
        >
          <span className="sidebar-icon" aria-hidden="true">
            ⚙
          </span>
          <span>Settings</span>
        </button>

        <div className="sidebar-profile">
          <div className="profile-avatar">
            {(userName ? userName[0] : "O").toUpperCase()}
          </div>

          <div className="profile-info">
            <h4>{userName || "Organization User"}</h4>
            <span style={{ textTransform: "capitalize" }}>
              {role ? `${role} Access` : "Access unavailable"}
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
