
import { useMemo, useState } from "react";
import "../styles/organization.css";

type OrganizationData = {
  id: string;
  name: string;
  companyEmail: string;
  companyDomain: string;
  contactNumber: string;
  companySize: string;
  companyAddress: string;
  status: string;
  createdAt: string;
};

type OrganizationProps = {
  userRole: string;
  organization: OrganizationData;
};

const sampleOrganizations: OrganizationData[] = [
  {
    id: "ORG-001",
    name: "LedgerGuard Technologies",
    companyEmail: "contact@ledgerguard.com",
    companyDomain: "ledgerguard.com",
    contactNumber: "+91 9876543210",
    companySize: "51-200",
    companyAddress: "Pune, Maharashtra",
    status: "Active",
    createdAt: "2026-01-15",
  },
  {
    id: "ORG-002",
    name: "TechNova Solutions",
    companyEmail: "info@technova.com",
    companyDomain: "technova.com",
    contactNumber: "+91 9876543211",
    companySize: "11-50",
    companyAddress: "Mumbai, Maharashtra",
    status: "Active",
    createdAt: "2026-02-10",
  },
  {
    id: "ORG-003",
    name: "CloudSphere Systems",
    companyEmail: "hello@cloudsphere.com",
    companyDomain: "cloudsphere.com",
    contactNumber: "+91 9876543212",
    companySize: "201-500",
    companyAddress: "Bengaluru, Karnataka",
    status: "Pending",
    createdAt: "2026-03-05",
  },
  {
    id: "ORG-004",
    name: "NexGen Digital",
    companyEmail: "contact@nexgen.com",
    companyDomain: "nexgen.com",
    contactNumber: "+91 9876543213",
    companySize: "1-10",
    companyAddress: "Delhi, India",
    status: "Inactive",
    createdAt: "2026-04-12",
  },
];

const Organization = ({ userRole, organization }: OrganizationProps) => {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [selectedOrganization, setSelectedOrganization] =
    useState<OrganizationData | null>(null);

  const isSuperAdmin = userRole.toLowerCase() === "super_admin";

  const filteredOrganizations = useMemo(() => {
    return sampleOrganizations.filter((item) => {
      const matchesSearch =
        item.name.toLowerCase().includes(search.toLowerCase()) ||
        item.companyEmail.toLowerCase().includes(search.toLowerCase());

      const matchesStatus =
        statusFilter === "All" || item.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [search, statusFilter]);

  if (!isSuperAdmin) {
    return (
      <section className="organization-page">
        <div className="organization-heading">
          <div>
            <p className="organization-eyebrow">Company management</p>
            <h2>My Organization</h2>
            <p>View your registered company information.</p>
          </div>
          <span className="organization-status status-active">
            {organization.status}
          </span>
        </div>

        <div className="organization-profile">
          <div className="organization-profile-header">
            <div className="organization-avatar">
              {organization.name.charAt(0).toUpperCase()}
            </div>
            <div>
              <h3>{organization.name}</h3>
              <p>{organization.companyDomain}</p>
            </div>
          </div>

          <div className="organization-details-grid">
            <div>
              <span>Organization ID</span>
              <strong>{organization.id}</strong>
            </div>
            <div>
              <span>Company Email</span>
              <strong>{organization.companyEmail}</strong>
            </div>
            <div>
              <span>Contact Number</span>
              <strong>{organization.contactNumber}</strong>
            </div>
            <div>
              <span>Company Size</span>
              <strong>{organization.companySize}</strong>
            </div>
            <div>
              <span>Location</span>
              <strong>{organization.companyAddress}</strong>
            </div>
            <div>
              <span>Registered On</span>
              <strong>{organization.createdAt}</strong>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const activeCount = sampleOrganizations.filter(
    (item) => item.status === "Active"
  ).length;

  const pendingCount = sampleOrganizations.filter(
    (item) => item.status === "Pending"
  ).length;

  return (
    <section className="organization-page">
      <div className="organization-heading">
        <div>
          <p className="organization-eyebrow">Platform management</p>
          <h2>Organizations</h2>
          <p>Monitor and manage all registered organizations.</p>
        </div>
      </div>

      <div className="organization-stats">
        <div className="organization-stat-card">
          <span>Total Organizations</span>
          <strong>{sampleOrganizations.length}</strong>
        </div>
        <div className="organization-stat-card">
          <span>Active Organizations</span>
          <strong>{activeCount}</strong>
        </div>
        <div className="organization-stat-card">
          <span>Pending Organizations</span>
          <strong>{pendingCount}</strong>
        </div>
      </div>

      <div className="organization-directory">
        <div className="organization-directory-header">
          <div>
            <h3>Organization Directory</h3>
            <p>Search and review registered companies.</p>
          </div>
        </div>

        <div className="organization-toolbar">
          <input
            type="search"
            placeholder="Search organizations..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />

          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Pending">Pending</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>

        <div className="organization-table-wrapper">
          <table className="organization-table">
            <thead>
              <tr>
                <th>Organization</th>
                <th>Email</th>
                <th>Location</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrganizations.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.name}</strong>
                    <small>{item.id}</small>
                  </td>
                  <td>{item.companyEmail}</td>
                  <td>{item.companyAddress}</td>
                  <td>
                    <span
                      className={`organization-status status-${item.status.toLowerCase()}`}
                    >
                      {item.status}
                    </span>
                  </td>
                  <td>
                    <button
                      className="organization-view-button"
                      onClick={() => setSelectedOrganization(item)}
                    >
                      View Details
                    </button>
                  </td>
                </tr>
              ))}

              {filteredOrganizations.length === 0 && (
                <tr>
                  <td colSpan={5} className="organization-empty">
                    No organizations found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedOrganization && (
        <div
          className="organization-modal-overlay"
          onClick={() => setSelectedOrganization(null)}
        >
          <div
            className="organization-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="organization-modal-header">
              <div>
                <p>Organization details</p>
                <h3>{selectedOrganization.name}</h3>
              </div>
              <button
                className="organization-modal-close"
                onClick={() => setSelectedOrganization(null)}
                aria-label="Close details"
              >
                ×
              </button>
            </div>

            <div className="organization-details-grid">
              <div>
                <span>Organization ID</span>
                <strong>{selectedOrganization.id}</strong>
              </div>
              <div>
                <span>Company Email</span>
                <strong>{selectedOrganization.companyEmail}</strong>
              </div>
              <div>
                <span>Domain</span>
                <strong>{selectedOrganization.companyDomain}</strong>
              </div>
              <div>
                <span>Contact Number</span>
                <strong>{selectedOrganization.contactNumber}</strong>
              </div>
              <div>
                <span>Company Size</span>
                <strong>{selectedOrganization.companySize}</strong>
              </div>
              <div>
                <span>Location</span>
                <strong>{selectedOrganization.companyAddress}</strong>
              </div>
              <div>
                <span>Registered On</span>
                <strong>{selectedOrganization.createdAt}</strong>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export default Organization;
