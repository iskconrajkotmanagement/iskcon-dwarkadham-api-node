import express from "express";
import crypto from "crypto";
import axios from "axios";
import https from "https";
import GuestHouseBooking from "../modules/guesthouse/guesthouseBooking.model.js";
import GuestHouseRoom from "../modules/guesthouse/guesthouseRoom.model.js";
import { getAvailableInventory, calculateBestCombination } from "../utils/bookingLogic.js";
import auth from "../middleware/auth.js";
import { requirePermission } from "../middleware/requirePermission.js";
import apiKeyAuth from "../middleware/apiKeyAuth.js";
import { EmailFallbacks } from "../config/constants.js";

const router = express.Router();

console.log("Guesthouse router loaded");

// ── Debug: Ping ────────────────────────────────────────────────
router.get("/ping", (req, res) => res.send("pong"));
router.get("/test-route", (req, res) => res.json({ message: "Guesthouse router is alive" }));

// ── Admin: Manual Booking ──────────────────────────────────────────
router.post("/admin/manual-book", auth, requirePermission("guesthouse"), async (req, res) => {
  console.log("Manual booking hit");
  try {
    const {
      checkIn,
      checkOut,
      guests,
      selectedRooms,
      customer_name,
      customer_phone,
      customer_email,
      totalPrice,
      specialRequests,
    } = req.body;

    if (!checkIn || !checkOut || !guests || !selectedRooms || !customer_name || !customer_phone || !totalPrice) {
      return res.status(400).json({ success: false, message: "Missing required fields" });
    }

    const checkInDate = new Date(checkIn);
    const checkOutDate = new Date(checkOut);

    if (checkOutDate <= checkInDate) {
      return res.status(400).json({ success: false, message: "Check-out must be after check-in" });
    }

    // Revalidate availability
    const inventory = await getAvailableInventory(checkInDate, checkOutDate);
    for (const room of selectedRooms) {
      if (!inventory[room.roomTypeId] || inventory[room.roomTypeId].available_count < room.number_of_rooms) {
        return res.status(400).json({ success: false, message: `Room ${room.roomTypeId} is no longer available.` });
      }
    }

    const bookingId = "ISKCON-RJT-MAN-" + Math.random().toString(36).substr(2, 6).toUpperCase();
    
    const newBooking = new GuestHouseBooking({
      bookingId,
      checkIn: checkInDate,
      checkOut: checkOutDate,
      guests,
      rooms: selectedRooms,
      user: {
        name: customer_name,
        phone: customer_phone,
        email: customer_email || EmailFallbacks.BOOKING_EMAIL_FALLBACK,
      },
      totalPrice,
      specialRequests,
      paymentStatus: "paid", // For manual bookings, we assume it's handled offline
      status: "confirmed",
    });

    await newBooking.save();

    res.json({
      success: true,
      message: "Manual booking created successfully",
      booking: newBooking,
    });
  } catch (error) {
    console.error("Manual booking error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// ── Flexible Auth (Allows Public OR API Key) ───────────────────
const publicOrApiKey = (req, res, next) => {
  if (req.header("x-api-key")) {
    return apiKeyAuth(req, res, next);
  }
  next(); // Allow public web access
};

// ── Admin: Get All Bookings ─────────────────────────────────────
router.get("/admin/bookings", auth, requirePermission("guesthouse"), async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const bookings = await GuestHouseBooking.find()
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await GuestHouseBooking.countDocuments();

    res.json({
      success: true,
      bookings,
      totalPages: Math.ceil(total / limit),
      currentPage: page,
      total,
    });
  } catch (error) {
    console.error("Admin bookings error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// ── Admin: Toggle Review Status ──────────────────────────────────
router.patch("/admin/bookings/:id/review", auth, requirePermission("guesthouse"), async (req, res) => {
  try {
    const { isReviewed } = req.body;
    const booking = await GuestHouseBooking.findByIdAndUpdate(
      req.params.id,
      { isReviewed },
      { returnDocument: "after" }
    );

    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found" });
    }

    res.json({ success: true, booking });
  } catch (error) {
    console.error("Review toggle error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// ── Check Availability ──────────────────────────────────────────
router.post("/check-availability", publicOrApiKey, async (req, res) => {

  try {
    const { checkIn, checkOut, guests, roomPreference } = req.body;

    if (!checkIn || !checkOut || !guests || !roomPreference) {
      return res.status(400).json({ success: false, message: "Missing required fields" });
    }

    const checkInDate = new Date(checkIn);
    const checkOutDate = new Date(checkOut);

    if (checkOutDate <= checkInDate) {
      return res.status(400).json({ success: false, message: "Check-out must be after check-in" });
    }

    const inventory = await getAvailableInventory(checkInDate, checkOutDate);
    const result = calculateBestCombination(guests, roomPreference, inventory);

    if (!result.success) {
      return res.status(400).json(result);
    }

    // Calculate number of nights
    const diffTime = Math.abs(checkOutDate - checkInDate);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    res.json({
      success: true,
      ...result,
      nights: diffDays,
      totalPrice: result.totalPrice * diffDays,
    });
  } catch (error) {
    console.error("Check availability error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// ── Book Room ───────────────────────────────────────────────────
router.post("/book-room", publicOrApiKey, async (req, res) => {

  try {
    let { checkIn, checkOut, guests, selectedRooms, customer_name, customer_phone, customer_email, totalPrice, specialRequests } = req.body;

    if (
      !customer_name ||
      !customer_phone ||
      !selectedRooms
    ) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    // Handle stringified rooms if they arrive that way
    if (typeof selectedRooms === "string") {
      try {
        selectedRooms = JSON.parse(selectedRooms);
      } catch (e) {
        console.error("JSON parse failed for selectedRooms:", e.message);
        return res.status(400).json({ success: false, message: "Invalid selectedRooms format: " + e.message });
      }
    }

    if (!Array.isArray(selectedRooms)) {
      return res.status(400).json({ success: false, message: "selectedRooms must be an array" });
    }

    // Revalidate availability
    const checkInDate = new Date(checkIn);
    const checkOutDate = new Date(checkOut);
    const inventory = await getAvailableInventory(checkInDate, checkOutDate);

    for (const room of selectedRooms) {
      if (!inventory[room.roomTypeId] || inventory[room.roomTypeId].available_count < room.number_of_rooms) {
        return res.status(400).json({ success: false, message: `Room ${room.roomTypeId} is no longer available.` });
      }
    }

    const bookingId = "ISKCON-RJT-" + Math.random().toString(36).substr(2, 9).toUpperCase();
    const txnid = ("BK" + Date.now()).substring(0, 40);

    const newBooking = new GuestHouseBooking({
      bookingId,
      txnid,
      checkIn: checkInDate,
      checkOut: checkOutDate,
      guests,
      rooms: selectedRooms,
      user: {
        name: customer_name,
        phone: customer_phone,
        email: customer_email || EmailFallbacks.BOOKING_EMAIL_FALLBACK,
      },
      totalPrice,
      specialRequests,
      paymentStatus: "pending",
      status: "confirmed",
    });

    await newBooking.save();

    // Easebuzz Integration
    const env = (process.env.EASEBUZZ_ENV || "test").trim().toLowerCase();
    const config = {
      key: (process.env.EASEBUZZ_KEY || "").trim().replace(/^["']|["']$/g, ""),
      salt: (process.env.EASEBUZZ_SALT || "").trim().replace(/^["']|["']$/g, ""),
    };

    let baseUrl = env === "prod" || env === "production" ? "https://pay.easebuzz.in" : "https://testpay.easebuzz.in";

    const paymentData = {
      key: config.key,
      txnid: txnid,
      amount: parseFloat(totalPrice).toFixed(2),
      productinfo: `Guest House Booking ${bookingId}`,
      firstname: customer_name,
      phone: customer_phone,
      email: customer_email || EmailFallbacks.BOOKING_EMAIL_FALLBACK,
      surl: (process.env.EASEBUZZ_SUCCESS_URL_GUESTHOUSE || process.env.EASEBUZZ_SUCCESS_URL || "").trim(),
      furl: (process.env.EASEBUZZ_FAILURE_URL_GUESTHOUSE || process.env.EASEBUZZ_FAILURE_URL || "").trim(),
      udf1: "GuestHouse",
      udf2: bookingId,
      udf3: "", udf4: "", udf5: "", udf6: "", udf7: "", udf8: "", udf9: "", udf10: "",
    };

    // Strict Validation
    const requiredFields = ["key", "txnid", "amount", "productinfo", "firstname", "phone", "email", "surl", "furl"];
    for (const field of requiredFields) {
      if (!paymentData[field]) {
        console.error(`Missing required Easebuzz field: ${field}`);
        return res.status(400).json({ success: false, message: `Missing required field: ${field}` });
      }
    }

    // Generate Hash (Simplified for this script, should use the logic from payment.js)
    const hashString = `${config.key}|${paymentData.txnid}|${paymentData.amount}|${paymentData.productinfo}|${paymentData.firstname}|${paymentData.email}|${paymentData.udf1}|${paymentData.udf2}|||||||||${config.salt}`;
    paymentData.hash = crypto.createHash("sha512").update(hashString).digest("hex");

    console.log("Initiating Easebuzz payment for Booking:", bookingId, "at", baseUrl);
    console.log(`Using Key: ${paymentData.key.substring(0, 3)}...${paymentData.key.slice(-3)}`);

    const params = new URLSearchParams();
    for (const key in paymentData) params.append(key, paymentData[key]);

    const httpsAgent = new https.Agent({ keepAlive: true });
    const response = await axios.post(`${baseUrl}/payment/initiateLink`, params.toString(), {
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      httpsAgent,
      timeout: 30000,
      family: 4,
    });

    if (response.data && response.data.status === 1) {
      const access_key = response.data.data;
      res.json({
        success: true,
        access_key: access_key,
        baseUrl: baseUrl,
        payment_url: `${baseUrl}/pay/${access_key}`,
        bookingId: bookingId,
      });
    } else {
      res.status(400).json({ success: false, message: "Payment initiation failed", details: response.data });
    }
  } catch (error) {
    console.error("Booking error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// ── Check Availability and Book Room ────────────────────────────
router.post("/check-availability-and-book", publicOrApiKey, async (req, res) => {
  try {
    const {
      checkIn, checkOut, guests, roomPreference,
      customer_name, customer_phone, customer_email, specialRequests
    } = req.body;

    if (!checkIn || !checkOut || !guests || !roomPreference || !customer_name || !customer_phone) {
      return res.status(400).json({ success: false, message: "Missing required fields" });
    }

    const checkInDate = new Date(checkIn);
    const checkOutDate = new Date(checkOut);

    if (checkOutDate <= checkInDate) {
      return res.status(400).json({ success: false, message: "Check-out must be after check-in" });
    }

    // 1. Check Availability
    const inventory = await getAvailableInventory(checkInDate, checkOutDate);
    const result = calculateBestCombination(guests, roomPreference, inventory);

    if (!result.success) {
      return res.status(400).json(result);
    }

    // Calculate number of nights and total price
    const diffTime = Math.abs(checkOutDate - checkInDate);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    const totalPrice = result.totalPrice * diffDays;
    const selectedRooms = result.selectedRooms;

    // 2. Create Booking
    const bookingId = "ISKCON-RJT-" + Math.random().toString(36).substr(2, 9).toUpperCase();
    const txnid = ("BK" + Date.now()).substring(0, 40);

    const newBooking = new GuestHouseBooking({
      bookingId,
      txnid,
      checkIn: checkInDate,
      checkOut: checkOutDate,
      guests,
      rooms: selectedRooms,
      user: {
        name: customer_name,
        phone: customer_phone,
        email: customer_email || EmailFallbacks.BOOKING_EMAIL_FALLBACK,
      },
      totalPrice,
      specialRequests,
      paymentStatus: "pending",
      status: "confirmed",
    });

    await newBooking.save();

    // 3. Easebuzz Integration
    const env = (process.env.EASEBUZZ_ENV || "test").trim().toLowerCase();
    const config = {
      key: (process.env.EASEBUZZ_KEY || "").trim().replace(/^["']|["']$/g, ""),
      salt: (process.env.EASEBUZZ_SALT || "").trim().replace(/^["']|["']$/g, ""),
    };

    let baseUrl = env === "prod" || env === "production" ? "https://pay.easebuzz.in" : "https://testpay.easebuzz.in";

    const paymentData = {
      key: config.key,
      txnid: txnid,
      amount: parseFloat(totalPrice).toFixed(2),
      productinfo: `Guest House Booking ${bookingId}`,
      firstname: customer_name,
      phone: customer_phone,
      email: customer_email || EmailFallbacks.BOOKING_EMAIL_FALLBACK,
      surl: (process.env.EASEBUZZ_SUCCESS_URL || "").trim(),
      furl: (process.env.EASEBUZZ_FAILURE_URL || "").trim(),
      udf1: "GuestHouse",
      udf2: bookingId,
      udf3: "", udf4: "", udf5: "", udf6: "", udf7: "", udf8: "", udf9: "", udf10: "",
    };

    // Strict Validation
    const requiredFields = ["key", "txnid", "amount", "productinfo", "firstname", "phone", "email", "surl", "furl"];
    for (const field of requiredFields) {
      if (!paymentData[field]) {
        console.error(`Missing required Easebuzz field in check-and-book: ${field}`);
        return res.status(400).json({ success: false, message: `Missing required field: ${field}` });
      }
    }

    const hashString = `${config.key}|${paymentData.txnid}|${paymentData.amount}|${paymentData.productinfo}|${paymentData.firstname}|${paymentData.email}|${paymentData.udf1}|${paymentData.udf2}|||||||||${config.salt}`;
    paymentData.hash = crypto.createHash("sha512").update(hashString).digest("hex");

    console.log(`Initiating Easebuzz (Env: ${env}) for Booking: ${bookingId} at ${baseUrl}`);
    console.log(`Using Key: ${paymentData.key.substring(0, 3)}...${paymentData.key.slice(-3)}`);

    const params = new URLSearchParams();
    for (const key in paymentData) params.append(key, paymentData[key]);

    const httpsAgent = new https.Agent({ keepAlive: true });
    const response = await axios.post(`${baseUrl}/payment/initiateLink`, params.toString(), {
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      httpsAgent,
      timeout: 30000,
      family: 4,
    });

    if (response.data && response.data.status === 1) {
      const access_key = response.data.data;
      res.json({
        success: true,
        access_key: access_key,
        baseUrl: baseUrl,
        payment_url: `${baseUrl}/pay/${access_key}`,
        bookingId: bookingId,
      });
    } else {
      res.status(400).json({ success: false, message: "Payment initiation failed", details: response.data });
    }
  } catch (error) {
    console.error("Check and book error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

// ── Admin: Cancel Booking ──────────────────────────────────────────────
router.post("/cancel-booking", auth, requirePermission("guesthouse"), async (req, res) => {
  try {
    const { bookingId } = req.body;
    const booking = await GuestHouseBooking.findOne({ bookingId });

    if (!booking) {
      return res.status(404).json({ success: false, message: "Booking not found" });
    }

    booking.status = "cancelled";
    await booking.save();

    res.json({ success: true, message: "Booking cancelled successfully" });
  } catch (error) {
    console.error("Cancel booking error:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

export default router;
