import express from "express";
import crypto from "crypto";
import axios from "axios";
import https from "https";
import "dotenv/config";
import Donation from "../modules/donation/donation.model.js";
import GuestHouseBooking from "../modules/guesthouse/guesthouseBooking.model.js";
import { sendEmail, sendSingleEmail } from "../services/emailService.js";
import { generateDonationReceipt } from "../utils/receiptGenerator.js";

const router = express.Router();

const BOOKING_TEMPLATE_ID = "booking_confirmation_29";
const DONATION_TEMPLATE_ID = "donation_receipt_mail";

const generateHash = (data, config) => {
  // Sequence: key|txnid|amount|productinfo|firstname|email|udf1|udf2|udf3|udf4|udf5|udf6|udf7|udf8|udf9|udf10|salt
  const hashString = `${config.key}|${data.txnid}|${data.amount}|${data.productinfo}|${data.firstname}|${data.email}|${data.udf1 || ""}|${data.udf2 || ""}|${data.udf3 || ""}|${data.udf4 || ""}|${data.udf5 || ""}|${data.udf6 || ""}|${data.udf7 || ""}|${data.udf8 || ""}|${data.udf9 || ""}|${data.udf10 || ""}|${config.salt}`;
  return crypto.createHash("sha512").update(hashString).digest("hex");
};

const checkReverseHash = (response, config) => {
  // Reverse Sequence: salt|status|udf10|udf9|udf8|udf7|udf6|udf5|udf4|udf3|udf2|udf1|email|firstname|productinfo|amount|txnid|key
  const hashString = `${config.salt}|${response.status}|${response.udf10 || ""}|${response.udf9 || ""}|${response.udf8 || ""}|${response.udf7 || ""}|${response.udf6 || ""}|${response.udf5 || ""}|${response.udf4 || ""}|${response.udf3 || ""}|${response.udf2 || ""}|${response.udf1 || ""}|${response.email}|${response.firstname}|${response.productinfo}|${response.amount}|${response.txnid}|${config.key}`;

  const computedHash = crypto
    .createHash("sha512")
    .update(hashString)
    .digest("hex");
  return computedHash === response.hash;
};

