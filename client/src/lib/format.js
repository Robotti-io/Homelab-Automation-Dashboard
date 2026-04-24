export function formatDate(value) {
  if (!value) {
    return '-';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toISOString().split('T')[0];
}

export function formatCurrencyValue(value, currency) {
  if (value === undefined || value === null || value === '') {
    return '-';
  }

  return currency ? `${value} ${currency}` : String(value);
}

export function zoneRecordKey(resourceGroup, zoneName) {
  return `${resourceGroup}::${zoneName}`;
}
