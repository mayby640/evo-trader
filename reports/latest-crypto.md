# تقرير الكريبتو (بينانس) — 2026-11-28

> تداول تجريبي بأموال افتراضية فقط. ليست توصية مالية.

## النتائج حسب الفريم

| الفريم | الرصيد | صفقات اليوم (ربح/خسارة) | صافي اليوم | الإجمالي (ربح/خسارة) | نسبة النجاح | الصافي الكلي | مفتوحة |
|---|---|---|---|---|---|---|---|
| 5m | 1000.00$ | 0 (0/0) | +0.00$ | 0 (0/0) | 0% | +0.00$ | 0 |
| 15m | 1000.00$ | 0 (0/0) | +0.00$ | 0 (0/0) | 0% | +0.00$ | 0 |
| 1h | 1000.00$ | 0 (0/0) | +0.00$ | 0 (0/0) | 0% | +0.00$ | 0 |
| 4h | 1000.00$ | 0 (0/0) | +0.00$ | 0 (0/0) | 0% | +0.00$ | 0 |
| 1d | 1000.00$ | 0 (0/0) | +0.00$ | 0 (0/0) | 0% | +0.00$ | 0 |

مجموع الأرصدة: **5000.00$** من أصل 5000$ (5 فريم × 1000$)

## بطل كل فريم

- **5m**: g-14d5f7 (أدوات: اتجاه EMA + MACD + الأخبار + حجم التداول OBV — وقف 2.0×ATR / هدف 3.0×ATR / حجم 10%)
- **15m**: g-7015b5 (أدوات: ADX + اتجاه EMA + RSI — وقف 2.0×ATR / هدف 3.0×ATR / حجم 10%)
- **1h**: g-31849d (أدوات: بولنجر + RSI + ستوكاستيك — وقف 1.5×ATR / هدف 2.0×ATR / حجم 8%)
- **4h**: g-5a8e72 (أدوات: بولنجر + MACD + الأخبار + الزخم ROC + ستوكاستيك — وقف 1.4×ATR / هدف 1.7×ATR / حجم 9%)
- **1d**: g-ec2cff (أدوات: ADX + اتجاه EMA + الزخم ROC + RSI — وقف 2.5×ATR / هدف 5.0×ATR / حجم 12%)

## سباق الاستراتيجيات (حسابات ظل افتراضية)

| الجينوم | الفريم | الجيل | المصدر | الأدوات | صفقات | نسبة النجاح | الصافي |
|---|---|---|---|---|---|---|---|
| g-ec2cff | 1d | 0 | seed | adx,ema_trend,roc,rsi | 0 | 0% | +0.00$ |
| g-31849d | 1h | 0 | seed | bollinger,rsi,stoch | 0 | 0% | +0.00$ |
| g-14d5f7 | 5m | 0 | seed | ema_trend,macd,news,obv | 0 | 0% | +0.00$ |
| g-cc616f | 1h | 0 | random | bollinger,ema_trend,roc,rsi | 0 | 0% | +0.00$ |
| g-77957c | 1h | 0 | random | bollinger,ema_trend,news,obv,rsi,stoch | 0 | 0% | +0.00$ |
| g-5a8e72 | 4h | 0 | random | bollinger,macd,news,roc,stoch | 0 | 0% | +0.00$ |
| g-406b0d | 4h | 0 | random | adx,ema_trend,rsi | 0 | 0% | +0.00$ |
| g-75fc68 | 1d | 0 | random | adx,bollinger,ema_trend,obv,roc,rsi,stoch | 0 | 0% | +0.00$ |
| g-ede103 | 1d | 0 | random | adx,ema_trend,macd,news,roc | 0 | 0% | +0.00$ |
| g-79e862 | 1d | 0 | random | adx,bollinger,macd,news,rsi,stoch | 0 | 0% | +0.00$ |
| g-d40e4e | 4h | 0 | random | adx,ema_trend,news,rsi | 0 | 0% | +0.00$ |
| g-9aa0e1 | 1d | 0 | random | adx,ema_trend,macd,news | 0 | 0% | +0.00$ |
| g-7015b5 | 15m | 0 | llm | adx,ema_trend,rsi | 0 | 0% | +0.00$ |
| g-c7c73e | 1h | 0 | llm | adx,ema_trend,macd | 0 | 0% | +0.00$ |

## ماذا تعلّم النظام اليوم

مفيش تغيير قابل للقياس النهارده: كل الفريمات من 5m لحد 1d سجلت صفر صفقات، والرصيد فضل 1000 من غير مكسب أو خسارة. كل الجينومات لسه جيل أول وبلا صفقات أو fitness، فمش ممكن نعرف إذا كانت التركيبات أو الفريمات نافعة. العناوين متباينة وفيها هبوط للبيتكوين وإشارات متعارضة، لكن مفيش دليل كافي لاستخلاص أثرها على الأداء. المطلوب دلوقتي جمع نتائج فعلية قبل الحكم أو زيادة المخاطرة.

## رأيي وخطتي بكرة

رأيي بصراحة يا صاحب النظام إن نتائج كل الفريمات غير حاسمة؛ مفيش صفقات على أي واحد منها، فده مش نجاح ولا خسارة. بكرة هجرّب جينومات أبسط على 15m و1h مع فلتر اتجاه وزخم، وأراقب هل بتنتج فرص قابلة للتقييم بدل ما أستنتج من بيانات صفرية. هحافظ على حجم صغير لحد ما يتوفر سجل صفقات كفاية.

## التعديلات خلال آخر 24 ساعة وأسبابها

- نموذج الذكاء الاصطناعي أضاف استراتيجيات: g-7015b5,g-c7c73e

## عناوين الأخبار المستخدمة

- Here’s what happened in crypto today
- Franklin Templeton makes room for HYPE in crypto index ETF
- Bitcoin whales pile into BTC despite shrinking profit cushion
- China sets March 2027 rollout for blockchain identity regulations
- Bitcoin price drops below $59K as Anthropic joins tech stock rebound
- What was Coinbase worth while Nasdaq was closed?
- Binance to launch tokenized IPO program after regulatory approval: Yi He
- Brazil’s stock exchange pushes stablecoin launch back to 2027
