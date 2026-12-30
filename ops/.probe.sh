B=https://briefready-next.briefready.workers.dev
(timeout 40 npx wrangler tail briefready-next --format json > .tail.txt 2>&1 &); sleep 8
curl -s -m 25 -w "\n%{http_code} %{time_total}s\n" -H "Origin: $B" -H "Content-Type: application/json" -d '{"text":"Hi, I need a simple website for my cafe with a menu and a contact form. Something modern. Need it ASAP, budget is 40,000 rupees."}' $B/api/extract | cut -c1-1200
sleep 4; grep -oE '\\"(outcome|provider|refused|ms|model|attempts)\\":[^,}]*' .tail.txt | tail -8; rm -f .tail.txt
