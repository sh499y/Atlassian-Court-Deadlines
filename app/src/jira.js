// Thin wrappers around the Jira REST API.
//
// Every function takes `as`: 'user' (resolvers, Rovo actions: Jira checks the
// current user's permissions) or 'app' (triggers: there is no user, the app acts
// with its own scopes).

import api, { route } from '@forge/api';

function client(as) {
  return as === 'app' ? api.asApp() : api.asUser();
}

async function call(as, path, options = {}) {
  const res = await client(as).requestJira(path, {
    ...options,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(options.headers ?? {}) },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Jira ${options.method ?? 'GET'} failed: HTTP ${res.status} ${body.slice(0, 300)}`);
  }
  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export function getIssue(as, key, fields = 'summary,description,attachment,labels,reporter,issuetype,parent,project,status,duedate,assignee') {
  return call(as, route`/rest/api/3/issue/${key}?fields=${fields}`);
}

export function pdfAttachments(issue) {
  return (issue.fields?.attachment ?? []).filter(
    (a) => a.mimeType === 'application/pdf' || a.filename?.toLowerCase().endsWith('.pdf')
  );
}

/** Downloads one attachment (Jira redirects to the media service; the Forge fetch follows it). */
export async function downloadAttachment(as, attachmentId) {
  const res = await client(as).requestJira(route`/rest/api/3/attachment/content/${attachmentId}`);
  if (!res.ok) throw new Error(`Could not download attachment ${attachmentId}: HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

export function getProperty(as, key, propertyKey) {
  return call(as, route`/rest/api/3/issue/${key}/properties/${propertyKey}`)
    .then((r) => r?.value ?? null)
    .catch((e) => {
      if (String(e.message).includes('HTTP 404')) return null;
      throw e;
    });
}

export function setProperty(as, key, propertyKey, value) {
  return call(as, route`/rest/api/3/issue/${key}/properties/${propertyKey}`, {
    method: 'PUT',
    body: JSON.stringify(value),
  });
}

export function updateLabels(as, key, { add = [], remove = [] }) {
  const ops = [...add.map((l) => ({ add: l })), ...remove.map((l) => ({ remove: l }))];
  return call(as, route`/rest/api/3/issue/${key}`, {
    method: 'PUT',
    body: JSON.stringify({ update: { labels: ops } }),
  });
}

export function addComment(as, key, adfBody) {
  return call(as, route`/rest/api/3/issue/${key}/comment`, {
    method: 'POST',
    body: JSON.stringify({ body: adfBody }),
  });
}

/** Changes the assignee (asUser: Jira checks the user may assign issues). */
export function assignIssue(as, key, accountId) {
  return call(as, route`/rest/api/3/issue/${key}/assignee`, { method: 'PUT', body: JSON.stringify({ accountId }) });
}

/** Fields the current caller may edit on an issue (id → { name, schema }). */
export async function editableFields(as, key) {
  const r = await call(as, route`/rest/api/3/issue/${key}/editmeta`);
  return r?.fields ?? {};
}

export function updateFields(as, key, fields) {
  return call(as, route`/rest/api/3/issue/${key}`, { method: 'PUT', body: JSON.stringify({ fields }) });
}

/** Priorities that exist on the site ({ id, name }). */
export async function listPriorities(as) {
  try {
    const r = await call(as, route`/rest/api/3/priority/search?maxResults=100`);
    if (r?.values?.length) return r.values.map((p) => ({ id: p.id, name: p.name }));
  } catch {
    // older endpoint below
  }
  const all = await call(as, route`/rest/api/3/priority`);
  return (all ?? []).map((p) => ({ id: p.id, name: p.name }));
}

/**
 * The site's own URL (https://<site>.atlassian.net) for links people click.
 * Forge's attachment `content` URLs go through the API gateway and do not open in
 * a browser. Returns null if Jira answers with a gateway URL.
 */
let siteUrlCache = null;
export async function siteUrl(as) {
  if (siteUrlCache) return siteUrlCache;
  const info = await call(as, route`/rest/api/3/serverInfo`).catch(() => null);
  const base = info?.baseUrl?.replace(/\/$/, '') ?? null;
  if (base && !/api\.atlassian\.com/.test(base)) siteUrlCache = base;
  return siteUrlCache;
}

/** Browser link to an attachment on the site (relative if the site URL is unknown). */
export function attachmentLink(site, attachment) {
  if (!attachment?.id) return null;
  return `${site ?? ''}/secure/attachment/${attachment.id}/${encodeURIComponent(attachment.filename ?? 'letter.pdf')}`;
}

/** Transitions available to the caller on an issue (with their target status). */
export async function getTransitions(as, key) {
  const r = await call(as, route`/rest/api/3/issue/${key}/transitions`);
  return r?.transitions ?? [];
}

export function doTransition(as, key, transitionId) {
  return call(as, route`/rest/api/3/issue/${key}/transitions`, {
    method: 'POST',
    body: JSON.stringify({ transition: { id: transitionId } }),
  });
}

export function deleteComment(as, key, commentId) {
  return call(as, route`/rest/api/3/issue/${key}/comment/${commentId}`, { method: 'DELETE' });
}

export async function listComments(as, key) {
  const r = await call(as, route`/rest/api/3/issue/${key}/comment?maxResults=100`);
  return r?.comments ?? [];
}

export function createIssue(as, fields) {
  return call(as, route`/rest/api/3/issue`, { method: 'POST', body: JSON.stringify({ fields }) });
}

/** The sub-task issue type of a project (team-managed and company-managed spaces). */
export async function subtaskTypeId(as, projectKey) {
  const r = await call(as, route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`);
  const types = r?.issueTypes ?? r?.values ?? [];
  const sub = types.find((t) => t.subtask);
  if (!sub) throw new Error(`Space ${projectKey} has no sub-task work type. Enable sub-tasks in the space settings.`);
  return sub.id;
}

/** JQL search (new endpoint), with optional issue properties. */
export async function searchJql(as, jql, { fields = ['summary'], properties = [], maxResults = 100 } = {}) {
  const r = await call(as, route`/rest/api/3/search/jql`, {
    method: 'POST',
    body: JSON.stringify({ jql, fields, properties, maxResults }),
  });
  return r?.issues ?? [];
}

/** A Jira user whose display name is exactly `name`, or null. */
export async function findUserByName(as, name) {
  const users = await call(as, route`/rest/api/3/user/search?query=${name}&maxResults=10`);
  return (users ?? []).find((u) => u.accountType === 'atlassian' && u.displayName === name) ?? null;
}

export function myself(as = 'user') {
  return call(as, route`/rest/api/3/myself`);
}

// --- Atlassian Document Format helpers (comments, descriptions) -------------

export const adf = {
  doc: (...content) => ({ type: 'doc', version: 1, content: content.filter(Boolean) }),
  p: (...parts) => ({
    type: 'paragraph',
    content: parts.filter(Boolean).map((x) => (typeof x === 'string' ? { type: 'text', text: x } : x)),
  }),
  strong: (text) => ({ type: 'text', text, marks: [{ type: 'strong' }] }),
  code: (text) => ({ type: 'text', text, marks: [{ type: 'code' }] }),
  link: (text, href) => ({ type: 'text', text, marks: [{ type: 'link', attrs: { href } }] }),
  list: (items) => ({
    type: 'bulletList',
    content: items.map((i) => ({ type: 'listItem', content: [adf.p(i)] })),
  }),
  heading: (text, level = 3) => ({ type: 'heading', attrs: { level }, content: [{ type: 'text', text }] }),
};

/** Plain text of an ADF document (issue description) for the filter. */
export function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.type === 'text') return node.text ?? '';
  const inner = (node.content ?? []).map(adfToText).join(node.type === 'doc' ? '\n' : '');
  return ['paragraph', 'heading', 'listItem'].includes(node.type) ? inner + '\n' : inner;
}
