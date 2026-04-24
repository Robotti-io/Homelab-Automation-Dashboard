const express = require('express');
const controller = require('../controllers').m365;

const router = express.Router();

router.get('/users', controller.getUsers);
router.get('/licenses', controller.getLicenses);
router.get('/distribution-groups', controller.getDistributionGroups);
router.get('/shared-mailboxes', controller.getSharedMailboxes);

module.exports = router;
