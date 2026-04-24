const fs = require('fs');
const path = require('path');
const inventoryUtils = require('../utils/inventory');

const DATA_FILE = path.join(process.cwd(), 'data', 'inventory.json');

function ensureDataFile() {
  const dir = path.dirname(DATA_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, JSON.stringify(inventoryUtils.createEmptyInventory(), null, 2));
}

function readData() {
  ensureDataFile();
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return inventoryUtils.normalizeInventoryData(parsed);
  } catch {
    return inventoryUtils.normalizeInventoryData({ networks: [] });
  }
}

function writeData(data) {
  ensureDataFile();
  const normalized = inventoryUtils.buildInventoryState(data);
  const tempFile = `${DATA_FILE}.tmp`;
  const backupFile = `${DATA_FILE}.bak`;

  fs.writeFileSync(tempFile, JSON.stringify(normalized, null, 2));
  if (fs.existsSync(DATA_FILE)) {
    fs.copyFileSync(DATA_FILE, backupFile);
  }
  fs.renameSync(tempFile, DATA_FILE);
}

function listNetworks() {
  const data = readData();
  return data.networks || [];
}

function getNetwork(id) {
  const networks = listNetworks();
  return networks.find(n => String(n.id) === String(id));
}

function createNetwork(network) {
  const data = readData();
  const id = Date.now();
  const newNet = Object.assign({ id, subnets: [], hosts: [] }, sanitizeManualNetwork(network));
  data.manual = data.manual || { networks: [] };
  data.manual.networks = data.manual.networks || [];
  data.manual.networks.push(newNet);
  writeData(data);
  return getNetwork(id);
}

function updateNetwork(id, patch) {
  const data = readData();
  data.manual = data.manual || { networks: [] };
  const idx = (data.manual.networks || []).findIndex(n => String(n.id) === String(id));
  if (idx === -1) return null;
  data.manual.networks[idx] = Object.assign({}, data.manual.networks[idx], sanitizeManualNetwork(patch));
  writeData(data);
  return getNetwork(id);
}

function deleteNetwork(id) {
  const data = readData();
  data.manual = data.manual || { networks: [] };
  const before = data.manual.networks || [];
  data.manual.networks = before.filter(n => String(n.id) !== String(id));
  writeData(data);
  return before.length !== data.manual.networks.length;
}

function getSummary() {
  const data = readData();
  return {
    ...inventoryUtils.buildInventorySummary(data),
    networks: data.networks,
    hosts: data.hosts,
    dnsRecords: data.dnsRecords,
    firewallRules: data.firewallRules,
    websites: data.websites,
    relationships: data.relationships,
  };
}

function getRelationships() {
  const data = readData();
  return {
    relationships: data.relationships,
    warnings: inventoryUtils.buildInventorySummary(data).warnings,
  };
}

function getImportSources() {
  const data = readData();
  const summary = inventoryUtils.buildInventorySummary(data);
  return inventoryUtils.getSupportedImportSources().map((source) => ({
    ...source,
    active: Boolean(summary.activeSources[source.sourceType]),
    importedAt: summary.activeSources[source.sourceType] ? summary.activeSources[source.sourceType].importedAt : null,
    fileName: summary.activeSources[source.sourceType] ? summary.activeSources[source.sourceType].fileName : null,
    counts: summary.activeSources[source.sourceType] ? summary.activeSources[source.sourceType].counts : {},
  }));
}

async function previewImport(payload) {
  const data = readData();
  return inventoryUtils.previewImport(data, payload);
}

async function applyImport(payload) {
  const data = readData();
  const { inventory, result } = await inventoryUtils.applyImport(data, payload);
  writeData(inventory);
  return result;
}

function deleteImportSource(sourceType) {
  const data = readData();
  const result = inventoryUtils.removeImportSource(data, sourceType);
  if (!result.removed) {
    return false;
  }
  writeData(result.inventory);
  return true;
}

function updateNote(payload) {
  const data = readData();
  const nextInventory = inventoryUtils.updateEntityNote(data, payload.entityType, payload.entityId, payload.note);
  writeData(nextInventory);
  return nextInventory;
}

function sanitizeManualNetwork(network) {
  const safeNetwork = Object.assign({}, network);
  safeNetwork.name = typeof safeNetwork.name === 'string' ? safeNetwork.name.trim() : '';
  safeNetwork.cidr = typeof safeNetwork.cidr === 'string' ? safeNetwork.cidr.trim() : '';
  safeNetwork.subnets = Array.isArray(safeNetwork.subnets) ? safeNetwork.subnets : [];
  safeNetwork.hosts = Array.isArray(safeNetwork.hosts)
    ? safeNetwork.hosts.map(host => ({
      name: typeof (host && host.name) === 'string' ? host.name.trim() : '',
      ip: typeof (host && host.ip) === 'string' ? host.ip.trim() : '',
      services: Array.isArray(host && host.services)
        ? host.services.map(service => ({
          name: typeof (service && service.name) === 'string' ? service.name.trim() : '',
          port: typeof (service && service.port) === 'string' ? service.port.trim() : '',
        }))
        : [],
    }))
    : [];
  return safeNetwork;
}

module.exports = {
  listNetworks,
  getNetwork,
  createNetwork,
  updateNetwork,
  deleteNetwork,
  getSummary,
  getRelationships,
  getImportSources,
  previewImport,
  applyImport,
  deleteImportSource,
  updateNote,
  _readData: readData,
  _writeData: writeData,
};
