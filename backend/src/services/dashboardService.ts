import Organization from "../models/Organization.js";
import User from "../models/User.js";

interface DashboardOverviewInput {
  organizationId: string;
  userId: string;
}

export const getOrganizationDashboardOverview = async ({
  organizationId,
  userId,
}: DashboardOverviewInput) => {
  // Fetch organization and current user
  const [organization, currentUser] = await Promise.all([
    Organization.findById(organizationId).select(
      "name slug companyEmail companyDomain contactNumber companySize companyAddress status createdAt"
    ),
    User.findOne({
      _id: userId,
      organizationId,
      isActive: true,
    }).select("name email role"),
  ]);

  if (!organization) {
    throw new Error("Organization not found");
  }

  if (!currentUser) {
    throw new Error("User not found or inactive");
  }

  // Only owners and admins can access organization-wide statistics.
  let statistics:
    | { totalUsers: number; activeUsers: number; inactiveUsers: number }
    | undefined;

  if (currentUser.role === "owner" || currentUser.role === "admin") {
    const [totalUsers, activeUsers, inactiveUsers] = await Promise.all([
      User.countDocuments({ organizationId }),
      User.countDocuments({ organizationId, isActive: true }),
      User.countDocuments({ organizationId, isActive: false }),
    ]);

    statistics = {
      totalUsers,
      activeUsers,
      inactiveUsers,
    };
  }

  return {
    organization: {
      id: organization._id.toString(),
      name: organization.name,
      slug: organization.slug,
      companyEmail: organization.companyEmail || "",
      companyDomain: organization.companyDomain || "",
      contactNumber: organization.contactNumber || "",
      companySize: organization.companySize || "",
      companyAddress: organization.companyAddress || "",
      status: organization.status,
      createdAt: organization.createdAt,
    },

    currentUser: {
      id: currentUser._id.toString(),
      name: currentUser.name,
      email: currentUser.email,
      role: currentUser.role,
    },

    ...(statistics ? { statistics } : {}),
  };
};
