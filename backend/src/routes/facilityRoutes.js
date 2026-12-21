const express = require('express');
const router = express.Router();
const Facility = require('../models/Facility');
const { auth, adminOnly } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');

router.get('/allFacilities', auth, async (req, res) => {
  try {
    const facilities = await Facility.find({ bookable: true });
    res.json(facilities);
  } catch {
    res.status(500).json({ error: 'Failed to fetch facilities' });
  }
});

router.get('/facilities/projectors', auth, async (req, res) => {
  try {
    const projectors = await Facility.find({ type: 'projector', bookable: true }).select('name type -_id');
    res.json(projectors);
  } catch {
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Auditoriums that can be requested, with the details shown on the request page (Q13).
router.get('/facilities/auditoriums', auth, async (req, res) => {
  const auditoriums = await Facility.find({ type: 'auditorium', bookable: true })
    .select('name location capacity features -_id')
    .sort({ name: 1 })
    .lean();
  res.json(auditoriums);
});

// Every facility, including non-bookable ones (admin facilities page)
router.get('/Facilities', auth, adminOnly, async (req, res) => {
  try {
    const all = await Facility.find();
    res.json(all);
  } catch {
    res.status(500).json({ error: 'Failed to fetch facilities' });
  }
});

router.post('/facilities', auth, adminOnly, validate(schemas.facilities.create), async (req, res) => {
  const { name, type, bookable, location, capacity, features } = req.body;
  const facility = new Facility({ name, type, bookable: bookable !== false, location: location || '', capacity: capacity ?? null, features: features || [] });
  await facility.save();
  res.status(201).json(facility);
});

router.put('/facilities/:id', auth, adminOnly, validate(schemas.facilities.update), async (req, res) => {
  const changes = Object.fromEntries(
    ['bookable', 'location', 'capacity', 'features'].filter((k) => req.body[k] !== undefined).map((k) => [k, req.body[k]]),
  );
  const updated = await Facility.findByIdAndUpdate(req.params.id, changes, { new: true });
  if (!updated) return res.status(404).json({ error: 'Facility not found' });
  res.json(updated);
});

router.delete('/facilities/:id', auth, adminOnly, validate(schemas.facilities.remove), async (req, res) => {
  const deleted = await Facility.findByIdAndDelete(req.params.id);
  if (!deleted) return res.status(404).json({ error: 'Facility not found' });
  res.json({ message: 'Facility deleted successfully' });
});

module.exports = router;
