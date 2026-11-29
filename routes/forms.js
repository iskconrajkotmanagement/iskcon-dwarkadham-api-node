import express from 'express';
const router = express.Router();
import Form from '../modules/form/form.model.js';
import FormSubmission from '../modules/form/formSubmission.model.js';
import auth from '../middleware/auth.js';
import { requirePermission } from '../middleware/requirePermission.js';

// GET all forms (public) - only active ones
router.get('/', async (req, res) => {
  try {
    const forms = await Form.find({ isActive: true });
    res.json(forms);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// GET single form (public)
router.get('/:id', async (req, res) => {
  try {
    const form = await Form.findById(req.params.id);
    if (!form) return res.status(404).json({ message: 'Form not found' });
    res.json(form);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST create form (protected)
router.post('/', auth, requirePermission('forms'), async (req, res) => {
  const form = new Form(req.body);
  try {
    const newForm = await form.save();
    res.status(201).json(newForm);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// PUT update form (protected)
router.put('/:id', auth, requirePermission('forms'), async (req, res) => {
  try {
    const updatedForm = await Form.findByIdAndUpdate(
      req.params.id,
      req.body,
      { returnDocument: "after" }
    );
    res.json(updatedForm);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// DELETE form (protected)
router.delete('/:id', auth, requirePermission('forms'), async (req, res) => {
  try {
    await Form.findByIdAndDelete(req.params.id);
    // Optionally delete related submissions
    await FormSubmission.deleteMany({ formId: req.params.id });
    res.json({ message: 'Form and related submissions deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// POST form submission (public)
router.post('/:id/submit', async (req, res) => {
  try {
    const submission = new FormSubmission({
      formId: req.params.id,
      data: req.body
    });
    await submission.save();
    res.status(201).json({ message: 'Submission successful' });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// GET submissions for a form (protected: requires submissions or forms permission)
router.get('/:id/submissions', auth, requirePermission(['submissions', 'forms']), async (req, res) => {
  try {
    const submissions = await FormSubmission.find({ formId: req.params.id }).sort({ createdAt: -1 });
    res.json(submissions);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// DELETE a submission (protected: requires submissions or forms permission)
router.delete('/submissions/:id', auth, requirePermission(['submissions', 'forms']), async (req, res) => {
  try {
    await FormSubmission.findByIdAndDelete(req.params.id);
    res.json({ message: 'Submission deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
