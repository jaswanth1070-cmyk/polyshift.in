const ACTION_LABELS = {
  collection: 'Collection',
  segregation: 'Segregation',
  replacement: 'Replacement'
};

function sum(records, key) {
  return Number(records.reduce((total, record) => total + Number(record[key] || 0), 0).toFixed(2));
}

function calculateMetrics(records, baselineTargetKg) {
  const collected = records.filter((record) => record.actionType === 'collection');
  const segregated = records.filter((record) => record.actionType === 'segregation');
  const replacements = records.filter((record) => record.actionType === 'replacement');
  const totalReducedKg = sum(records, 'estimatedPlasticReducedKg');
  // Attribute city outcomes to cleanup and sorting, consumption to replacements, and climate to all reductions.
  const byAction = Object.fromEntries(Object.entries({ collection: collected, segregation: segregated, replacement: replacements }).map(([type, actionRecords]) => [
    type,
    {
      label: ACTION_LABELS[type],
      actions: actionRecords.length,
      quantityKg: sum(actionRecords, 'quantityKg'),
      reducedKg: sum(actionRecords, 'estimatedPlasticReducedKg')
    }
  ]));

  return {
    totalCollectedKg: sum(collected, 'quantityKg'),
    properlySegregatedKg: sum(segregated, 'quantityKg'),
    totalReducedKg,
    baselineTargetKg,
    targetProgress: baselineTargetKg > 0 ? Math.min((totalReducedKg / baselineTargetKg) * 100, 100) : 0,
    actionCount: records.length,
    byAction,
    sdg: {
      11: { label: 'Sustainable cities', reducedKg: sum([...collected, ...segregated], 'estimatedPlasticReducedKg'), actions: collected.length + segregated.length },
      12: { label: 'Responsible consumption', reducedKg: sum(replacements, 'estimatedPlasticReducedKg'), actions: replacements.length },
      13: { label: 'Climate action', reducedKg: totalReducedKg, actions: records.length }
    }
  };
}

module.exports = { calculateMetrics };
