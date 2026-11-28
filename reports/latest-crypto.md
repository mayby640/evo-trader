# تقرير الكريبتو (بينانس) — 2026-11-28

> تداول تجريبي بأموال افتراضية فقط. ليست توصية مالية.

## النتائج حسب الفريم

| الفريم | الرصيد | صفقات اليوم (ربح/خسارة) | صافي اليوم | الإجمالي (ربح/خسارة) | نسبة النجاح | الصافي الكلي | مفتوحة |
|---|---|---|---|---|---|---|---|
| 5m | 1000.00$ | 0 (0/0) | +0.00$ | 0 (0/0) | 0% | +0.00$ | 1 |
| 15m | 1000.00$ | 0 (0/0) | +0.00$ | 0 (0/0) | 0% | +0.00$ | 4 |
| 1h | 1000.00$ | 0 (0/0) | +0.00$ | 0 (0/0) | 0% | +0.00$ | 0 |
| 4h | 1000.00$ | 0 (0/0) | +0.00$ | 0 (0/0) | 0% | +0.00$ | 0 |
| 1d | 1000.00$ | 0 (0/0) | +0.00$ | 0 (0/0) | 0% | +0.00$ | 4 |

مجموع الأرصدة: **5000.00$** من أصل 5000$ (5 فريم × 1000$)

## بطل كل فريم

- **5m**: g-14d5f7 (أدوات: اتجاه EMA + MACD + الأخبار + حجم التداول OBV — وقف 2.0×ATR / هدف 3.0×ATR / حجم 10%)
- **15m**: g-ec2cff (أدوات: ADX + اتجاه EMA + الزخم ROC + RSI — وقف 2.5×ATR / هدف 5.0×ATR / حجم 12%)
- **1h**: g-31849d (أدوات: بولنجر + RSI + ستوكاستيك — وقف 1.5×ATR / هدف 2.0×ATR / حجم 8%)
- **4h**: g-deb428 (أدوات: ADX + بولنجر + اتجاه EMA + حجم التداول OBV + الزخم ROC — وقف 1.8×ATR / هدف 4.2×ATR / حجم 9%)
- **1d**: g-ec2cff (أدوات: ADX + اتجاه EMA + الزخم ROC + RSI — وقف 2.5×ATR / هدف 5.0×ATR / حجم 12%)

## سباق الاستراتيجيات (حسابات ظل افتراضية)

| الجينوم | الفريم | الجيل | المصدر | الأدوات | صفقات | نسبة النجاح | الصافي |
|---|---|---|---|---|---|---|---|
| g-ec2cff | 1d | 0 | seed | adx,ema_trend,roc,rsi | 0 | 0% | +0.00$ |
| g-31849d | 1h | 0 | seed | bollinger,rsi,stoch | 0 | 0% | +0.00$ |
| g-14d5f7 | 5m | 0 | seed | ema_trend,macd,news,obv | 0 | 0% | +0.00$ |
| g-cc616f | 1h | 0 | random | bollinger,ema_trend,roc,rsi | 0 | 0% | +0.00$ |
| g-425c2c | 5m | 1 | mutation | ema_trend,macd,news,obv | 0 | 0% | +0.00$ |
| g-bf8c83 | 5m | 1 | mutation | ema_trend,macd,news,obv | 0 | 0% | +0.00$ |
| g-e9ed13 | 1h | 1 | mutation | bollinger,ema_trend,roc,rsi | 0 | 0% | +0.00$ |
| g-3eca87 | 1h | 1 | mutation | bollinger,news,rsi,stoch | 0 | 0% | +0.00$ |
| g-133bfb | 1h | 1 | mutation | bollinger,rsi,stoch | 0 | 0% | +0.00$ |
| g-cd094f | 1h | 1 | mutation | bollinger,ema_trend,rsi | 0 | 0% | +0.00$ |
| g-8c131a | 1d | 0 | random | adx,ema_trend,rsi,stoch | 0 | 0% | +0.00$ |
| g-deb428 | 4h | 0 | random | adx,bollinger,ema_trend,obv,roc | 0 | 0% | +0.00$ |
| g-c5d1fc | 1h | 0 | llm | adx,ema_trend,rsi | 0 | 0% | +0.00$ |
| g-b481c5 | 1h | 0 | llm | ema_trend,macd,roc | 0 | 0% | +0.00$ |
| g-054770 | 4h | 0 | llm | adx,bollinger,ema_trend,obv | 0 | 0% | +0.00$ |

## ماذا تعلّم النظام اليوم

النهارده مفيش صفقات مقفولة على أي إطار زمني، فالرصيد وـPNL والـwin rate ما اتغيروش، ومفيش دليل لسه إن جينوم أحسن من التاني. فيه مراكز مفتوحة: واحدة على 5m، وأربع على 15m، وأربع على 1d؛ لازم نتابع نتيجتها قبل ما نحكم على الأداء. كمان فيه تكرار واضح لجينومات 5m و1h بأدوات متقاربة، فالتنويع المحدود يخلي المقارنة أصعب. العناوين فيها هبوط للبيتكوين تحت 59 ألف رغم تجميع الحيتان، وده بيأكد إن الاتجاه مش محسوم ومفيش سبب كافي لزيادة المخاطرة.

## رأيي وخطتي بكرة

رأيي لصاحب النظام: نتائج كل الفريمات لسه غير قابلة للتقييم لأن مفيش صفقات مقفولة، ووجود مراكز مفتوحة مش مكسب محقق؛ خصوصًا 15m و1d بسبب عدد المراكز المفتوحة. بكرة هجرّب جينومين على 1h يجمعوا فلتر اتجاه مع زخم، وجينوم 4h يضيف الحجم، عشان نقارنهم على بيانات جديدة من غير ما نزعم أفضلية مسبقة. هخلي حجم المراكز صغير وأراقب الإغلاقات قبل أي تعديل مبني على الربح أو الخسارة.

## التعديلات خلال آخر 24 ساعة وأسبابها

- نموذج الذكاء الاصطناعي أضاف استراتيجيات: g-7015b5,g-c7c73e
- نموذج الذكاء الاصطناعي أضاف استراتيجيات: g-06a43e,g-a6493a,g-ba7958
- انتقاء جيني: البطل g-ec2cff بأدوات (adx,ema_trend,roc,rsi). أُقصي: g-77957c,g-5a8e72,g-406b0d,g-75fc68,g-ede103,g-79e862,g-d40e4e,g-9aa0e1,g-7015b5,g-c7c73e,g-06a43e.
  - ولد g-425c2c من g-14d5f7 (macd.fast,entry_min)
  - ولد g-bf8c83 من g-14d5f7 (macd.slow,size_pct,max_hold)
  - ولد g-e9ed13 من g-cc616f (roc.period,target_atr)
  - ولد g-3eca87 من g-31849d (+news)
  - ولد g-133bfb من g-31849d (stoch.k)
  - ولد g-cd094f من g-cc616f (-roc,entry_min,max_hold)
- نموذج الذكاء الاصطناعي أضاف استراتيجيات: g-c5d1fc,g-b481c5,g-054770

## عناوين الأخبار المستخدمة

- Here’s what happened in crypto today
- Justin Sun calls for Trump family-linked WLFI token to be delisted
- ASEAN+3 agrees on initiative to explore crypto payments cooperation
- Binance plans Asia hub in Bhutan, receives preliminary approval
- Franklin Templeton makes room for HYPE in crypto index ETF
- Bitcoin whales pile into BTC despite shrinking profit cushion
- China sets March 2027 rollout for blockchain identity regulations
- Bitcoin price drops below $59K as Anthropic joins tech stock rebound
