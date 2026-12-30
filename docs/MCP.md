# Connect BriefReady to your AI tool (MCP)

Address: `https://briefready.briefready.workers.dev/mcp` (streamable HTTP, no key).

Claude Code:

```sh
claude mcp add --transport http briefready https://briefready.briefready.workers.dev/mcp
```

Other tools: add a remote MCP server with the same address. Tools that send their own web `Origin` are refused.

## Tools

| Tool | You send | You get |
| --- | --- | --- |
| `check_request` | `text` | Confirmed, unclear and missing points with quotes, and questions to ask |
| `mask_private_data` | `text` | The text with private details replaced |
| `check_change` | `agreed` points and a new `message` | What was added, changed, removed or unclear |

## Limits and privacy

- No AI is called. Fixed rules do the reading.
- Your text is sent to our server. It is masked there before it is read. Nothing from it is stored or logged.
- Your own AI tool sees what you type into it, before our masking.
- One request can be up to 32 KB. Tool calls are limited to 10 a minute, 50 an hour and 100 a day for each network.