router.post("/initiate", async (req, res) => {
  try {
    const { amount, name, email, phone, cause } = req.body;

    const env = (process.env.EASEBUZZ_ENV || "test").trim().toLowerCase();
    const config = {
      key: (process.env.EASEBUZZ_KEY || "").trim().replace(/^["']|["']$/g, ""),
      salt: (process.env.EASEBUZZ_SALT || "")
        .trim()
        .replace(/^["']|["']$/g, ""),
    };

    if (!config.key || !config.salt) {
      return res.status(500).json({
        success: false,
        message: "Payment gateway configuration missing",
      });
    }

    let baseUrl = "https://testpay.easebuzz.in";
    if (env === "prod" || env === "production") {
      baseUrl = "https://pay.easebuzz.in";
    }

    const txnid = ("TXN" + Date.now()).substring(0, 40);
    const productinfo = (cause || "Donation").trim().substring(0, 45);
    const contactName = (name || "Donor").trim().substring(0, 50);
    const contactEmail = (email || "donor@example.com")
      .trim()
      .substring(0, 100);

    let contactPhone = (phone || "9999999999").replace(/\D/g, "");
    if (contactPhone.length > 10) contactPhone = contactPhone.slice(-10);
    if (contactPhone.length < 10) contactPhone = contactPhone.padEnd(10, "0");

    const newDonation = new Donation({
      txnid,
      name: contactName,
      email: contactEmail,
      phone: phone || "",
      amount: parseFloat(amount).toFixed(2),
      cause: productinfo,
      status: "pending",
    });
    await newDonation.save();

    const paymentData = {
      key: config.key,
      txnid: txnid,
      amount: parseFloat(amount).toFixed(2),
      productinfo: productinfo,
      firstname: contactName,
      phone: contactPhone,
      email: contactEmail,
      surl: (process.env.EASEBUZZ_SUCCESS_URL || "").trim(),
      furl: (process.env.EASEBUZZ_FAILURE_URL || "").trim(),
      udf1: productinfo,
      udf2: "",
      udf3: "",
      udf4: "",
      udf5: "",
      udf6: "",
      udf7: "",
      udf8: "",
      udf9: "",
      udf10: "",
    };

    // Strict Validation
    const requiredFields = ["key", "txnid", "amount", "productinfo", "firstname", "phone", "email", "surl", "furl"];
    for (const field of requiredFields) {
      if (!paymentData[field]) {
        console.error(`Missing required Easebuzz field: ${field}`);
        return res.status(400).json({
          success: false,
          message: `Missing required field: ${field}`,
        });
      }
    }

    if (isNaN(parseFloat(paymentData.amount))) {
      console.error(`Invalid amount: ${amount}`);
      return res.status(400).json({ success: false, message: "Invalid amount" });
    }

    paymentData.hash = generateHash(paymentData, config);

    const initiateUrl = `${baseUrl}/payment/initiateLink`;
    console.log(`Initiating Easebuzz (Env: ${env}) for Donation: ${txnid} at ${initiateUrl}`);
    // Log keys being used (partially masked for safety)
    console.log(`Using Key: ${paymentData.key.substring(0, 2)}...${paymentData.key.slice(-2)}`);
    console.log(`Using SURL: ${paymentData.surl}`);

    const params = new URLSearchParams();
    for (const key in paymentData) {
      params.append(key, paymentData[key]);
    }

    const httpsAgent = new https.Agent({ keepAlive: true });
    const response = await axios.post(initiateUrl, params.toString(), {
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      httpsAgent,
      timeout: 30000,
      family: 4,
    });

    if (response.data && response.data.status === 1) {
      res.json({
        success: true,
        access_key: response.data.data,
        baseUrl: baseUrl,
      });
    } else {
      res.status(400).json({
        success: false,
        message: "Failed to initiate payment",
        details: response.data,
      });
    }
  } catch (error) {
    console.error("Payment initiation error:", error?.message || error);
    if (error?.response) {
      console.error(
        "Easebuzz error response:",
        error.response.status,
        JSON.stringify(error.response.data),
      );
      return res.status(500).json({
        success: false,
        message: "Internal server error",
        details: error.response.data,
      });
    }
    res.status(500).json({
      success: false,
      message: "Internal server error",
      details: error?.message,
    });
  }
});

router.post("/success", async (req, res) => {
  try {
    console.log(
      "Easebuzz Success Callback Received for TXNID:",
      req.body.txnid,
    );

    const config = {
      key: (process.env.EASEBUZZ_KEY || "").trim().replace(/^["']|["']$/g, ""),
      salt: (process.env.EASEBUZZ_SALT || "")
        .trim()
        .replace(/^["']|["']$/g, ""),
    };

    const isValid = checkReverseHash(req.body, config);
    const frontendUrl = (
      process.env.FRONTEND_URL || "http://localhost:5173"
    ).replace(/\/$/, "");

    if (isValid && req.body.status === "success") {
      // 1. Check if it's a Guest House booking (udf1 === "GuestHouse")
      if (req.body.udf1 === "GuestHouse") {
        const bookingId = req.body.udf2;
        const updatedBooking = await GuestHouseBooking.findOneAndUpdate(
          { bookingId: bookingId },
          { paymentStatus: "paid", easebuzzResponse: req.body },
          { returnDocument: "after" },
        );

        if (updatedBooking) {
          console.log(
            "Guest House Booking Update SUCCESS for BookingID:",
            bookingId,
          );

          // Send Confirmation Email
          if (updatedBooking.user.email) {
            try {
              await sendSingleEmail(
                updatedBooking.user.email,
                updatedBooking.user.name,
                BOOKING_TEMPLATE_ID,
                {
                  name: updatedBooking.user.name,
                  bookingId: updatedBooking.bookingId,
                  phone: updatedBooking.user.phone,
                  guests: updatedBooking.guests.toString(),
                  checkIn: new Date(
                    updatedBooking.checkIn,
                  ).toLocaleDateString(),
                  checkOut: new Date(
                    updatedBooking.checkOut,
                  ).toLocaleDateString(),
                  totalPrice: updatedBooking.totalPrice.toString(),
                  status: updatedBooking.status,
                },
              );
              console.log(
                "Booking confirmation email sent to:",
                updatedBooking.user.email,
              );
            } catch (emailError) {
              console.error("Error sending booking email:", emailError);
            }
          }
        }

        return res.redirect(
          `${frontendUrl}/guesthouse/success?bookingId=${bookingId}`,
        );
      }

      // 2. Default logic for Donations
      const updated = await Donation.findOneAndUpdate(
        { txnid: req.body.txnid },
        { status: "success", easebuzzResponse: req.body },
        { returnDocument: "after" },
      );

      if (updated) {
        console.log("Donation DB Update SUCCESS for TXNID:", req.body.txnid);

        // Send Donation Receipt Email
        if (updated.email && updated.email !== "donor@example.com") {
          try {
            const pdfBuffer = await generateDonationReceipt({
              name: updated.name,
              amount: updated.amount,
              txnid: updated.txnid,
              date: updated.createdAt,
              cause: updated.cause,
            });

            await sendEmail(
              [
                {
                  to: [{ name: updated.name, email: updated.email }],
                  variables: {
                    name: updated.name,
                    amount: updated.amount,
                    date: new Date(updated.createdAt).toLocaleDateString(),
                    transactionId: updated.txnid,
                  },
                },
              ],
              DONATION_TEMPLATE_ID,
              [
                {
                  name: `Donation_Receipt_${updated.txnid}.pdf`,
                  content: pdfBuffer.toString("base64"),
                },
              ],
            );
            console.log("Donation receipt email sent to:", updated.email);
          } catch (receiptError) {
            console.error("Error sending donation receipt:", receiptError);
          }
        }
      }

      const queryParams = new URLSearchParams({
        txnid: req.body.txnid,
        amount: req.body.amount,
        firstname: req.body.firstname,
        email: req.body.email,
        productinfo: req.body.productinfo,
      });
      res.redirect(`${frontendUrl}/donate/success?${queryParams.toString()}`);
    } else {
      console.error("Hash Validation FAILED or Status not success:", {
        isValid,
        status: req.body.status,
      });

      if (req.body.udf1 === "GuestHouse") {
        await GuestHouseBooking.findOneAndUpdate(
          { bookingId: req.body.udf2 },
          { paymentStatus: "failed", easebuzzResponse: req.body },
        );
        return res.redirect(
          `${frontendUrl}/guesthouse/failure?error=InvalidHashOrStatus`,
        );
      }

      if (req.body.txnid) {
        await Donation.findOneAndUpdate(
          { txnid: req.body.txnid },
          { status: "failed", easebuzzResponse: req.body },
        );
      }
      res.redirect(`${frontendUrl}/donate/failure?error=InvalidHashOrStatus`);
    }
  } catch (error) {
    console.error("Success callback error:", error);
    const frontendUrl = (
      process.env.FRONTEND_URL || "http://localhost:5173"
    ).replace(/\/$/, "");
    res.redirect(`${frontendUrl}/donate/failure?error=ServerError`);
  }
});

router.post("/failure", async (req, res) => {
  try {
    console.log(
      "Easebuzz Failure Callback Received for TXNID:",
      req.body.txnid,
    );

    const frontendUrl = (
      process.env.FRONTEND_URL || "http://localhost:5173"
    ).replace(/\/$/, "");

    if (req.body.udf1 === "GuestHouse") {
      await GuestHouseBooking.findOneAndUpdate(
        { bookingId: req.body.udf2 },
        { paymentStatus: "failed", easebuzzResponse: req.body },
      );
      return res.redirect(
        `${frontendUrl}/guesthouse/failure?error=PaymentFailed`,
      );
    }

    if (req.body.txnid) {
      await Donation.findOneAndUpdate(
        { txnid: req.body.txnid },
        { status: "failed", easebuzzResponse: req.body },
      );
    }
    res.redirect(`${frontendUrl}/donate/failure?error=PaymentFailed`);
  } catch (error) {
    console.error("Failure callback error:", error);
    const frontendUrl = (
      process.env.FRONTEND_URL || "http://localhost:5173"
    ).replace(/\/$/, "");
    res.redirect(`${frontendUrl}/donate/failure?error=ServerError`);
  }
});

export default router;
