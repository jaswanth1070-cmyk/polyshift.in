const express = require('express');
const { readConfig, readRecords, writeConfig } = require('../store');
const { calculateMetrics } = require('../metrics');
const { requireAdmin, requireAuth } = require('../auth');

const router = express.Router();
router.use(requireAuth);

router.patch('/', requireAdmin, (request, response) => {
  const target = Number(request.body?.baselineTargetKg);
  if (!Number.isFinite(target) || target <= 0 || target > 100000000) {
    return response.status(400).json({ error: 'Baseline target must be greater than 0 kg and no more than 100,000,000 kg.' });
  }
  const config = { ...readConfig(), baselineTargetKg: Number(target.toFixed(2)) };
  writeConfig(config);
  return response.json({ config, metrics: calculateMetrics(readRecords(), config.baselineTargetKg) });
});

module.exports = router;
