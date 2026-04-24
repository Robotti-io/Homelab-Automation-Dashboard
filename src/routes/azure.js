const express = require('express');
const controller = require('../controllers').azure;
const { validate } = require('../middleware');

const router = express.Router();

const recordsSchema = {
  type: 'object',
  properties: {
    resourceGroup: { type: 'string', minLength: 1 },
    zoneName: { type: 'string', minLength: 1 },
    all: { type: 'string' },
  },
  required: ['resourceGroup', 'zoneName'],
  additionalProperties: false,
};

router.get('/dns-zones', controller.getDNSZones);
router.get('/dns-zones/records', validate(recordsSchema, 'query'), controller.getDNSZones_Records);
router.get('/inventory/resource-groups', controller.getResourceGroups);
router.get('/inventory/web-apps', controller.getWebApps);
router.get('/inventory/function-apps', controller.getFunctionApps);
router.get('/inventory/storage-accounts', controller.getStorageAccounts);
router.get('/inventory/service-bus-namespaces', controller.getServiceBusNamespaces);
router.get('/inventory/application-insights', controller.getApplicationInsightsResources);

module.exports = router;
