const express = require('express');
const { randomUUID } = require('crypto');
const { readConfig, readRecords, writeRecords } = require('../store');
const { calculateMetrics } = require('../metrics');
const { requireAdmin, requireAuth } = require('../auth');

const router = express.Router();
const actionTypes = new Set(['collection', 'segregation', 'replacement']);
router.use(requireAuth);

function responseFor(records) {
  return { records, metrics: calculateMetrics(records, readConfig().baselineTargetKg) };
}

router.get('/', (request, response) => {
  const type = String(request.query.type || 'all').toLowerCase();
  const query = String(request.query.q || '').trim().toLowerCase();
  if (type !== 'all' && !actionTypes.has(type)) {
    return response.status(400).json({ error: 'type must be all, collection, segregation, or replacement.' });
  }

  const allRecords = readRecords().sort((first, second) => new Date(second.createdAt) - new Date(first.createdAt));
  const records = allRecords.filter((record) => {
    const matchesType = type === 'all' || record.actionType === type;
    const searchable = `${record.itemName} ${record.locationOrZone} ${record.notes} ${record.actionType}`.toLowerCase();
    return matchesType && (!query || searchable.includes(query));
  });
  return response.json({ ...responseFor(records), totalRecords: allRecords.length });
});

router.post('/', (request, response) => {
  const { actionType, itemName, quantityKg, estimatedPlasticReducedKg, locationOrZone, notes = '' } = request.body || {};
  const errors = {};
  // Validate the full payload before mutating the file-backed register.
  if (!actionTypes.has(actionType)) errors.actionType = 'Choose a valid campaign action.';
  if (typeof itemName !== 'string' || !itemName.trim()) errors.itemName = 'Enter an item or material.';
  if (quantityKg === null || quantityKg === '' || !Number.isFinite(Number(quantityKg)) || Number(quantityKg) <= 0) errors.quantityKg = 'Enter a quantity greater than 0 kg.';
  if (estimatedPlasticReducedKg === null || estimatedPlasticReducedKg === '' || !Number.isFinite(Number(estimatedPlasticReducedKg)) || Number(estimatedPlasticReducedKg) < 0) errors.estimatedPlasticReducedKg = 'Reduction must be 0 kg or more.';
  if (typeof locationOrZone !== 'string' || !locationOrZone.trim()) errors.locationOrZone = 'Enter a location or zone.';
  if (typeof notes !== 'string') errors.notes = 'Notes must be text.';
  if (Object.keys(errors).length) return response.status(400).json({ error: 'Please correct the highlighted fields.', details: errors });

  const record = {
    id: randomUUID(),
    actionType,
    itemName: itemName.trim().slice(0, 100),
    quantityKg: Number(Number(quantityKg).toFixed(2)),
    estimatedPlasticReducedKg: Number(Number(estimatedPlasticReducedKg).toFixed(2)),
    locationOrZone: locationOrZone.trim().slice(0, 100),
    notes: notes.trim().slice(0, 500),
    createdAt: new Date().toISOString()
  };
  const records = readRecords();
  records.push(record);
  writeRecords(records);
  return response.status(201).json({ record, ...responseFor(records) });
});

router.delete('/:id', requireAdmin, (request, response) => {
  const records = readRecords();
  const remaining = records.filter((record) => record.id !== request.params.id);
  if (remaining.length === records.length) return response.status(404).json({ error: 'That campaign action was not found.' });
  writeRecords(remaining);
  return response.json(responseFor(remaining));
});

module.exports = router;
