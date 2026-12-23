const express = require('express');
const router = express.Router();
const Facility = require('../models/Facility');
const { auth, adminOnly } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const facilities = require('../services/facilities');
const types = require('../services/facilityTypes');

router.get('/allFacilities', auth, async (req, res) => {
  res.json(await Facility.find({ bookable: true }));
});

// Every facility, including non-bookable ones (admin facilities page)
router.get('/Facilities', auth, adminOnly, async (req, res) => {
  res.json(await Facility.find());
});

router.post('/facilities', auth, adminOnly, validate(schemas.facilities.create), async (req, res) => {
  res.status(201).json(await facilities.createFacility(req.body));
});

// A new name is carried over to bookings, timetables and hall requests; history keeps the old one.
router.put('/facilities/:id', auth, adminOnly, validate(schemas.facilities.update), async (req, res) => {
  res.json(await facilities.updateFacility(req.params.id, req.body));
});

router.delete('/facilities/:id', auth, adminOnly, validate(schemas.facilities.remove), async (req, res) => {
  await facilities.deleteFacility(req.params.id);
  res.json({ message: 'Facility deleted successfully' });
});

// ─── Facility types ──────────────────────────────────────────────────────────

// The menu and booking pages are built from these.
router.get('/facility-types', auth, async (req, res) => {
  res.json(await types.listTypes());
});

router.post('/facility-types', auth, adminOnly, validate(schemas.facilityTypes.create), async (req, res) => {
  res.status(201).json(await types.addType(req.body));
});

router.put('/facility-types/:id', auth, adminOnly, validate(schemas.facilityTypes.rename), async (req, res) => {
  res.json(await types.renameType(req.params.id, req.body.name));
});

router.delete('/facility-types/:id', auth, adminOnly, validate(schemas.facilityTypes.remove), async (req, res) => {
  await types.deleteType(req.params.id);
  res.json({ message: 'Facility type deleted' });
});

module.exports = router;
