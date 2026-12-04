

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

const Organization = ({ userRole, organization }: OrganizationProps) => {
  const roleLabel =
    userRole.charAt(0).toUpperCase() + userRole.slice(1);

  const registeredDate = organization.createdAt
    ? new Date(organization.createdAt).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "Not available";

  const statusClass = organization.status.toLowerCase();

  return (
    <section className="organization-page">
      <div className="organization-heading">
        <div>
          <p className="organization-eyebrow">
            {userRole === "owner"
              ? "Company Management"
              : userRole === "admin"
                ? "Organization Administration"
                : "Company Information"}
          </p>
          <h2>My Organization</h2>
          <p>
            {userRole === "owner"
              ? "View your organization details and manage company information."
              : "View your registered organization's information and details."}
          </p>
        </div>

        <span
          className={`organization-status status-${statusClass}`}
        >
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
            <strong>{organization.companyEmail || "Not provided"}</strong>
          </div>

          <div>
            <span>Company Domain</span>
            <strong>{organization.companyDomain || "Not provided"}</strong>
          </div>

          <div>
            <span>Contact Number</span>
            <strong>{organization.contactNumber || "Not provided"}</strong>
          </div>

          <div>
            <span>Company Size</span>
            <strong>{organization.companySize || "Not provided"}</strong>
          </div>

          <div>
            <span>Location</span>
            <strong>{organization.companyAddress || "Not provided"}</strong>
          </div>

          <div>
            <span>Registered On</span>
            <strong>{registeredDate}</strong>
          </div>

          <div>
            <span>Your Access</span>
            <strong>{roleLabel}</strong>
          </div>
        </div>
      </div>
    </section>
  );
};

export default Organization;
