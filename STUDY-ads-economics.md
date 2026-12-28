# دراسة اقتصاديات الإعلانات — GRAM Miner (2026-12-15)

## الأسعار المرجعية
- GRAM ≈ $0.72 (2026-12-15) → $1 ≈ 1.39 GRAM. السعر متقلب، أي مكافأة بالدولار لازم تتحول بسعر يوم الدفع أو تثبت بالـ GRAM.
- AdsGram Reward/Interstitial: CPM لكل 1000 ظهور، مثال رسمي 0.5–1.5 USDT حسب البلد.
- AdsGram Task: CPC لكل ضغطة. حالات منشورة: CPC معلن 0.06$ و0.10$، والحد الأدنى المعلن يبدأ حوالي 0.02$. دي أسعار المعلن؛ نصيب الناشر الفعلي أقل وغير معلن بدقة.
- Monetag Rewarded: CPM يبدأ حوالي 2$، وRewarded Popup حوالي 5–6$.

## سيناريو 500 إعلان
| النوع | دخلنا التقريبي | نصيب المستخدم لو النص |
|---|---|---|
| AdsGram مشاهدة (CPM 0.5–1.5) | 0.25–0.75$ | 0.125–0.375$ |
| Monetag مشاهدة (CPM 2–6) | 1–3$ | 0.5–1.5$ |
| AdsGram مهام بالضغط (CPC ناشر تقديري 0.01–0.06) | 5–30$ نظريًا | 2.5–15$ نظريًا |

تحذير الضغط: الرقم النظري مضلل؛ مخزون المهام محدود، وتكرار ضغط نفس المستخدم على نفس الحملة غالبًا لا يُحسب كله (فلترة invalid traffic)، فلا نبني وعدًا ثابتًا عليه قبل قياس فعلي من الداشبورد.

## مهمة «شاهد 500 إعلان وخد دولار»
- آمنة فقط لو الإعلانات Monetag/بالضغط ومحسوبة فعليًا؛ خاسرة على AdsGram مشاهدة وحده (دخل ~0.5$).
- البديل الآمن على أي شبكة: 1000 إعلان = 1$ (≈1.39 GRAM)، أو 500 = 0.5$ (≈0.7 GRAM).
- التصميم المقترح مستويات: 100 إعلان = 0.14 GRAM، 500 = 0.7 GRAM، 1000 = 1.4 GRAM، بشرط الضغط، وتكرار غير محدود، والمكافأة بعد تحقق العدّاد الخادمي.

## التوسع
- 10,000 مستخدم × 20 إعلان/يوم = 200 ألف ظهور/يوم → AdsGram ‏100–300$/يوم، Monetag ‏400–1200$/يوم قبل نسبة الملء والرفض.
- العوامل الحاسمة: بلد المستخدم (مصر/عربي أقل، أمريكا/أوروبا أعلى)، نسبة الملء، جودة الضغط، وحدود السحب (AdsGram من 10 USDT أول الشهر، Monetag من 5$).

## التوصية
1. Monetag أولًا ثم AdsGram احتياطي لرفع العائد والملء.
2. شرط الضغط يفضل (جودة أعلى) مع مراقبة نسبة الرفض.
3. نصيب المستخدمين 50% من دخل الإعلانات المحسوب فعليًا، يوزع مهام مستويات + مسابقات، لا وعد ثابت قبل القياس.
4. قياس أسبوع فعلي من داشبورد الشبكتين ثم تثبيت أرقام المهام.

## Economics recalculation 2026-12-15 (Boo)

Pool rule: payouts hard-capped at 10% of profit minus fees/paid/reserved
(pool gate). Balances can exceed the pool; withdrawals then queue — the
app cannot pay out more than the pool, so it cannot go bankrupt, but
liabilities must grow slowly enough that the queue stays credible.

| Item | Revenue to us | Liability created | Verdict |
|---|---|---|---|
| Activation 0.08 | 0.08 profit, pool +0.008 | s0 mining 0.0024/day (new rate) | Pool covers ~3.3 days of s0; rest queues until more profit |
| Server s1 0.5 | pool +0.05 | 0.024/day, payback 20.8d | OK after rebalance (was 17.4d) |
| Server s5 75 | pool +7.5 | 3.6/day, payback 20.8d | Was 10.8/day / 6.9d — loss, fixed |
| Server s9 2800 | pool +280 | 133.44/day, payback 21d | Was 600/day / 4.7d — severe loss, fixed |
| Task / ad task 0.001 | task listing 1 GRAM per listing; ad CPC share | 0.001 per completion | Safe at ~$0.0007/task |
| Milestone 1000 ads = 0.3 | AdsGram CPM ~$0.5-1.5/1000 | 0.3 + up to 1.0 in ad-task rewards per 1000 | Tight: only safe if ad revenue is logged as profit and CPM is mid/high; monitor weekly, cut milestone if CPM < $1 |
| Referral 0.001 | invitee activation 0.08 | 0.001, only after invitee pays | Safe (1.25% of activation) |
| Contests 5% + 5% | period profit | min(10,000, 5% period profit) each | Inside 10% pool share by construction |
| Withdrawal fee 0.002/send | charged to pool per actual send | ~0.001-0.005 network | Realistic reserve; tiny withdrawals are fee-heavy, pool gate covers |

Server rates rebalanced 2026-12-15 to ~21-day payback on every paid tier
(s0 0.0001/h, s1 0.001, s2 0.004, s3 0.016, s4 0.06, s5 0.15, s6 0.36,
s7 0.89, s8 2.18, s9 5.56 GRAM/h). Remaining structural risk: mining
liability is open-ended while pool is 10% of profit, so withdrawal queue
length depends on continued profit (activations, servers, ad revenue
logged in admin). Watch liabilities-vs-pool alert in /101.
