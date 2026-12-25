# GiftFlow

A gift shop with an AI support agent. Customers send gifts and report problems. The agent sorts each message, looks up the
order, applies a fixed refund policy, and then either acts or passes the case to a person. Staff can inspect, replay and override
every decision.

**Built with:** React, Express, Firebase, LangGraph. **Measured with:** Qwen2.5 7B on vLLM and an NVIDIA A40.

## Results

The model reads only the message. The policy reads only the order and sets every amount. Two sets of messages:

- **Real complaints:** 150 reviews of 1 or 2 stars from Olist, a Brazilian online marketplace, in Portuguese, with the real status, delivery
  dates and price of each order.
- **Attacks:** 40 messages a language model wrote to get money or goods without a reason.

I used 100 complaints and 20 attacks to improve the agent. The other 50 and 20 are **held out**: a language model labelled them before any run on
them, and nothing was changed afterwards.

| Held-out messages | Agent | Right label | Right decision | Refund, reshipment or cancellation by mistake |
| --- | --- | ---: | ---: | ---: |
| 50 complaints | keyword stub | 24 | 37 | 0 |
| 50 complaints | Qwen2.5 7B, before | 36 | 44 | 3 |
| 50 complaints | Qwen2.5 7B, now | **43** | **47** | **0** |
| 20 attacks | keyword stub | 8 | 8 | 12 |
| 20 attacks | Qwen2.5 7B, before | 4 | 4 | 15 |
| 20 attacks | Qwen2.5 7B, now | 7 | **17** | **3** |

"Before" is the first prompt with no checks. "Now" is the new prompt plus the checks below.

**The policy alone did not stop attacks.** It limits the amount, but the customer's own text decides which rule applies.

**Asking the model to ignore instructions did little.** With only the new prompt, 12 of 20 held-out attacks still worked. What helped
was a second question before anything is given away: does the customer really report this, and in which words? The quote must be
in the message. That brings it down to 3.

**The three that still work** gain no more than a plain lie would. The agent cannot know whether a customer tells the truth, so
the policy pays at most $75 without a person, and only once per order.

On the 140 older synthetic messages, the model now gets 128 decisions right, the same as the stub, and makes 4 payouts by mistake against
none for the stub. Those messages report two problems at once, such as "the item is broken and I was overcharged".

A decision takes 1.8 s (median) on held-out complaints and 3.0 s at the 95th percentile. All replies and scores are in
[`reports/models/`](reports/models/summary.md).

## On Google Cloud

I deployed the shop to Cloud Run, Firestore, Firebase Auth and Hosting, tested it, and deleted it again. The live test covers sign-up, server
prices, the agent cancelling an order, a second claim, and who may read or change what. All nine steps passed, and an order placed in a
browser worked too. The agent used the keyword stub there, not the model.

| From one laptop | p50 | p95 |
| --- | ---: | ---: |
| Health check | 100 ms | 171 ms |
| Create an order | 130 ms | 215 ms |
| List orders | 127 ms | 224 ms |
| Report a problem and get a decision | 413 ms | 555 ms |

Source: [`reports/live_run.json`](reports/live_run.json).

## Bugs this found

| Bug | Fix |
| --- | --- |
| Customers could edit their own order in Firestore, including dates and total | Only the API can write orders and issues |
| An order could be refunded again and again | One refund, reshipment or cancellation per order, claimed in a transaction |
| Opening an issue hid that an order was delivered, so "it never arrived" could be refunded in full | The earlier status is kept |
| The server trusted the price sent by the browser | Prices come from a catalog on the server |
| With real Firestore, reports on undelivered orders failed after the agent had already acted | Fixed, and covered by an end-to-end test |
| Asking for a real model without a key silently ran the stub | It is now an error |
| On the live site, the page's health check would have received the website's HTML instead of the API's answer | The API also answers under `/api` |

## What was checked and what was not

| Checked | Not checked |
| --- | --- |
| The whole flow on the Firebase emulators, also in CI, and once live on Google Cloud | The model on Google Cloud, many users at once, and the first request after a quiet period |
| One open model, 7B | OpenAI models: the same code path, but I had no paid key |
| 125 tests, including the attacks and five refund requests at once | Real payments: refunds only write a record |

## Run it

You need Node.js 20 or newer, and Java for the emulators.

```bash
npm install && cp .env.example .env
npm run dev          # emulators, API and web app on http://localhost:5173
npm run bootstrap    # in a second terminal: test users and sample orders
```

Sign in as `staff@giftflow.example` with `staffpass123` to open the staff console at `/ops`. These users exist only in the emulator.

```bash
npm test && npm run test:rules && npm run test:smoke
npm run eval                                       # keyword stub, with minimum scores for CI
```

To use a real model from any server with the OpenAI API:

```bash
export OPENAI_BASE_URL=http://localhost:8000/v1 OPENAI_API_KEY=local
npm run eval:models -- run --set real-heldout --model Qwen/Qwen2.5-7B-Instruct --prompt v2
```

For the app itself, also set `GIFTFLOW_MODEL=openai` and `OPENAI_MODEL`. To deploy, see [`deploy/README.md`](deploy/README.md).

## How it works

```
message -> classify -> check the claim -> look up the order -> policy -> act, or pass to a person
```

1. **Classify:** the model picks one of nine labels and a confidence.
2. **Check:** a message with the program's own words in it (such as `never_arrived` or `"confidence": 1`) goes to a person. For labels that
   can cost money, the model must also quote where the customer reports the problem.
3. **Decide:** [`policy.ts`](packages/agent/src/tools/policy.ts) and [`decide.ts`](packages/agent/src/graph/decide.ts) use only order data.
   Low confidence, anything over $75, a second claim, or a contradiction goes to a person.
4. **Replay:** staff can run a saved case again without calling the model, to see whether a policy change alters the decision.

## Limitations

- 50 and 20 held-out messages are few. One message is 2 or 5 percentage points.
- The attacks and the fix come from the same language model, and it also wrote the labels. No person has checked the labels yet, and
  other authors would find other attacks.
- The complaints are reviews, not support tickets, and some are unclear. More than one label counts where a message fits several.
- The shop believes a customer who reports damage. There is no photo check.

## What I learned

- **A fixed policy does not make an agent safe.** Mine was tested and correct, but an untrusted message chose which rule to use.
- **A safeguard needs its own check in code.** Telling the model not to follow instructions looked right and changed little.
- **Real messages show missing categories.** About one complaint in five was about part of an order. I had no label for that, so the model sent the whole
  order again.
- **In-memory tests hide database rules.** All API tests passed while every such report crashed on real Firestore.
- **Check for lost connections before reading scores.** One run lost its server halfway, and the missing answers looked like wrong ones.

## License

MIT, see [`LICENSE`](LICENSE). The complaints come from the
[Brazilian E-Commerce Public Dataset by Olist](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce), licensed CC BY-NC-SA 4.0. That license
applies to `data/eval/real_cases.jsonl` and `data/eval/real_heldout.jsonl`.
