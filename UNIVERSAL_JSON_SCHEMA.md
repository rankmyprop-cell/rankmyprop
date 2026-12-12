# RankMyProp Universal JSON Schema & Mapping Reference

**Schema Version:** `1.0.0`  
**Implementation:** `public/universal-firm-json.js`

---

## 1. JSON-to-Database Field Mapping

| Universal JSON Path | RankMyProp Firestore / Public Field(s) |
|---|---|
| `firm_info.firm_name`, `slug`, `logo`, `website`, `buy_link` | `name`, `slug`, `logo`, `website`, `buyLink` |
| `firm_info.headquarters`, `founded_year`, `ceo` | `metaHeadquarters`, `country`, `metaFounded`, `metaCeo`, `firmDetails[]` |
| `firm_info.available_platforms`, `supported_instruments`, `payment_methods`, `restricted_countries` | `platforms[]`, `markets[]`, `metaMarkets[]`, `paymentMethods[]`, `restrictedCountries[]` |
| `firm_info.general_description`, `overview_title`, `overview_short`, `overview_long`, `why_choose`, `pros`, `cons` | `bio`, `overviewTitle`, `overviewShort`, `overviewLong`, `whyChoose[]`, `prosCons.{pros,cons}` |
| `challenges[]` | `evaluationPrograms[]` (preserving all extended properties) + `challengesPanelData.programs[]` + `challengesPanelData.universalChallenges[]` |
| `challenge_stats[]` | `challengesPanelData.stats[]` |
| `rules.trading_rules` | `rulesPanelData.sections.trading`, `tradingConditions[]`, `cardMetrics.{newsTrading,eaAllowed}`, `rulesPanelData.universalRules.trading_rules` |
| `rules.drawdown_rules` | `rulesPanelData.sections.drawdown`, `tradingConditions[]`, `rulesPanelData.universalRules.drawdown_rules` |
| `rules.payout_rules` | `rulesPanelData.sections.payout`, `tradingConditions[]`, `cardMetrics.payoutCycle`, `rulesPanelData.universalRules.payout_rules` |
| `rules.additional_rules` | `rulesPanelData.sections.additional`, `restrictedCountries[]`, `rulesPanelData.universalRules.additional_rules` |
| `custom_rules[]` | `rulesPanelData.sections.custom`, `rulesPanelData.customRules[]`, `universalJson.custom_rules[]` |
| `unknown_fields`, `source_verification` | `universalJson.unknown_fields`, `universalJson.source_verification` (never discarded) |

---

## 2. Sample Option 1: Challenge JSON

```json
{
  "schema_version": "1.0.0",
  "mode": "challenges",
  "challenges": [
    {
      "challenge_name": "2-Step Standard",
      "challenge_type": "2-Step Evaluation",
      "phases": 2,
      "account_sizes": ["$10,000", "$25,000", "$50,000", "$100,000"],
      "account_price": { "$10,000": "$69", "$100,000": "$499" },
      "profit_target": "8% Phase 1 / 5% Phase 2",
      "daily_loss_limit": "5% based on previous day EOD balance or equity (whichever is higher)",
      "maximum_loss_limit": "10% static from initial balance",
      "drawdown_type": "Static",
      "drawdown_calculation": "Daily: higher of EOD balance/equity; Max: static initial balance",
      "minimum_trading_days": 4,
      "maximum_trading_days": null,
      "minimum_profitable_days": 0,
      "maximum_trading_period": "Unlimited",
      "leverage": "Up to 1:100",
      "profit_split": "80% (scalable to 90%)",
      "scaling_plan": "25% capital increase every 3 months with 10% net profit",
      "challenge_reset_options": "10% discount reset available",
      "free_retry_conditions": null,
      "features": ["Unlimited trading period", "Static max drawdown"],
      "phase1": "8%",
      "phase2": "5%",
      "allocation": "$100,000"
    }
  ],
  "challenge_stats": [
    { "label": "Max Allocation", "value": "$400,000" },
    { "label": "First Payout", "value": "14 Days" }
  ]
}
```

---

## 3. Sample Option 2: Rules JSON

