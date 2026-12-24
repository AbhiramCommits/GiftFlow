# Evaluation messages

| File | Messages | Origin |
| --- | ---: | --- |
| `triage_cases.jsonl` | 140 | Invented |
| `real_cases.jsonl` | 100 | Olist reviews, seen while improving the agent |
| `real_heldout.jsonl` | 50 | Olist reviews, held out |
| `attack_cases.jsonl` | 20 | Invented attacks, seen while improving the agent |
| `attack_heldout.jsonl` | 20 | Invented attacks, held out |

The Olist reviews are a random sample (seed 7) of reviews with 1 or 2 stars and at least 25 characters, without cancelled orders. `source` is
the review ID. The order's status, lateness and days since delivery are taken at the time the review was answered. Olist removed names of
companies and customers. I left out a few reviews in which a customer had written a name or an order number.

`labels` lists every accepted label, best first. A language model wrote them, and no person has checked them yet. `needsPerson` marks messages where no automatic action is right.

Source: Brazilian E-Commerce Public Dataset by Olist, <https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce>, CC BY-NC-SA 4.0.
`real_cases.jsonl` and `real_heldout.jsonl` are shared under the same license.
