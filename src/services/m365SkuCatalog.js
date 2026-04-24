const { skuCatalogBySkuId, skuCatalogByStringId } = require('./m365SkuCatalogData');

function getSkuCatalogEntry({ skuId, skuPartNumber }) {
  return skuCatalogBySkuId[skuId || ''] || skuCatalogByStringId[skuPartNumber || ''] || null;
}

exports.getSkuCatalogEntry = getSkuCatalogEntry;
