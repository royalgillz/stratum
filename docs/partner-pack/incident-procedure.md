# Incident procedure: template

What to do when information from STRATUM is, or may be, exposed, or when STRATUM puts someone at risk. Five steps:
notify, classify, treat, close, log. Fill in every **[bracket]** before STRATUM is offered at a site.

## 1. Notify

- Whoever notices tells **[incident lead, and a deputy]** at once, in person or by **[channel]**.
- The lead tells **[manager, data-protection officer]** within **[24 hours]**, and decides who else must be told: the
  people affected, where it is safe; a regulator, where the law requires it within its deadline; the STRATUM project,
  if the app itself is at fault.

## 2. Classify

| Level | Means | Example |
| --- | --- | --- |
| High | Someone may be harmed, or health or location data reached someone who should not have it | The board laptop taken with CSV files on it; a person approached after being heard sending |
| Medium | Data exposed, no sign yet of harm | The site code given to the wrong person; a CSV file sent to the wrong address |
| Low | A near miss, nothing exposed | A board left open, noticed before anyone else saw it |

## 3. Treat

Stop it getting worse first, then repair. The playbooks below cover what we know of.

**The site code leaked, or someone who held it should no longer have it.**
1. On the board, choose **Use another site code**, then create a new one.
2. Hand the new code in person to each phone at the site; each phone joins the new code.
3. Tell staff: the board no longer shows requests sent under the old code. Anyone who holds the old code can still
   send under it, but nobody reads them.
4. Destroy paper copies of the old code.

**A phone with a family's words was taken, or the words were seen.**
1. The family creates a new family on another phone (Create a family) and shares the new words in person.
2. Everyone in the family leaves the old one (Leave family) and joins the new one.
3. Whoever has the old words can read that family's recorded old messages and send as it until the family has moved.

**The board laptop was taken or lost.**
1. Replace the site code (above). The board keeps nothing in the browser's storage, but an open board page shows what
   it heard and the code.
2. List the CSV files that were on it, and what they held (places, requests, times, sender numbers).
3. Treat those as exposed: classify as High if they held health requests or named places where groups shelter.

**A CSV file was lost, shared or kept too long.**
1. Find and delete every copy you can reach.
2. Note what it held and who could be affected.
3. Check the [retention table](retention.md) periods are being followed.

**A false request was acted on.**
1. Check in person with the place it named.
2. Replace the site code if it may have leaked.
3. Remind staff to check in person before acting where acting could harm someone.

**Someone was singled out for having the app, or approached after being heard sending.**
1. Help the person first.
2. Review the [do-no-harm checklist](do-no-harm.md): pause STRATUM at the site if the risk is not under control.

**A security problem in the app.** Report it to the STRATUM project through
[GitHub private reporting](https://github.com/royalgillz/stratum/security/advisories/new), with no names.

## 4. Close

The lead closes the incident when the harm is contained, the people affected have been told where that is safe and
wanted, and the lesson is acted on (the DPIA reviewed, the checklist changed, the project told).

## 5. Log

One row per incident. Kept for **[period]** by **[who]**.

| Date found | What happened (no names) | Level | Who was told, when | Action | Closed on | Lesson |
| --- | --- | --- | --- | --- | --- | --- |
| | | | | | | |
