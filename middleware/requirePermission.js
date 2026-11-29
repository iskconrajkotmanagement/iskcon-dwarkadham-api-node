import Admin from "../modules/admin/admin.model.js";

/**
 * Middleware to enforce tab/module level authorization.
 * Allows superadmins unrestricted access.
 * Checks allowedTabs array for regular admins.
 * Automatically treats legacy admin accounts (without a role) as superadmin for backward compatibility.
 *
 * @param {string | string[]} permissions - Single permission string or array of permissions (OR condition)
 */
export const requirePermission = (permissions) => {
  return async (req, res, next) => {
    try {
      if (!req.admin || !req.admin.id) {
        return res.status(401).json({ message: "Authentication required" });
      }

      const admin = await Admin.findById(req.admin.id).select(
        "name email role allowedTabs isActive"
      );

      if (!admin) {
        return res.status(401).json({ message: "Admin account not found" });
      }

      if (admin.isActive === false) {
        return res
          .status(403)
          .json({ message: "Your admin account has been deactivated" });
      }

      // Backward compatibility: If role is not set or is superadmin, grant full access
      if (!admin.role || admin.role === "superadmin") {
        req.adminUser = admin;
        return next();
      }

      // Check allowedTabs
      const requiredList = Array.isArray(permissions)
        ? permissions
        : [permissions];
      const hasPermission = requiredList.some((perm) =>
        admin.allowedTabs?.includes(perm)
      );

      if (!hasPermission) {
        return res.status(403).json({
          message: `Access denied. Requires permissions: ${requiredList.join(", ")}`,
        });
      }

      req.adminUser = admin;
      next();
    } catch (error) {
      console.error("Authorization check error:", error);
      res.status(500).json({ message: "Internal server error checking permissions" });
    }
  };
};

/**
 * Middleware requiring superadmin role.
 */
export const requireSuperAdmin = async (req, res, next) => {
  try {
    if (!req.admin || !req.admin.id) {
      return res.status(401).json({ message: "Authentication required" });
    }

    const admin = await Admin.findById(req.admin.id).select(
      "name email role allowedTabs isActive"
    );

    if (!admin) {
      return res.status(401).json({ message: "Admin account not found" });
    }

    if (admin.isActive === false) {
      return res
        .status(403)
        .json({ message: "Your admin account has been deactivated" });
    }

    // Backward compatibility: If role is not set or is superadmin, allow
    if (!admin.role || admin.role === "superadmin") {
      req.adminUser = admin;
      return next();
    }

    return res
      .status(403)
      .json({ message: "Access denied. Superadmin access required." });
  } catch (error) {
    console.error("Superadmin check error:", error);
    res.status(500).json({ message: "Internal server error checking superadmin access" });
  }
};

export default requirePermission;
