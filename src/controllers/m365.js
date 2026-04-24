const service = require('../services').m365;

async function sendInventoryResponse(res, inventoryLoader) {
  try {
    const inventory = await inventoryLoader();
    return res.json({ success: true, data: inventory });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
}

exports.getUsers = async function getUsers(req, res) {
  return sendInventoryResponse(res, service.getUsers);
};

exports.getLicenses = async function getLicenses(req, res) {
  return sendInventoryResponse(res, service.getLicenses);
};

exports.getDistributionGroups = async function getDistributionGroups(req, res) {
  return sendInventoryResponse(res, service.getDistributionGroups);
};

exports.getSharedMailboxes = async function getSharedMailboxes(req, res) {
  return sendInventoryResponse(res, service.getSharedMailboxes);
};
