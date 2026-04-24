const express = require('express');
const controller = require('../controllers').inventory;
const { validate } = require('../middleware');

const router = express.Router();

const sourceTypes = ['opnsense', 'windows-dns', 'nginx'];

const importSchema = {
	type: 'object',
	properties: {
		sourceType: { type: 'string', enum: sourceTypes },
		fileName: { type: 'string', minLength: 1, maxLength: 512 },
		content: { type: 'string', minLength: 1, maxLength: 2_200_000 },
	},
	required: ['sourceType', 'fileName', 'content'],
	additionalProperties: false,
};

const noteSchema = {
	type: 'object',
	properties: {
		entityType: { type: 'string', enum: ['network', 'host', 'dnsRecord', 'firewallRule', 'website'] },
		entityId: { type: 'string', minLength: 1 },
		note: { type: 'string', maxLength: 5000 },
	},
	required: ['entityType', 'entityId', 'note'],
	additionalProperties: false,
};

const sourceTypeParamSchema = {
	type: 'object',
	properties: {
		sourceType: { type: 'string', enum: sourceTypes },
	},
	required: ['sourceType'],
	additionalProperties: false,
};

router.get('/networks', controller.listNetworks);
router.get('/networks/:id', controller.getNetwork);
router.post('/networks', controller.createNetwork);
router.put('/networks/:id', controller.updateNetwork);
router.delete('/networks/:id', controller.deleteNetwork);
router.get('/summary', controller.getSummary);
router.get('/relationships', controller.getRelationships);
router.get('/import-sources', controller.getImportSources);
router.post('/imports/preview', validate(importSchema), controller.previewImport);
router.post('/imports/apply', validate(importSchema), controller.applyImport);
router.delete('/imports/:sourceType', validate(sourceTypeParamSchema, 'params'), controller.deleteImportSource);
router.put('/notes', validate(noteSchema), controller.updateNote);

module.exports = router;
