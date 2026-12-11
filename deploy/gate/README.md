# Madar gate (HMS)

The same gate that fronts Madar Suite, here in proxy mode: it verifies the
signed license with the central service, and only then forwards requests to the
HMS app on `PROXY_TARGET`. Every proxied request carries the signed payload in
`x-madar-license`, which is how the app knows its package limits without
trusting the browser.

Keep this folder identical to `noor-suite/deploy/gate` (single source); the only
difference is the environment in `docker-compose.yml`:

| variable | value here |
|---|---|
| `PRODUCT` | `madar-hms` |
| `PRODUCT_NAME` | `مدار HMS` |
| `PROXY_TARGET` | `http://web:3000` |
