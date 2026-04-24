function buildHeaders(headers, body) {
  const resolvedHeaders = new Headers(headers || {});
  if (body && !(body instanceof FormData) && !resolvedHeaders.has('Content-Type')) {
    resolvedHeaders.set('Content-Type', 'application/json');
  }
  return resolvedHeaders;
}

async function parseResponse(response) {
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return response.json();
  }
  return response.text();
}

export async function apiRequest(path, options = {}) {
  const { body, headers, ...rest } = options;
  const response = await fetch(path, {
    ...rest,
    headers: buildHeaders(headers, body),
    body: body && !(body instanceof FormData) ? JSON.stringify(body) : body,
  });

  const payload = await parseResponse(response);

  if (!response.ok) {
    throw new Error(payload?.error || response.statusText || 'Request failed.');
  }

  if (payload && typeof payload === 'object' && 'success' in payload && payload.success === false) {
    throw new Error(payload.error || 'Request failed.');
  }

  return payload;
}

export function getJson(path) {
  return apiRequest(path);
}

export function postJson(path, body) {
  return apiRequest(path, { method: 'POST', body });
}

export function putJson(path, body) {
  return apiRequest(path, { method: 'PUT', body });
}

export function deleteJson(path) {
  return apiRequest(path, { method: 'DELETE' });
}
