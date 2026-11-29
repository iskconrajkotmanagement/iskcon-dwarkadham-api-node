import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import "dotenv/config";

import contactRoutes from "./routes/contact.js";
import adminRoutes from "./routes/admin.js";
import eventRoutes from "./modules/event/event.routes.js";
import blogRoutes from "./modules/blog/blog.routes.js";
import videoRoutes from "./modules/video/video.routes.js";
import formRoutes from "./routes/forms.js";
import mediaRoutes from "./routes/media.js";
import darshanRoutes from "./modules/darshan/darshan.routes.js";
import paymentRoutes from "./routes/payment.js";
import galleryRoutes from "./routes/gallery.js";
import guesthouseRoutes from "./routes/guesthouse.js";
import posterRoutes from "./routes/posters.js";
import publicRoutes from "./modules/public/public.routes.js";
import automationRoutes from "./modules/automation/automation.routes.js";
import startCleanupJob from "./cron/cleanupJob.js";

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// MongoDB Connection
mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => {
    console.log("Connected to MongoDB");
    startCleanupJob();
  })
  .catch((err) => console.error("MongoDB connection error:", err));

// Routes
app.get("/", (req, res) => {
  res.send("ISKCON Dwarka Dham API is running");
});

app.get("/api/test-global", (req, res) => {
  res.json({ message: "Global test route is working" });
});

app.use("/api/public", publicRoutes);
app.use("/api/contact", contactRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/events", eventRoutes);
app.use("/api/blogs", blogRoutes);
app.use("/api/videos", videoRoutes);
app.use("/api/forms", formRoutes);
app.use("/api/media", mediaRoutes);
app.use("/api/darshan", darshanRoutes);
app.use("/api/payment", paymentRoutes);
app.use("/api/gallery", galleryRoutes);
app.use("/api/guesthouse", guesthouseRoutes);
app.use("/api/posters", posterRoutes);
app.use("/api/automation", automationRoutes);

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
