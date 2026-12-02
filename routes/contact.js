import express from "express";
const router = express.Router();
import Contact from "../modules/contact/contact.model.js";
import auth from "../middleware/auth.js";
import { requirePermission } from "../middleware/requirePermission.js";

// POST /api/contact — submit contact form
router.post("/", async (req, res) => {
  try {
    const { name, email, message } = req.body;

    if (!name || !email || !message) {
      return res.status(400).json({ message: "All fields are required" });
    }

    const newContact = new Contact({ name, email, message });
    await newContact.save();

    res.status(201).json({ message: "Message sent successfully" });
  } catch (error) {
    console.error("Error saving contact message:", error);
    res.status(500).json({ message: "Internal Server Error" });
  }
});

// GET all contact submissions (protected)
router.get("/admin", auth, requirePermission(['submissions', 'forms']), async (req, res) => {
  try {
    const submissions = await Contact.find().sort({ createdAt: -1 });
    res.json(submissions);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// DELETE contact submission (protected)
router.delete("/:id", auth, requirePermission(['submissions', 'forms']), async (req, res) => {
  try {
    await Contact.findByIdAndDelete(req.params.id);
    res.json({ message: "Submission deleted" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

export default router;
