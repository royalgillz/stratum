# Partner pack

For an organisation (an NGO, a shelter operator, a local authority) deciding whether to offer STRATUM at a site, and
for its data-protection officer. Templates, written before any partner has used STRATUM: fill them in for your site,
and have your data-protection officer review them. Nothing here is legal advice.

| File | What it is for |
| --- | --- |
| [data-flow.md](data-flow.md) | Who is responsible for what, and what each part (phone, staff board, trainer demo, server) takes in, keeps and gives out |
| [retention.md](retention.md) | What is kept, where and for how long; the phone's table is generated from the app's own registry |
| [dpia-template.md](dpia-template.md) | A data protection impact assessment, with the risks we know of filled in |
| [lawful-basis.md](lawful-basis.md) | Notes on the lawful basis for the partner's processing, with sources |
| [do-no-harm.md](do-no-harm.md) | A checklist before, during and after use |
| [notice-template.md](notice-template.md) | A notice for residents, naming the partner as responsible, with a short version for a poster |
| [harm-report.md](harm-report.md) | How residents and staff report a harm, and who answers |
| [incident-procedure.md](incident-procedure.md) | What to do when data is exposed or someone is at risk: notify, classify, treat, close, log |
| [host-it-yourself.md](host-it-yourself.md) | Serving the release zip from your own server (it is also the zip's README) |
| `guide/<language>/` | The picture guide for residents, made at each release by `node src/guide.mjs` (English until reviewed translations exist) |

Also read: the [threat model](../threat-model.md) (who could attack what, and what STRATUM does not protect), the
[privacy notice](../privacy.md), the [known limits](../limits.md) and [shelter mode](../shelter-mode.md).

## A suggested order

1. Read the data-flow statement and the threat model; go through the do-no-harm checklist with site staff.
2. Do the DPIA, with the lawful-basis notes, and have it reviewed.
3. Fill in the retention periods, the notice, the harm-report procedure and the incident procedure.
4. Host the release zip yourself.
5. Train staff with the trainer demo (`/src/board/trainer.html`, about 10 minutes) and residents with the picture
   guide.

## Who maintains STRATUM

STRATUM is an open-source project maintained by its author. A security fix reaches phones as a new release: if you
host the app yourself, upload the new release; a phone switches to it only when its user taps Update, or once every
STRATUM tab has closed. No support period is promised yet: ask before a pilot. Report a security problem through
[GitHub private reporting](https://github.com/royalgillz/stratum/security/advisories/new).

## Children

Adults set up the app. Children are not offered it directly: their requests, about health especially, are better made
by an adult or in person.