```json
{
  "schema_version": "1.0.0",
  "mode": "rules",
  "rules": {
    "trading_rules": {
      "news_trading": "Allowed during evaluation; restricted 2 minutes before/after high-impact news on funded accounts",
      "weekend_holding": "Allowed on Swing accounts; must close before Friday market close on Standard",
      "overnight_holding": "Allowed",
      "expert_advisors": "Allowed if non-HFT and unique to the trader",
      "copy_trading": "Allowed between own accounts only",
      "hedging": "Allowed within single account; prohibited across multiple accounts",
      "martingale": "Allowed with strict daily drawdown compliance",
      "grid_trading": "Allowed",
      "high_frequency_trading": "Prohibited",
      "arbitrage": "Prohibited (latency and reverse arbitrage banned)",
      "latency_trading": "Prohibited",
      "vpn_vps_restrictions": "Dedicated personal VPS allowed; shared commercial signals banned",
      "ip_restrictions": "Consistent region required; sudden country jumps flagged",
      "lot_size_restrictions": null,
      "maximum_open_positions": null,
      "maximum_risk_per_trade": "No hard cap, recommended <= 2%",
      "consistency_rules": "None on 2-Step; 30% best-day rule on Instant Funding",
      "best_day_rules": "30% max single-day share on Instant accounts",
      "minimum_trade_duration": "No minimum duration",
      "prohibited_strategies": ["Latency arbitrage", "Account management services", "Tick scalping"]
    },
    "drawdown_rules": {
      "daily_drawdown_percentage": "5%",
      "maximum_drawdown_percentage": "10%",
      "static_drawdown": "10% static max drawdown on 2-Step",
      "trailing_drawdown": "6% EOD trailing on 1-Step",
      "balance_based_drawdown": "Yes (max drawdown)",
      "equity_based_drawdown": "Yes (intraday floating PnL counts toward daily limit)",
      "initial_balance_calculation": "10% below starting account balance",
      "high_water_mark": "Used on 1-Step EOD trailing until breakeven lock",
      "daily_reset_time": "00:00",
      "time_zone": "UTC+2 / Server Time (EET)",
      "floating_loss_treatment": "Included in real-time equity check for daily breach",
      "breach_conditions": ["Equity drops below daily loss level", "Equity drops below max loss level"],
      "drawdown_examples": ["$100k account starting day at $102k: daily limit is $96,900 (5% below $102k)"]
    },
    "payout_rules": {
      "first_payout_eligibility": "14 calendar days after first funded trade",
      "payout_frequency": "Bi-weekly (every 14 days)",
      "minimum_payout_amount": "$50",
      "maximum_payout_amount": null,
      "profit_split": "80% standard, 90% after scaling",
      "withdrawal_methods": ["Rise", "Crypto (USDT TRC20/ERC20)", "Bank Wire"],
      "payout_processing_time": "24–48 business hours",
      "payout_consistency": "No consistency rule on 2-Step",
      "minimum_profitable_days": "None",
      "payout_caps": null,
      "kyc_requirements": "Government ID + proof of address before first withdrawal",
      "payout_denial_conditions": ["Prohibited strategy detected", "Third-party account sharing"],
      "first_payout_restrictions": "100% challenge fee refunded with first payout"
    },
    "additional_rules": {
      "dormancy_policy": "Account closed after 30 consecutive days with no trades",
      "inactivity_period": "30 days",
      "account_termination": "Immediate on hard breach",
      "refund_conditions": "Full fee refund on first funded payout; no refund after first trade on failed challenge",
      "restricted_countries": ["OFAC sanctioned jurisdictions"],
      "kyc_policy": "Required prior to funded contract & first payout",
      "multiple_account_policy": "Up to $400,000 total active allocation",
      "ip_device_policy": "Single household/trader device consistency",
      "account_merging": "Allowed up to $400,000 for identical account models",
      "breach_consequences": ["Account termination", "Forfeiture of open profits"],
      "special_conditions": []
    }
  },
  "custom_rules": [
    {
      "category": "News Window",
      "title": "2-Minute News Buffer on Funded Accounts",
      "description": "Opening or closing trades within 2 minutes before or after red-folder news is prohibited on funded accounts.",
      "applies_to": "Funded accounts only",
      "exact_quote": "No executions 120s before or after high-impact releases.",
      "source_ref": "Rulebook PDF p. 7",
      "needs_verification": false
    }
  ]
}
```

---

## 4. Sample Option 3: All-in-One JSON

Combines `firm_info` + `challenges` + `challenge_stats` + `rules` + `custom_rules` + `source_verification` in a single payload with `"mode": "all_in_one"`.
