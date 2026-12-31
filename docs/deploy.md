# Deploy GeoPulse on Cloudflare Workers

GitHub Actions uses Python 3.12, Node.js 24 and the Wrangler version pinned by `package-lock.json`. A single deployment serves the Worker and its static assets.

## First deployment

1. In Cloudflare, open **Workers & Pages**, enable a `workers.dev` subdomain and copy the target account ID. Verify that the Worker name `geopulse` is available or belongs to the app you plan to update.
2. Under **My Profile → API Tokens → Create Token**, grant **Account → Workers Scripts → Edit** for that account only. Routes on custom domains may require extra zone permissions.
3. In GitHub, open **Settings → Environments** and create `production`. Under **Deployment branches and tags**, allow only the `main` branch. Add both environment secrets.

   | Secret | Value |
   | --- | --- |
   | `CLOUDFLARE_ACCOUNT_ID` | The target account ID |
   | `CLOUDFLARE_API_TOKEN` | The scoped API token |

   If environment secrets are unavailable, use **Settings → Secrets and variables → Actions → Repository secrets**. Keep the token in GitHub Secrets. Consider protecting `main` and requiring the **Check, build and test** job before merging.

4. Open **Actions → GeoPulse CI/CD → Run workflow**, select `main` and start the run. After **Deploy to Cloudflare Workers** completes, open the URL Wrangler reports. Check the map, province data and `/api/v1`.

## Checks and release behavior

- The [daily refresh](refresh.md) runs on the default branch at 20:17 UTC. Keep the refresh input enabled to fetch new data on a manual run. Disable it to release the committed snapshot. Enable GitHub Actions and allow the snapshot job to push data commits to main. The workflow uses the built-in GitHub token.

- Branch pushes and pull requests run `npm ci`, type checks, unit tests, a production build, `wrangler deploy --dry-run` and Playwright tests in Chromium. The run page offers a `browser-diagnostics` artifact when browser failures generate reports.
- Pushes, scheduled runs and manual runs on `main` deploy after verification if the revision still matches the head of `main`. The release job uses the `dist/` assets from the same run's `web` artifact. Production deployments run one at a time and respect required environment approvals.
- If either secret is missing, pushes skip deployment and record the reason in **Summary**. Scheduled and manual runs on `main` fail in that case. Check the **Deploy to Cloudflare Workers** step and the active Worker version to confirm publication.
- To recover a broken release, restore a working version under **Workers & Pages → geopulse → Deployments** and revert the offending change on GitHub.

The verification job downloads the pinned WorldCover originals during `npm run build:full`. It packs the tested build into `web.tar` to avoid uploading thousands of files individually to GitHub. After deployment, the workflow checks the public HTML, a Bangkok API observation, Phuket village records, the national Excel workbook, the source report, the projection index, a 500 m overlay file and a native WorldCover block against the artifact. The [smoke test](../scripts/smoke.sh) retries both HTTP failures and stale responses up to 12 times, five seconds apart, so a previous release cannot pass during propagation. This check expects a public `geopulse.<subdomain>.workers.dev` endpoint. If you rename the Worker or manage it behind Access, adapt the check to your deployment.
