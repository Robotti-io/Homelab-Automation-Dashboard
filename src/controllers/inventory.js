const service = require('../services').inventory;

function resolveInventoryErrorStatus(error) {
  if (!error || !error.message) {
    return 500;
  }

  if (
    error.message.includes('required') ||
    error.message.includes('limited to') ||
    error.message.includes('Unsupported import source type.') ||
    error.message.includes('File name is required.') ||
    error.message.includes('Import content is required.') ||
    error.message.includes('Failed to parse') ||
    error.message.includes('Unsupported note entity type.')
  ) {
    return 400;
  }

  if (error.message === 'Entity not found.') {
    return 404;
  }

  return 500;
}

exports.listNetworks = function listNetworks(req, res) {
  try {
    const networks = service.listNetworks();
    res.json({ success: true, data: networks });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
};

exports.getNetwork = function getNetwork(req, res) {
  try {
    const net = service.getNetwork(req.params.id);
    if (!net) return res.status(404).json({ success: false, error: 'Not found' });
    return res.json({ success: true, data: net });
  } catch (e) {
    return res.status(500).json({ success: false, error: e.message });
  }
};

exports.createNetwork = function createNetwork(req, res) {
  try {
    const payload = req.body || {};
    const created = service.createNetwork(payload);
    return res.status(201).json({ success: true, data: created });
  } catch (e) {
    return res.status(500).json({ success: false, error: e.message });
  }
};

exports.updateNetwork = function updateNetwork(req, res) {
  try {
    const updated = service.updateNetwork(req.params.id, req.body || {});
    if (!updated) return res.status(404).json({ success: false, error: 'Not found' });
    return res.json({ success: true, data: updated });
  } catch (e) {
    return res.status(500).json({ success: false, error: e.message });
  }
};

exports.deleteNetwork = function deleteNetwork(req, res) {
  try {
    const ok = service.deleteNetwork(req.params.id);
    if (!ok) return res.status(404).json({ success: false, error: 'Not found' });
    return res.json({ success: true });
  } catch (e) {
    return res.status(500).json({ success: false, error: e.message });
  }
};

exports.getSummary = function getSummary(req, res) {
  try {
    const summary = service.getSummary();
    return res.json({ success: true, data: summary });
  } catch (e) {
    return res.status(500).json({ success: false, error: e.message });
  }
};

exports.getRelationships = function getRelationships(req, res) {
  try {
    const relationships = service.getRelationships();
    return res.json({ success: true, data: relationships });
  } catch (e) {
    return res.status(500).json({ success: false, error: e.message });
  }
};

exports.getImportSources = function getImportSources(req, res) {
  try {
    const sources = service.getImportSources();
    return res.json({ success: true, data: sources });
  } catch (e) {
    return res.status(500).json({ success: false, error: e.message });
  }
};

exports.previewImport = async function previewImport(req, res) {
  try {
    const result = await service.previewImport(req.body || {});
    return res.json({ success: true, data: result });
  } catch (e) {
    return res.status(resolveInventoryErrorStatus(e)).json({ success: false, error: e.message });
  }
};

exports.applyImport = async function applyImport(req, res) {
  try {
    const result = await service.applyImport(req.body || {});
    return res.json({ success: true, data: result });
  } catch (e) {
    return res.status(resolveInventoryErrorStatus(e)).json({ success: false, error: e.message });
  }
};

exports.deleteImportSource = function deleteImportSource(req, res) {
  try {
    const ok = service.deleteImportSource(req.params.sourceType);
    if (!ok) {
      return res.status(404).json({ success: false, error: 'Import source not found' });
    }
    return res.json({ success: true });
  } catch (e) {
    return res.status(500).json({ success: false, error: e.message });
  }
};

exports.updateNote = function updateNote(req, res) {
  try {
    const inventory = service.updateNote(req.body || {});
    return res.json({ success: true, data: inventory });
  } catch (e) {
    return res.status(resolveInventoryErrorStatus(e)).json({ success: false, error: e.message });
  }
};
