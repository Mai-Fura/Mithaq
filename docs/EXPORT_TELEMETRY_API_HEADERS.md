# Export and Proof Telemetry API Response Headers

This document specifies the response-header requirements for the four API
backlog issues assigned to Tenny150:

| Issue | Route | File | Requirement |
| --- | --- | --- | --- |
| [#197](https://github.com/WavTela/Mithaq/issues/197) | `GET /api/export/download` | `frontend/app/api/export/download/route.ts` | Send `Content-Disposition: attachment` so the browser downloads the export |
| [#196](https://github.com/WavTela/Mithaq/issues/196) | `GET` and `POST /api/export` | `frontend/app/api/export/route.ts` | Export job responses must carry `Cache-Control: no-store` |
| [#191](https://github.com/WavTela/Mithaq/issues/191) | `POST /api/proof-telemetry` | `frontend/app/api/proof-telemetry/route.ts` | Successful telemetry responses must echo the inbound `x-request-id` |
| [#190](https://github.com/WavTela/Mithaq/issues/190) | `POST /api/proof-telemetry` | `frontend/app/api/proof-telemetry/route.ts` | Telemetry responses must carry `Cache-Control: no-store` |

## Why these headers are required

| Issue | Header | Reason |
| --- | --- | --- |
| #197 | `Content-Disposition: attachment; filename="mithaq-export-<scope>-<id>.<format>"` | Export files contain holder data. An `attachment` disposition makes the browser download the file instead of rendering it inline, and gives the saved file a predictable name and extension. |
| #196 | `Cache-Control: no-store` | Export job listings and creation responses are user-specific. A browser or proxy cache must not store or replay one user's job data to another request. |
| #191 | Echo inbound `x-request-id` | Clients send `x-request-id` to correlate a telemetry submission with server logs. Returning the same ID lets the caller match its request to the response and to log lines. |
| #190 | `Cache-Control: no-store` | Telemetry responses contain aggregated timing data and must never be stored by a browser or shared cache. |

`no-store` is stronger than `no-cache` (which allows storage with
revalidation) and `private` (which still allows browser storage). Use
`no-store` directly; do not rely on `no-cache` alone.

## Issue #197: Export download filename

`frontend/app/api/export/download/route.ts`

The successful download response must set:

```http
Content-Disposition: attachment; filename="mithaq-export-<scope>-<id>.<format>"
```

The current handler already builds the filename from `job.scope`,
`job.id.slice(0, 10)`, and the artifact format (`json` or `csv`) and sets
`Content-Disposition: attachment` on the `200` response. Keep these properties
when changing the route:

- Only the `200` artifact response needs the header. JSON error responses
  (`400`, `403`, `404`, `410`, `500`) keep their existing JSON body and do not
  need a download disposition.
- Quote the filename in the header value, as shown above, so browsers parse the
  value correctly.
- Keep the existing `Cache-Control: no-store` directives on the artifact
  response.
- Derive the extension from `artifact.format || job.format || 'json'` so the
  saved file type matches the artifact content type.

Acceptance: a browser downloading a valid export treats the response as an
attachment and saves it with the derived filename and extension.

## Issue #196: Export API `Cache-Control: no-store`

`frontend/app/api/export/route.ts`

Every response from `GET` and `POST` must include `Cache-Control: no-store`.
This covers:

- `GET` success `200` (`{ jobs, allowedScopes, userAddress }`)
- `POST` success `201` (`{ job }`)
- validation failures `400`
- authorization failures `403`
- body-limit failures returned by `bodyErrorResponse(...)`
- unexpected failures `500`

The route returns `NextResponse.json(...)` directly from several branches.
Use one response helper so no branch is missed:

```ts
const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' } as const;

function jsonResponse(
  body: unknown,
  init?: { status?: number; headers?: HeadersInit }
) {
  return NextResponse.json(body, {
    status: init?.status,
    headers: { ...NO_STORE_HEADERS, ...(init?.headers ?? {}) },
  });
}
```

Then route each return through `jsonResponse(...)`, including the body-error
branch:

```ts
const parsed = await readJsonBody<Record<string, unknown>>(req, 8 * 1024);
if (!parsed.ok) {
  const res = bodyErrorResponse(parsed.error);
  res.headers.set('Cache-Control', 'no-store');
  return res;
}
```

Keep the existing status codes, payload shapes, authorization checks, and
format validation unchanged.

Acceptance: every export job response, on success and on error, carries
`Cache-Control: no-store`.

## Issue #191: Proof telemetry request ID

`frontend/app/api/proof-telemetry/route.ts`

`POST` must read the inbound request ID and echo it on successful telemetry
responses:

```ts
const requestId = req.headers.get('x-request-id');

const headers = new Headers({
  'Cache-Control': 'no-store',
});
if (requestId) {
  headers.set('x-request-id', requestId);
}

return NextResponse.json(
  { received, aggregates: AGG },
  { headers }
);
```

Rules:

- Echo the exact inbound `x-request-id` value. Do not generate a new ID when
  the header is absent.
- If the inbound header is absent or empty, omit `x-request-id` from the
  response instead of sending an empty value.
- Apply the echo to the successful `200` response. Error responses (`400`,
  `413`, `500`) may also echo the header when present, but the acceptance
  criterion is the success response.
- Do not store or return any other inbound header values.

Acceptance: when a telemetry submission succeeds with an `x-request-id`
header, the `200` response contains the same `x-request-id` value.

## Issue #190: Proof telemetry `Cache-Control: no-store`

`frontend/app/api/proof-telemetry/route.ts`

Every response from `POST` must include `Cache-Control: no-store`. This covers:

- success `200` (`{ received, aggregates }`)
- malformed JSON or wrong `runs` shape `400`
- too many runs `413`
- body-limit errors returned by `bodyErrorResponse(...)`
- unexpected failures `500`

The route has several early returns. Set the header on each response, or use
one helper that merges the header with any optional request ID header from
issue #191:

```ts
function jsonResponse(
  body: unknown,
  init?: { status?: number; headers?: HeadersInit }
) {
  return NextResponse.json(body, {
    status: init?.status,
    headers: { 'Cache-Control': 'no-store', ...(init?.headers ?? {}) },
  });
}
```

For `bodyErrorResponse(...)` results, set the header on the returned response
before returning it:

```ts
if (!parsed.ok) {
  const res = bodyErrorResponse(parsed.error);
  res.headers.set('Cache-Control', 'no-store');
  return res;
}
```

Do not change the payload validation, run counting, aggregate shape, or
privacy rules (unknown/PII fields must still be dropped and never echoed).

Acceptance: no telemetry response can be cached, on any status code.

## Header summary by route

| Route | Method | Status | `Content-Disposition` | `Cache-Control` | `x-request-id` |
| --- | --- | --- | --- | --- | --- |
| `/api/export/download` | `GET` | `200` | `attachment; filename="..."` | `no-store, ...` | not required |
| `/api/export/download` | `GET` | `400/403/404/410/500` | not required | not required by these issues | not required |
| `/api/export` | `GET` | all | not applicable | `no-store` | not required |
| `/api/export` | `POST` | all | not applicable | `no-store` | not required |
| `/api/proof-telemetry` | `POST` | `200` | not applicable | `no-store` | echo inbound value when present |
| `/api/proof-telemetry` | `POST` | `400/413/500` | not applicable | `no-store` | echo when present (optional) |

## Tests

Use the existing proof telemetry route test
(`frontend/app/api/proof-telemetry/__tests__/route.test.ts`) as the starting
point.

1. **`frontend/app/api/export/download/__tests__/route.test.ts`** — call `GET`
   with a valid token and assert `res.headers.get('content-disposition')`
   starts with `attachment; filename=`, and the filename ends with the
   artifact format extension.
2. **`frontend/app/api/export/__tests__/route.test.ts`** — call `GET` and
   `POST`, including a `400` validation case and a `403` forbidden scope case,
   and assert `res.headers.get('cache-control')` contains `no-store`.
3. **`frontend/app/api/proof-telemetry/__tests__/route.test.ts`** — extend the
   existing tests to assert:
   - the success response carries `cache-control: no-store`
   - the success response echoes the inbound `x-request-id` value
   - the success response omits `x-request-id` when the request does not send it
   - `400` and `413` error responses carry `cache-control: no-store`

Check the header with `res.headers.get(...)` and compare against the expected
value.

## Validation

```bash
cd frontend
npx vitest run app/api/export app/api/proof-telemetry
npm run lint
```
