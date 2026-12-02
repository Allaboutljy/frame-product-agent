import { getApiKey, DIFY_BASE } from '../server/secrets.mjs';
const key = await getApiKey();
for (const endpoint of ['info', 'parameters']) {
  const response = await fetch(`${DIFY_BASE}/${endpoint}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30000) });
  console.log(endpoint, response.status, await response.text());
}
