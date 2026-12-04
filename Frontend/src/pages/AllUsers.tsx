import { useState } from "react";
import "../styles/users.css";

type AllUsersProps = {
  userRole: "owner" | "admin";
  totalUsers: number;
  activeUsers: number;
  inactiveUsers: number;
};

const AllUsers = ({
  userRole,
  totalUsers,
  activeUsers,
  inactiveUsers,
}: AllUsersProps) => {
  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"admin" | "member">(
    userRole === "owner" ? "admin" : "member"
  );
  const [inviteNotice, setInviteNotice] = useState("");

  const closeInvite = () => {
    setInviteOpen(false);
    setInviteNotice("");
  };

  const handleInviteSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setInviteNotice(
      "The invitation form is ready. Sending invitations will be available after backend integration."
    );
  };

  return (
    <div className="users-page">
      <div className="users-header">
        <div>
          <p className="users-eyebrow">
            Organization {userRole === "owner" ? "Management" : "Administration"}
          </p>
          <h1>All Users</h1>
          <p>
            {userRole === "owner"
              ? "Manage and monitor all users in your organization."
              : "View and administer users belonging to your organization."}
          </p>
        </div>

        <button
          type="button"
          className="users-invite-button"
          onClick={() => setInviteOpen(true)}
        >
          <span aria-hidden="true">＋</span>
          Invite User
        </button>
      </div>

      <div className="users-stat-grid">
        <div className="users-stat-card">
          <span>Total Users</span>
          <h2>{totalUsers}</h2>
          <p>Registered organization users</p>
        </div>

        <div className="users-stat-card">
          <span>Active Users</span>
          <h2>{activeUsers}</h2>
          <p>Currently active users</p>
        </div>

        <div className="users-stat-card">
          <span>Inactive Users</span>
          <h2>{inactiveUsers}</h2>
          <p>Currently inactive users</p>
        </div>
      </div>

      <section className="users-directory">
        <div className="users-directory-header">
          <div>
            <h2>User Directory</h2>
            <p>View users belonging to your organization.</p>
          </div>
        </div>

        <div className="users-toolbar">
          <div className="users-search">
            <span aria-hidden="true">⌕</span>
            <input
              type="search"
              placeholder="Search by name or email"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              aria-label="Search users by name or email"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value)}
            aria-label="Filter users by role"
          >
            <option value="all">All roles</option>
            <option value="owner">Owner</option>
            <option value="admin">Admin</option>
            <option value="member">Member</option>
          </select>

          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="Filter users by status"
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>

        <div className="users-table-wrapper">
          <table className="users-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
              </tr>
            </thead>

            <tbody>
              <tr>
                <td colSpan={4} className="users-empty-state">
                  <div>
                    <span className="users-empty-icon">♙</span>
                    <h3>
                      {searchTerm || roleFilter !== "all" || statusFilter !== "all"
                        ? "No matching users"
                        : "User directory is not connected yet"}
                    </h3>
                    <p>
                      {searchTerm || roleFilter !== "all" || statusFilter !== "all"
                        ? "Users will appear here when the organization users API is connected."
                        : "User records will appear here once the backend provides the organization users API."}
                    </p>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {inviteOpen && (
        <div
          className="users-modal-backdrop"
          onClick={closeInvite}
        >
          <section
            className="users-invite-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="invite-modal-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="users-modal-header">
              <div>
                <p className="users-eyebrow">USER MANAGEMENT</p>
                <h2 id="invite-modal-title">Invite a user</h2>
                <p>Add a new person to your organization.</p>
              </div>

              <button
                type="button"
                className="users-modal-close"
                onClick={closeInvite}
                aria-label="Close invitation form"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleInviteSubmit}>
              <label htmlFor="invite-name">Full name</label>
              <input
                id="invite-name"
                type="text"
                placeholder="Enter full name"
                value={inviteName}
                onChange={(event) => setInviteName(event.target.value)}
                required
              />

              <label htmlFor="invite-email">Email address</label>
              <input
                id="invite-email"
                type="email"
                placeholder="name@company.com"
                value={inviteEmail}
                onChange={(event) => setInviteEmail(event.target.value)}
                required
              />

              <label htmlFor="invite-role">Assign role</label>
              <select
                id="invite-role"
                value={inviteRole}
                onChange={(event) =>
                  setInviteRole(event.target.value as "admin" | "member")
                }
              >
                {userRole === "owner" && (
                  <option value="admin">Admin</option>
                )}
                <option value="member">Member</option>
              </select>

              <p className="users-role-hint">
                {inviteRole === "admin"
                  ? "Admins can manage users and access organization administration."
                  : "Members can access the standard organization features."}
              </p>

              {inviteNotice && (
                <p className="users-invite-notice" role="status">
                  {inviteNotice}
                </p>
              )}

              <div className="users-modal-actions">
                <button
                  type="button"
                  className="users-cancel-button"
                  onClick={closeInvite}
                >
                  Cancel
                </button>
                <button type="submit" className="users-submit-button">
                  Preview invitation
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
};

export default AllUsers;
