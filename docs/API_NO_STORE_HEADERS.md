# Sensitive API Response Caching Policy (`Cache-Control: no-store`)

This document specifies the `Cache-Control: no-store` requirement for the four
sensitive Next.js route handlers in the API backlog:

| Issue | Route | File |
| --- | --- | --- |
| [#195](https://github.com/WavTela/Mithaq/issues/195) | `POST /api/witness` | `frontend/app/api/witness/route.ts` |
| [#194](https://github.com/WavTela/Mithaq/issues/194) | `GET /api/plaid-balance` | `frontend/app/api/plaid-balance/route.ts` |
| [#193](https://github.com/WavTela/Mithaq/issues/193) | `POST /api/persona/webhook` | `frontend/app/api/persona/webhook/route.ts` |
| [#192](https://github.com/WavTela/Mithaq/issues/192) | `POST /api/webhooks/issuance` (and `OPTIONS`) | `frontend/app/api/webhooks/issuance/route.ts` |

## Why these routes must not be cached

| Route | Sensitive content | Cache consequence if stored |
| --- | --- | --- |
| `/api/witness` | Proof witnesses derived from holder credentials and claim parameters | A witness cached by a browser, shared proxy, or CDN could be replayed to another caller or re-used after the request's authorization context ended |
| `/api/plaid-balance` | Linked bank account balances and account metadata | Financial data persisted in an intermediary cache and served to a later request |
| `/api/persona/webhook` | Identity verification results and signed credential issuance responses | Webhook acknowledgment/result stored and replayed in place of the provider's actual delivery |
| `/api/webhooks/issuance` | Issuance callback processing results and event status | Callback result stored and replayed, masking a later failed or duplicate delivery |

`Cache-Control: no-store` directs browsers and shared caches not to store any
part of the request or response. This is stronger than `no-cache` (which allows
storage but requires revalidation) or `private` (which still allows browser
storage) and is the correct directive for responses containing financial data,
identity material, proof witnesses, and webhook processing results.

## Requirement

Every response produced by the four route handlers — on every status code and
every branch — must include:

```http
Cache-Control: no-store
```

This includes:

- success responses (`200`)
- validation/body errors (`400`, `413`)
- authentication failures (`401`)
- rate-limit rejections (`429`)
- unconfigured-secret / processing failures (`500`)
- the `204` `OPTIONS` preflight response on `/api/webhooks/issuance`

No branch may return a response without the header. In particular, responses
returned by shared helpers such as `tooManyRequestsResponse(...)` and
`bodyErrorResponse(...)` must pass through the route's own response decorator
so the header is applied.

## Implementation Pattern

### Routes with an existing response decorator

`/api/witness` and `/api/plaid-balance` already define a local `sendResponse`
helper that stamps `x-request-id`. Set `Cache-Control` there so every response
is covered centrally:

```ts
const sendResponse = (response: NextResponse) => {
  response.headers.set("x-request-id", requestId);
  response.headers.set("Cache-Control", "no-store");
  return response;
};
```

All existing returns in these routes already flow through `sendResponse`,
including `sendResponse(tooManyRequestsResponse(...))` and
`sendResponse(bodyErrorResponse(...))`.

### Routes without a response decorator

`/api/persona/webhook` and `/api/webhooks/issuance` return `NextResponse.json`
directly from many branches. Either route every return through a local helper
or pass the header to each response. The response helper form is preferred:

```ts
const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

function jsonResponse(
  body: unknown,
  init?: { status?: number; headers?: HeadersInit },
) {
  return NextResponse.json(body, {
    status: init?.status,
    headers: { ...NO_STORE_HEADERS, ...(init?.headers ?? {}) },
  });
}
```

When an existing helper already constructs the response — for example
`if (!parsedBody.ok) return bodyErrorResponse(parsedBody.error);` — create the
response and apply the header before returning rather than passing the helper's
result through unchanged:

```ts
if (!parsedBody.ok) {
  const res = bodyErrorResponse(parsedBody.error);
  res.headers.set("Cache-Control", "no-store");
  return res;
}
```

For the `OPTIONS` handler on `/api/webhooks/issuance`, add the directive to its
existing header object:

```ts
export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-Issuance-Signature, X-Webhook-Signature",
      "Cache-Control": "no-store",
    },
  });
}
```

### What not to use

| Header value | Why it is not sufficient |
| --- | --- |
| `no-cache` | Permits storage; only forces revalidation |
| `private, max-age=0` | Still allows browser storage |
| `public, max-age=0` | Explicitly allows shared caches to store |
| omitting the header | Caches may apply heuristic freshness based on status/content type |

The directive must be exactly `no-store` (case-insensitive header name, as HTTP
headers are case-insensitive; the value is `no-store`). Optionally additional
directives may be appended only if `no-store` remains present, but the contract
checked by tests is `cache-control: no-store`.

## Per-Route Acceptance Criteria

| Route | Required outcomes |
| --- | --- |
| `/api/witness` | All responses — including rate-limit `429`, body error `413/400`, validation `400`, RPC/ledger-time failure `500`, and successful `200` witness — carry `Cache-Control: no-store` |
| `/api/plaid-balance` | All responses — including rate-limit `429`, body error, upstream Plaid errors (`401`/`5xx` returned by `fetchPlaidBalance`), and both mock and live `200` balance payloads — carry `Cache-Control: no-store` |
| `/api/persona/webhook` | All responses — missing secret `401`, body error, invalid/missing signature `401`, malformed payload `400`, ignored/already processed/already processing/recorded failed `200`, successful `200`, and processing failure `500` — carry `Cache-Control: no-store` |
| `/api/webhooks/issuance` | All responses — missing secret `500`, body error, invalid signature `401`, malformed payload `400`, successful `200`, and `OPTIONS` `204` — carry `Cache-Control: no-store` |

## Tests

The existing health route test is the reference pattern
(`frontend/app/api/health/__tests__/route.test.ts`):

```ts
const res = await GET();
expect(res.headers.get("cache-control")).toBe("no-store");
```

Add or extend tests:

1. **`frontend/app/api/witness/__tests__/route.test.ts`** — call `POST` and
   assert the header on a success/validation response and on a rate-limited
   response.
2. **`frontend/app/api/plaid-balance/__tests__/route.test.ts`** — assert the
   header on the success response and on an upstream-error response.
3. **`frontend/app/api/persona/webhook/__tests__/route.test.ts`** — extend the
   existing test with assertions on the missing-secret, invalid-signature,
   malformed, ignored, and successful responses.
4. **`frontend/app/api/webhooks/issuance/__tests__/route.test.ts`** — extend the
   existing test with assertions on the missing-secret, invalid-signature,
   malformed, success, and `OPTIONS` responses.

Each test should check the lowercase header via
`res.headers.get("cache-control")` and expect exactly `"no-store"`.

## Validation

```bash
cd frontend
npx vitest run app/api/witness app/api/plaid-balance app/api/persona/webhook app/api/webhooks/issuance
npm run lint
```
