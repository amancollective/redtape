// Sends the daily list to a Slack, Microsoft Teams or Discord webhook.
// The address is checked when it's saved (see checkWebhook in store.js).

export class NotifyError extends Error {}

export async function sendList(url, textBody, { fetch: doFetch = fetch } = {}) {
  const host = new URL(url).hostname;
  const discord = /(^|\.)discord(app)?\.com$/.test(host);
  const workflow = /\.logic\.azure\.com$|\.api\.powerplatform\.com$/.test(host);
  let body;
  if (discord) body = { content: textBody.slice(0, 1900).replace(/\*/g, '**') };
  else if (workflow) body = { type: 'message', attachments: [{ contentType: 'application/vnd.microsoft.card.adaptive', content: { type: 'AdaptiveCard', $schema: 'http://adaptivecards.io/schemas/adaptive-card.json', version: '1.4', body: textBody.split('\n').map((l, n) => ({ type: 'TextBlock', text: l.replace(/\*/g, ''), wrap: true, weight: n === 0 ? 'Bolder' : 'Default' })) } }] };
  else body = { text: host === 'hooks.slack.com' ? textBody : textBody.replace(/\*/g, '**').replace(/\n/g, '\n\n') };
  let res;
  try {
    res = await doFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(15000) });
  } catch (e) {
    throw new NotifyError(`Redtape couldn't reach the webhook (${e.name === 'TimeoutError' ? 'it took too long' : 'no connection'}).`);
  }
  if (!res.ok) throw new NotifyError(`The webhook said no (status ${res.status}). Check the address in Settings.`);
}
