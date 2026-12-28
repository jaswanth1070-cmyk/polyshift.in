const fs = require('fs');
const path = require('path');

const dataDirectory = path.join(__dirname, '..', 'data');
const recordsPath = path.join(dataDirectory, 'logs.json');
const configPath = path.join(dataDirectory, 'config.json');

const seededRecords = [
  { id: 'seed-1001', actionType: 'collection', itemName: 'PET bottles', quantityKg: 42.5, estimatedPlasticReducedKg: 42.5, locationOrZone: 'Riverside Park', notes: 'Saturday shoreline sweep', createdAt: '2026-11-28T09:30:00.000Z' },
  { id: 'seed-1002', actionType: 'segregation', itemName: 'Mixed packaging', quantityKg: 31, estimatedPlasticReducedKg: 24.8, locationOrZone: 'North Market', notes: 'Sorted at source; clean stream recovered', createdAt: '2026-11-29T13:15:00.000Z' },
  { id: 'seed-1003', actionType: 'replacement', itemName: 'Reusable shopping bags', quantityKg: 18, estimatedPlasticReducedKg: 18, locationOrZone: 'Central Market', notes: 'Single-use carrier bags avoided', createdAt: '2026-11-30T10:00:00.000Z' },
  { id: 'seed-1004', actionType: 'collection', itemName: 'Food wrappers', quantityKg: 26.4, estimatedPlasticReducedKg: 26.4, locationOrZone: 'East District', notes: '', createdAt: '2026-12-01T08:45:00.000Z' },
  { id: 'seed-1005', actionType: 'replacement', itemName: 'Refill station use', quantityKg: 12, estimatedPlasticReducedKg: 15, locationOrZone: 'Civic Campus', notes: 'Avoided disposable water bottles', createdAt: '2026-12-02T15:20:00.000Z' },
  { id: 'seed-1006', actionType: 'segregation', itemName: 'HDPE containers', quantityKg: 22.8, estimatedPlasticReducedKg: 20.5, locationOrZone: 'South Ward', notes: 'Community sorting point', createdAt: '2026-12-03T11:10:00.000Z' },
  { id: 'seed-1007', actionType: 'collection', itemName: 'Fishing line & net', quantityKg: 9.6, estimatedPlasticReducedKg: 9.6, locationOrZone: 'Harbor Walk', notes: 'Coastal habitat cleanup', createdAt: '2026-12-04T07:40:00.000Z' }
];

function ensureDataFiles() {
  fs.mkdirSync(dataDirectory, { recursive: true });
  if (!fs.existsSync(recordsPath)) {
    fs.writeFileSync(recordsPath, `${JSON.stringify(seededRecords, null, 2)}\n`);
  }
  if (!fs.existsSync(configPath)) {
    fs.writeFileSync(configPath, `${JSON.stringify({ baselineTargetKg: 500 }, null, 2)}\n`);
  }
}

function readRecords() {
  ensureDataFiles();
  return JSON.parse(fs.readFileSync(recordsPath, 'utf8'));
}

function writeRecords(records) {
  fs.writeFileSync(recordsPath, `${JSON.stringify(records, null, 2)}\n`);
}

function readConfig() {
  ensureDataFiles();
  return JSON.parse(fs.readFileSync(configPath, 'utf8'));
}

function writeConfig(config) {
  fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
}

module.exports = { ensureDataFiles, readRecords, writeRecords, readConfig, writeConfig };
