# Nutrition v2 — implementation foundation
Approved goals: 150g protein, 2250 kcal (2100–2400), 70g fat (85 max), 15g saturated fat max, 35g fiber, 255g carbs.
Versions are effective by Santiago calendar date, prospectively starting the next day. No historical backfill. Store immutable versions and use the version effective on the meal date. A correction must never use current goals for a historical day. Missing values remain absent. Day closure must be explicit; provisional data excluded from final rolling balance.
This first commit adds pure calculations and unit tests only. Integration with Firestore, UI, bot, billing, explicit closure and deployment remains outstanding. No production behavior changes.
