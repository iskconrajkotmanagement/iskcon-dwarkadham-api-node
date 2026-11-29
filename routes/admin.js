import express from "express";
import jwt from "jsonwebtoken";
import Admin from "../modules/admin/admin.model.js";
import Donation from "../modules/donation/donation.model.js";
import Event from "../modules/event/event.model.js";
import Blog from "../modules/blog/blog.model.js";
import Contact from "../modules/contact/contact.model.js";
import GuestHouseBooking from "../modules/guesthouse/guesthouseBooking.model.js";
import Video from "../modules/video/video.model.js";
import Darshan from "../modules/darshan/darshan.model.js";
import Gallery from "../modules/gallery/gallery.model.js";
import Form from "../modules/form/form.model.js";
import Media from "../modules/media/media.model.js";
import auth from "../middleware/auth.js";
import {
  requirePermission,
  requireSuperAdmin,
} from "../middleware/requirePermission.js";
import { ADMIN_TABS, ALL_TAB_IDS } from "../config/permissions.js";
import { getPagination } from "../utils/pagination.js";
import cloudinary from "../config/cloudinary.js";

const router = express.Router();

// Helper to sanitize admin output (remove password, resolve effective role/tabs)
const formatAdminResponse = (admin) => {
  const role = admin.role || "superadmin";
  const allowedTabs = role === "superadmin" ? ALL_TAB_IDS : admin.allowedTabs || [];
  return {
    id: admin._id,
    email: admin.email,
    name: admin.name || "",
    role,
    allowedTabs,
    isActive: admin.isActive !== false,
    createdAt: admin.createdAt,
    updatedAt: admin.updatedAt,
  };
};

// ── Authentication Routes ─────────────────────────────────────────────

