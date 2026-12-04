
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
                    <h3>User directory is not connected yet</h3>
                    <p>
                      User records will appear here once the
                      backend provides the organization users API.
                    </p>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

export default AllUsers;
