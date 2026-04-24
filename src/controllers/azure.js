const service = require('../services').azure;

async function sendInventoryResponse(res, inventoryLoader) {
  try {
    const inventory = await inventoryLoader();
    return res.json({ success: true, data: inventory });
  } catch (e) {
    return res.status(500).json({ success: false, error: e.message });
  }
}

exports.getDNSZones = async function getDNSZones(req, res) {
  try {
    const zones = await service.getDNSZones();
    return res.json({ success: true, data: zones });
  } catch (e) {
    return res.status(500).json({ success: false, error: e.message });
  }
};

exports.getResourceGroups = async function getResourceGroups(req, res) {
  return sendInventoryResponse(res, service.getResourceGroups);
};

exports.getWebApps = async function getWebApps(req, res) {
  return sendInventoryResponse(res, service.getWebApps);
};

exports.getFunctionApps = async function getFunctionApps(req, res) {
  return sendInventoryResponse(res, service.getFunctionApps);
};

exports.getStorageAccounts = async function getStorageAccounts(req, res) {
  return sendInventoryResponse(res, service.getStorageAccounts);
};

exports.getServiceBusNamespaces = async function getServiceBusNamespaces(req, res) {
  return sendInventoryResponse(res, service.getServiceBusNamespaces);
};

exports.getApplicationInsightsResources = async function getApplicationInsightsResources(req, res) {
  return sendInventoryResponse(res, service.getApplicationInsightsResources);
};

exports.getDNSZones_Records = async function getDNSZonesRecords(req, res) {
  const subscriptionId = process.env.AZURE_SUBSCRIPTION_ID;
  const { resourceGroup, zoneName, all } = req.query;
  if (!subscriptionId || !resourceGroup || !zoneName) {
    return res.status(400).json({ success: false, error: 'Missing subscriptionId, resourceGroup, or zoneName' });
  }
  try {
    const result = await service.getDNSZoneRecords(subscriptionId, resourceGroup, zoneName, all);
    return res.json({ success: true, ...result });
  } catch (e) {
    return res.status(500).json({ success: false, error: e.message });
  }
};
