# The record and the receipt

Each project keeps a record of the client loop. At sign-off the server makes a receipt file.
Anyone with the file can check it at `#receipt`. The check runs in the browser and the file is not uploaded.

## What is in the record

One entry for each step: project created, new version, rules changed, client email set, email drafted or
rejected, questions, reminder or sign-off request sent, answer given, comment added, answer accepted or kept
open, stopped, signed. Each entry has:

- `seq`, `at`, `who` (owner or client) and `kind`
- `content`: SHA-256 of what happened
- `prev`: the hash of the entry before
- `hash`: SHA-256 of `[seq, at, who, kind, content, prev]` as JSON, in that order

The record holds hashes and kinds, never message text. A reminder is sent by our service under the owner's
rule and is written as the owner's. The app's own steps that send nothing are not written.

The receipt holds the brief title, the confirmed points as the client saw them, the answers the owner accepted, the record, its last hash and
an ECDSA P-256 signature over the title, points, answers and last hash.

## What it proves

- No entry in the file was changed, removed, added or moved without the check saying so.
- The title, confirmed points and agreed answers match the sign-off entry.
- If the check says the signature is ours, this site's key signed this title, these points and this last hash,
  so the record behind them has not been rewritten since.

## What it does not prove

- Who the person is. "Client" means someone who had the client link. The typed name is not checked.
- It is not a legal signature.
- That the times are right beyond trusting our server clock, or that an email reached anyone.
- Anything without a signature. An unsigned file can be rebuilt from scratch by anyone and still look intact.
- That our server was honest. We hold the key and write the record.
- That the record is secret. Someone with the file can guess a short answer and test it against its hash.
- What an answer said. The file has the hash, not the words.

## Keys and storage

The setting `RECEIPT_KEY` is a private ECDSA P-256 key as JWK. Without it receipts are unsigned and say so.
The public half is at `GET /api/receipt-key`. If the key is replaced, older receipts no longer show as ours.

Make a key and store it as a secret:

```sh
node -e "crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign']).then(k=>crypto.subtle.exportKey('jwk',k.privateKey)).then(j=>process.stdout.write(JSON.stringify(j)))" | npx wrangler secret put RECEIPT_KEY
```

A hash hides the words, but someone who already has the receipt could guess a very short answer and compare. Only the two people in the project are given the receipt.

Erasing a project, or its 14 days ending, erases its record and receipt. A downloaded file stays with whoever
saved it. Projects made before this record existed keep working and get no receipt. A record stops at about
2,000 entries: after that the project takes no more changes except stop and sign-off.