// Login Route
router.post("/login", async (req, res) => {
  const { email, password } = req.body;

  try {
    const admin = await Admin.findOne({ email });
    if (!admin) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    if (admin.isActive === false) {
      return res
        .status(403)
        .json({ message: "Your admin account has been deactivated" });
    }

    const isMatch = await admin.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const token = jwt.sign({ id: admin._id }, process.env.JWT_SECRET, {
      expiresIn: "1d",
    });

    res.json({
      token,
      admin: formatAdminResponse(admin),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Current Admin Profile Route (Verification & Fresh Permissions)
router.get("/me", auth, async (req, res) => {
  try {
    const admin = await Admin.findById(req.admin.id).select("-password");
    if (!admin) {
      return res.status(404).json({ message: "Admin not found" });
    }

    if (admin.isActive === false) {
      return res
        .status(403)
        .json({ message: "Your admin account has been deactivated" });
    }

    res.json({
      admin: formatAdminResponse(admin),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Master Tabs List
router.get("/tabs", auth, (req, res) => {
  res.json({ tabs: ADMIN_TABS });
});

// ── Admin User Management (Superadmin Only) ───────────────────────────

// List all admin accounts
router.get("/users", auth, requireSuperAdmin, async (req, res) => {
  try {
    const admins = await Admin.find().select("-password").sort({ createdAt: -1 });
    const formatted = admins.map(formatAdminResponse);
    res.json({ users: formatted });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Create a new admin account
router.post("/users", auth, requireSuperAdmin, async (req, res) => {
  try {
    const { email, password, name, role = "admin", allowedTabs = [] } = req.body;

    if (!email || !password) {
      return res
        .status(400)
        .json({ message: "Email and password are required" });
    }

    if (password.length < 6) {
      return res
        .status(400)
        .json({ message: "Password must be at least 6 characters" });
    }

    const existingAdmin = await Admin.findOne({ email: email.toLowerCase().trim() });
    if (existingAdmin) {
      return res
        .status(400)
        .json({ message: "An admin with this email already exists" });
    }

    // Filter allowed tabs against master list
    const validTabs = allowedTabs.filter((tabId) => ALL_TAB_IDS.includes(tabId));

    const newAdmin = new Admin({
      email: email.toLowerCase().trim(),
      password,
      name: name?.trim() || "",
      role: role === "superadmin" ? "superadmin" : "admin",
      allowedTabs: role === "superadmin" ? [] : validTabs,
      isActive: true,
    });

    await newAdmin.save();

    res.status(201).json({
      success: true,
      message: "Admin created successfully",
      user: formatAdminResponse(newAdmin),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Update an existing admin account
router.put("/users/:id", auth, requireSuperAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, role, allowedTabs, isActive, password } = req.body;

    const targetAdmin = await Admin.findById(id);
    if (!targetAdmin) {
      return res.status(404).json({ message: "Admin not found" });
    }

    // Safety: prevent superadmin from deactivating or demoting themselves
    const isSelf = req.admin.id.toString() === id.toString();
    if (isSelf) {
      if (isActive === false) {
        return res
          .status(400)
          .json({ message: "You cannot deactivate your own account" });
      }
      if (role && role !== "superadmin") {
        return res
          .status(400)
          .json({ message: "You cannot demote your own superadmin role" });
      }
    }

    if (name !== undefined) targetAdmin.name = name.trim();
    if (isActive !== undefined && !isSelf) targetAdmin.isActive = Boolean(isActive);

    if (role && ["superadmin", "admin"].includes(role) && !isSelf) {
      targetAdmin.role = role;
    }

    if (Array.isArray(allowedTabs)) {
      targetAdmin.allowedTabs = allowedTabs.filter((tabId) =>
        ALL_TAB_IDS.includes(tabId)
      );
    }

    if (password && password.trim().length >= 6) {
      targetAdmin.password = password.trim();
    }

    await targetAdmin.save();

    res.json({
      success: true,
      message: "Admin updated successfully",
      user: formatAdminResponse(targetAdmin),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Delete an admin account
router.delete("/users/:id", auth, requireSuperAdmin, async (req, res) => {
  try {
    const { id } = req.params;

    if (req.admin.id.toString() === id.toString()) {
      return res
        .status(400)
        .json({ message: "You cannot delete your own account" });
    }

    const deleted = await Admin.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ message: "Admin not found" });
    }

    res.json({
      success: true,
      message: "Admin deleted successfully",
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// ── Module Protected Admin Routes ─────────────────────────────────────

// Get Donations Route (Protected with Pagination and Module Permission)
router.get("/donations", auth, requirePermission("donations"), async (req, res) => {
  try {
    const { startDate, endDate, status, cause } = req.query;
    const { page, limit, skip } = getPagination(req.query, 20);

    // Default to today
    let start = new Date();
    start.setHours(0, 0, 0, 0);

    let end = new Date();
    end.setHours(23, 59, 59, 999);

    if (startDate) {
      start = new Date(startDate);
      start.setHours(0, 0, 0, 0);
    }

    if (endDate) {
      end = new Date(endDate);
      end.setHours(23, 59, 59, 999);
    }

    const query = {
      createdAt: { $gte: start, $lte: end },
    };

    if (status && status !== "all") {
      query.status = status;
    }

    if (cause && cause !== "all") {
      query.cause = new RegExp(cause, "i");
    }

    const total = await Donation.countDocuments(query);
    const donations = await Donation.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    // Calculate total amount for the filtered period (all successes, not just the page)
    const allFilteredDonations = await Donation.find({
      ...query,
      status: "success",
    }).select("amount");

    const totalAmount = allFilteredDonations.reduce(
      (sum, d) => sum + d.amount,
      0,
    );

    res.json({
      donations,
      totalAmount,
      currentPage: page,
      totalPages: Math.ceil(total / limit),
      totalDonations: total,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Dashboard Stats Route (Protected with Module Permission)
router.get("/dashboard", auth, requirePermission("dashboard"), async (req, res) => {
  try {
    let startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    let endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    const todayDonationsQuery = {
      createdAt: { $gte: startOfToday, $lte: endOfToday },
      status: "success",
    };

    const [
      events,
      blogs,
      submissions,
      donations,
      bookings,
      videos,
      darshans,
      gallery,
      forms,
      todaysDonations,
    ] = await Promise.all([
      Event.countDocuments(),
      Blog.countDocuments(),
      Contact.countDocuments(),
      Donation.countDocuments({
        createdAt: { $gte: startOfToday, $lte: endOfToday },
      }),
      GuestHouseBooking.countDocuments(),
      Video.countDocuments(),
      Darshan.countDocuments(),
      Gallery.countDocuments(),
      Form.countDocuments(),
      Donation.find(todayDonationsQuery).select("amount"),
    ]);

    const donationsAmount = todaysDonations.reduce(
      (sum, d) => sum + d.amount,
      0,
    );

    res.json({
      stats: {
        events,
        blogs,
        submissions,
        donations,
        donationsAmount,
        bookings,
        videos,
        darshans,
        gallery,
        forms,
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Manual Media Cleanup Route (Superadmin Only)
router.post("/cleanup-media", auth, requireSuperAdmin, async (req, res) => {
  try {
    // If 'days' query param is provided, use it. Otherwise, clean all unused media immediately.
    const days = req.query.days ? parseInt(req.query.days) : 0;
    const dateLimit = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const staleMedia = await Media.find({
      in_use: false,
      updatedAt: { $lte: dateLimit },
    });

    if (staleMedia.length === 0) {
      return res.json({
        success: true,
        message: "No unused media found to clean up.",
        deletedCount: 0,
      });
    }

    const results = await Promise.allSettled(
      staleMedia.map(async (media) => {
        await cloudinary.uploader.destroy(media.public_id);
        await Media.findByIdAndDelete(media._id);
      }),
    );

    const successful = results.filter((r) => r.status === "fulfilled").length;
    const failed = results.filter((r) => r.status === "rejected").length;

    res.json({
      success: true,
      message: `Cleanup complete. Deleted: ${successful}, Failed: ${failed}.`,
      deletedCount: successful,
      failedCount: failed,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
