import type { DashboardResponse } from "../services/api";
import "../styles/analytics.css";

type AnalyticsProps = {
  statistics?: DashboardResponse["statistics"];
};

const Analytics = ({ statistics }: AnalyticsProps) => {
  if (!statistics) {
    return (
      <div className="analytics-page">
        <div className="analytics-empty">
          <h2>Analytics data unavailable</h2>
          <p>User statistics could not be retrieved from the dashboard API.</p>
        </div>
      </div>
    );
  }

  const { totalUsers, activeUsers, inactiveUsers } = statistics;

  const activePercentage =
    totalUsers > 0 ? (activeUsers / totalUsers) * 100 : 0;

  const inactivePercentage =
    totalUsers > 0 ? (inactiveUsers / totalUsers) * 100 : 0;

  const maximumUsers = Math.max(activeUsers, inactiveUsers, 1);

  return (
    <div className="analytics-page">
      <div className="analytics-header">
        <div>
          <p className="analytics-eyebrow">ORGANIZATION INSIGHTS</p>
          <h1>Analytics Overview</h1>
          <p>Understand your organization's user statistics and distribution.</p>
        </div>

        <span className="analytics-live-label">
          <span />
          Dashboard Data
        </span>
      </div>

      <div className="analytics-stat-grid">
        <article className="analytics-stat-card">
          <span className="analytics-stat-icon total">♙</span>
          <p>Total Users</p>
          <h2>{totalUsers}</h2>
          <span className="analytics-stat-caption">
            Registered organization users
          </span>
        </article>

        <article className="analytics-stat-card">
          <span className="analytics-stat-icon active">✓</span>
          <p>Active Users</p>
          <h2>{activeUsers}</h2>
          <span className="analytics-stat-caption">
            {activePercentage.toFixed(1)}% of total users
          </span>
        </article>

        <article className="analytics-stat-card">
          <span className="analytics-stat-icon inactive">!</span>
          <p>Inactive Users</p>
          <h2>{inactiveUsers}</h2>
          <span className="analytics-stat-caption">
            {inactivePercentage.toFixed(1)}% of total users
          </span>
        </article>
      </div>

      <div className="analytics-chart-grid">
        {/* Horizontal comparison chart */}
        <section className="analytics-chart-card">
          <div className="analytics-chart-heading">
            <div>
              <h2>User Comparison</h2>
              <p>Active users compared with inactive users</p>
            </div>
            <span className="analytics-chart-tag">Horizontal Bar</span>
          </div>

          <div className="analytics-chart-visual analytics-horizontal-visual">
            <div className="analytics-bar-chart">
              <div className="analytics-bar-item">
                <div className="analytics-static-bar-heading">
                  <span>Active Users</span>
                  <strong>{activeUsers}</strong>
                </div>
                <div className="analytics-bar-track analytics-rotating-track">
                  <div
                    className="analytics-bar-fill active-bar"
                    style={{
                      width: `${(activeUsers / maximumUsers) * 100}%`,
                    }}
                  />
                </div>
              </div>

              <div className="analytics-bar-item">
                <div className="analytics-static-bar-heading">
                  <span>Inactive Users</span>
                  <strong>{inactiveUsers}</strong>
                </div>
                <div className="analytics-bar-track analytics-rotating-track">
                  <div
                    className="analytics-bar-fill inactive-bar"
                    style={{
                      width: `${(inactiveUsers / maximumUsers) * 100}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          <p className="analytics-hover-hint">
            Hover over the bars to see the 3D rotation
          </p>
        </section>

        {/* Vertical 3D bar chart */}
        <section className="analytics-chart-card">
          <div className="analytics-chart-heading">
            <div>
              <h2>User Activity</h2>
              <p>Vertical comparison of user activity</p>
            </div>
            <span className="analytics-chart-tag">3D Bar Chart</span>
          </div>

          <div className="analytics-chart-visual analytics-vertical-visual">
            <div className="analytics-vertical-chart">
              <div className="analytics-vertical-column">
                <strong className="analytics-vertical-value">
                  {activeUsers}
                </strong>

                <div className="analytics-vertical-bar-area">
                  <div
                    className="analytics-vertical-bar analytics-vertical-active"
                    style={{
                      height: `${(activeUsers / maximumUsers) * 100}%`,
                    }}
                  />
                </div>

                <span className="analytics-vertical-label">Active</span>
              </div>

              <div className="analytics-vertical-column">
                <strong className="analytics-vertical-value">
                  {inactiveUsers}
                </strong>

                <div className="analytics-vertical-bar-area">
                  <div
                    className="analytics-vertical-bar analytics-vertical-inactive"
                    style={{
                      height: `${(inactiveUsers / maximumUsers) * 100}%`,
                    }}
                  />
                </div>

                <span className="analytics-vertical-label">Inactive</span>
              </div>
            </div>
          </div>

          <p className="analytics-hover-hint">
            Hover over the bars to see the 3D rotation
          </p>
        </section>
      </div>

      <div className="analytics-information">
        <span className="analytics-information-icon">i</span>
        <p>
          Statistics are retrieved from your organization's dashboard API.
          Historical activity data is not currently available.
        </p>
      </div>
    </div>
  );
};

export default Analytics;
