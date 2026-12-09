# Idea backlog

Ranked by score. The nightly build takes the top `status: ready` idea.

Each entry:

```
## Title
- status: ready | built (slug) | parked
- who: the exact person and situation
- pain: in their words, with link
- evidence: links (several independent mentions preferred) and any payment signal
- competition: what exists and why this is still worth doing
- tool: inputs -> output, one page, no backend
- pro: one paid feature + price
- reach: where they are (communities, search terms)
- score: demand /5, payment /5, buildable in a night /5, reachable /5 = total /20
```

## What the first research round found (2026-12-09)

Generic, searchable micro-tools are already crowded in 2026. Seating chart generators, padel/pickleball round-robin generators, handmade/Etsy pricing calculators and Singapore housing calculators each have many free web tools, several of them clearly mass-produced the same way this repo works. A generic tool from us would rank behind them and get no search traffic.

So the scoring leans hard on **reach** (a community we can post into ourselves) and **a specific angle the generic tools miss** (local rules, a format nobody combines, or expertise the owner actually has). Search traffic is a bonus, not the plan.

---

## Social sports session settler (Singapore)
- status: ready
- who: hosts of paid social badminton, pickleball and padel sessions in Singapore who book courts, collect a per-head fee by PayNow, and chase no-shows over Telegram
- pain: hosts collect a fixed per-head fee by PayNow up front ([somo.social listing](https://somo.social/en/e/double-play-601)); groups split court and shuttle costs equally and charge no-shows ([Meetup SG listings](https://www.meetup.com/topics/badminton-in-singapore/sg/), [ladies group](https://www.meetup.com/ladies-badminton-higher-intermediate-advanced/)); "who has paid" is tracked by scrolling chat
- evidence: Reclub's May 2026 survey of 554 hosts/players says hidden fees are one of the things that upset hosts most ([Reclub research](https://labs.reclub.co/research/host-experience-2026-results)); a gov hackathon team counted 48k Facebook and 16k Telegram users looking for ad-hoc games ([hack.gov.sg](https://www.hack.gov.sg/2026/sportify/)); Reclub sells a $1.99–2.99/month supporter tier ([App Store](https://apps.apple.com/us/app/-/id1323924315)), so some hosts pay for tooling
- competition: Reclub and ShuttleMatch are full platforms that need everyone to install an app. Free PayNow QR generators exist ([eventnook](https://blog.eventnook.com/2026/08/14/free-singapore-paynow-qr-code-generator)) but don't split costs or track who paid. Nothing found that does cost split + per-person PayNow QR + paid checklist in one link with no app
- tool: court cost, hours, shuttles used, players (with no-show rule) -> per-head fee, a PayNow QR with amount and session reference, a copy-paste Telegram message, and a tap-to-mark "paid" list saved on the host's phone
- pro: saved groups and recurring weekly sessions with one-tap reminder messages for unpaid players, $3/month
- reach: SG badminton/pickleball Telegram groups, Meetup hosts, r/singapore, NUS hall and CCA sports groups; search "badminton court fee split", "paynow qr for group"
- score: demand 3, payment 3, buildable 4, reachable 5 = **15/20**
- risks: PayNow QR string must be checked by scanning with at least two bank apps before launch; never handle money, only generate the code

## NUS S/U decision helper
- status: built (nus-su-calculator)
- who: NUS undergrads deciding which courses to S/U right after results release
- pain: students try combinations by hand in GPA calculators; NUS's own advice describes doing exactly that ([NUS Provost blog](https://blog.nus.edu.sg/provost/2014/12))
- evidence: several generic NUS GPA calculators exist ([NUS official](https://inetapps.nus.edu.sg/capcalc/cap_calculator.aspx), [gpacalc](https://gpacalc-89z.pages.dev/schools/nus/), [smartcalculator.sg](https://www.smartcalculator.sg/education/gpa-calculator-nus)), which proves the search demand. None found that answers "given my grades and remaining S/U units, which ones should I S/U?"
- competition: generic GPA calculators; this one optimises the choice instead
- tool: past GPA and units, this semester's courses with grade and units, S/U units left -> the best combination to S/U and the resulting GPA, with honours-band thresholds from the [NUS grade legend](https://www.nus.edu.sg/registrar/docs/default-source/administrative-policies-procedures/transcript-information-grade-legend.pdf)
- pro: plan across all remaining semesters (target GPA, S/U budget), $2 one-off. Students rarely pay; treat this as a test of the whole loop, not a revenue bet
- reach: the owner is an NUS student and TA: r/nus, hall/CCA Telegram chats, NUS Confessions-style pages. Seasonal spike at results release (check the AY2026/27 Sem 1 release date before launching)
- score: demand 4, payment 1, buildable 5, reachable 5 = **15/20** (loop test)
- risks: eligibility rules differ by cohort and course; the tool must say it doesn't check eligibility and link the registrar page

## FPV drone flight time and sizing estimator
- status: ready
- who: people building their first FPV quad or long-range build who want to know flight time and current draw before buying parts
- pain: a builder asked for a free alternative to eCalc for rough sizing because they disliked paying a subscription ([IntoFPV](https://intofpv.com/archive/index.php/thread-27441.html)); recurring beginner threads asking how to estimate flight time ([IntoFPV](https://intofpv.com/archive/index.php/thread-25549.html), [r/fpv](https://redlib.ssps.io/r/fpv/comments/1cdktl0/flight_time_calculation))
- evidence: people pay for eCalc's full version and recommend paying for it ([eCalc testimonials](https://ecalc.ch/testimonials.htm)); the demo is restricted ([xcopterCalc](https://ecalc.ch/xcoptercalc.php))
- competition: eCalc is the reference and much more complete. The angle is a free, transparent estimate that shows its formula (all-up weight, battery Wh, motor g/W from the manufacturer's thrust table) for beginners, not a replacement for eCalc
- tool: battery cells/mAh/weight, frame+parts weight, motor g/W at hover (from thrust table), flying style -> hover current, estimated flight time range, thrust-to-weight, and a warning when the setup is underpowered
- pro: save and compare builds side by side, $3/month or $9 one-off
- reach: r/fpv, r/Multicopter, IntoFPV, RCGroups; the owner's robotics background gives credibility in replies
- score: demand 4, payment 3, buildable 4, reachable 3 = **14/20**
- risks: accuracy. Show ranges, state assumptions, cite the formula source

## Parked

- **Classroom seating chart with keep-apart rules**: at least eight free tools already do exactly this ([albert.io](https://www.albert.io/blog/seating-chart-generator/), [coddy.tech](https://coddy.tech/tools/group-generator/seating-chart-maker), and others). Parked.
- **Pickleball/padel round-robin and Americano generators**: many free web tools and apps ([visu.network](https://visu.network/tools/padel-americano-generator/), [bracketmaker](https://bracketmaker.app/?p=146), Reclub's built-in generator). Could become a v2 feature of the session settler instead.
- **Handmade/Etsy product pricing calculator**: strong payment signal (dozens of $2–18 spreadsheets on Etsy) but Craftybase gives away polished free calculators for every craft ([candle](https://craftybase.com/candle-cost-calculator), [soap](https://craftybase.com/soap-making-cost-calculator)). Parked.
- **Singapore HDB/CPF affordability calculators**: official CPF/HDB tools plus 99.co, homy.sg, smartcalculator.sg. Parked.
- **Tutor lesson and payment tracker**: needs accounts and sync to be useful; many apps already ([TutorTally](https://apps.apple.com/us/app/id6756996116), [Lesson On](https://www.producthunt.com/p/lesson-on/lesson-on)). Parked until a no-backend angle appears.
