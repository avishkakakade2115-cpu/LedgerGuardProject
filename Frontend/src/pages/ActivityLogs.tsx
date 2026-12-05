import { useMemo, useState } from "react";
import "../styles/activityLogs.css";

type ActivityStatus = "Success" | "Failed";

type Activity = {
  id: number;
  user: string;
  email: string;
  action: string;
  module: string;
  date: string;
  status: ActivityStatus;
};

const previewActivities: Activity[] = [
  {
    id: 1,
    user: "Admin User",
    email: "admin@example.com",
    action: "User Created",
    module: "User Management",
    date: "2026-12-05 10:30 AM",
    status: "Success",
  },
  {
    id: 2,
    user: "John Smith",
    email: "john@example.com",
    action: "Login",
    module: "Authentication",
    date: "2026-12-05 10:15 AM",
    status: "Success",
  },
  {
    id: 3,
    user: "Sarah Wilson",
    email: "sarah@example.com",
    action: "Role Updated",
    module: "User Management",
    date: "2026-12-05 09:45 AM",
    status: "Success",
  },
  {
    id: 4,
    user: "Alex Brown",
    email: "alex@example.com",
    action: "Login Attempt",
    module: "Authentication",
    date: "2026-12-05 09:20 AM",
    status: "Failed",
  },
  {
    id: 5,
    user: "Admin User",
    email: "admin@example.com",
    action: "Organization Updated",
    module: "Organization",
    date: "2026-12-04 04:30 PM",
    status: "Success",
  },
];

const ActivityLogs = () => {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [actionFilter, setActionFilter] = useState("All");

  const filteredActivities = useMemo(() => {
    return previewActivities.filter((activity) => {
      const matchesSearch = [
        activity.user,
        activity.email,
        activity.action,
        activity.module,
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase());

      const matchesStatus =
        statusFilter === "All" || activity.status === statusFilter;

      const matchesAction =
        actionFilter === "All" || activity.action === actionFilter;

      return matchesSearch && matchesStatus && matchesAction;
    });
  }, [search, statusFilter, actionFilter]);

  const successfulActivities = previewActivities.filter(
    (activity) => activity.status === "Success",
  ).length;

  const failedActivities = previewActivities.filter(
    (activity) => activity.status === "Failed",
  ).length;

  return (
    <div className="activity-page">
      <div className="activity-header">
        <div>
          <p className="activity-eyebrow">SECURITY & MONITORING</p>
          <h1>Activity Logs</h1>
          <p>Monitor user actions and organization activities.</p>
        </div>

        <span className="activity-preview-label">Preview Data</span>
      </div>

      <div className="activity-stat-grid">
        <article className="activity-stat-card">
          <span className="activity-stat-icon total">▤</span>
          <p>Total Activities</p>
          <h2>{previewActivities.length}</h2>
          <span>Recorded preview events</span>
        </article>

        <article className="activity-stat-card">
          <span className="activity-stat-icon success">✓</span>
          <p>Successful Actions</p>
          <h2>{successfulActivities}</h2>
          <span>Completed preview events</span>
        </article>

        <article className="activity-stat-card">
          <span className="activity-stat-icon failed">!</span>
          <p>Failed Actions</p>
          <h2>{failedActivities}</h2>
          <span>Unsuccessful preview events</span>
        </article>
      </div>

      <section className="activity-table-card">
        <div className="activity-table-heading">
          <div>
            <h2>Recent Activities</h2>
            <p>Review actions performed within the organization.</p>
          </div>
          <span className="activity-record-count">
            {filteredActivities.length} records
          </span>
        </div>

        <div className="activity-filters">
          <input
            type="search"
            placeholder="Search user, action or module..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Search activities"
          />

          <select
            value={actionFilter}
            onChange={(event) => setActionFilter(event.target.value)}
            aria-label="Filter by action"
          >
            <option value="All">All Actions</option>
            <option value="User Created">User Created</option>
            <option value="Login">Login</option>
            <option value="Role Updated">Role Updated</option>
            <option value="Login Attempt">Login Attempt</option>
            <option value="Organization Updated">Organization Updated</option>
          </select>

          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="Filter by status"
          >
            <option value="All">All Statuses</option>
            <option value="Success">Success</option>
            <option value="Failed">Failed</option>
          </select>
        </div>

        <div className="activity-table-wrapper">
          <table className="activity-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Action</th>
                <th>Module</th>
                <th>Date & Time</th>
                <th>Status</th>
              </tr>
            </thead>

            <tbody>
              {filteredActivities.length > 0 ? (
                filteredActivities.map((activity) => (
                  <tr key={activity.id}>
                    <td>
                      <div className="activity-user">
                        <strong>{activity.user}</strong>
                        <span>{activity.email}</span>
                      </div>
                    </td>
                    <td>{activity.action}</td>
                    <td>{activity.module}</td>
                    <td>{activity.date}</td>
                    <td>
                      <span
                        className={`activity-status ${activity.status.toLowerCase()}`}
                      >
                        {activity.status}
                      </span>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="activity-empty">
                    No activities match your search or filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="activity-table-footer">
          Showing {filteredActivities.length} of {previewActivities.length} preview
          records
        </div>
      </section>

      <div className="activity-information">
        <span>i</span>
        <p>
          These are sample preview records for interface development. They are
          not real audit events. Live activity data will be connected to the
          backend when the audit-log API is available.
        </p>
      </div>
    </div>
  );
};

export default ActivityLogs;
