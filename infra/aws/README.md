# AWS path: NOT DEPLOYED

The live site runs on Cloudflare. These files are a second way to host it. They have never run on AWS.

| File | Job |
|---|---|
| `server.mjs` | The same request handler on Node: local server and Lambda handler, DynamoDB counters |
| `Dockerfile` | Lambda container image |
| `main.tf` | CloudFront, Lambda function URL, DynamoDB, SES identity, logs |

## Try it on one computer

`npm run build`, then `COUNTER=memory PUBLIC_ORIGIN=http://localhost:8080 node infra/aws/server.mjs`, then `node ops/smoke.mjs http://localhost:8080`.

## Order for a first deploy

1. Make an ECR repository, build the image with `--platform linux/amd64 --provenance=false`, push it.
2. `terraform apply -var image_uri=...`. Note the `url` output.
3. Apply again with `-var public_origin=<url>`. Without it every read is refused as another origin.
4. `node ops/smoke.mjs <url>`.

## Not done

- The client loop (`/api/projects`, `/api/client`) and its storage are not ported.
- SES: only the sender identity. No code sends mail on this path.
- No deploy job, no alarms, no custom domain.
- The Gemini key would sit in Terraform state and Lambda settings. Secrets Manager would be better.
- 20 copies at once is a guess. A new account's limit may be lower than the reservation needs.

## Cost

Unknown. Nothing was priced or measured. Read the AWS pricing pages for your region before an apply.
