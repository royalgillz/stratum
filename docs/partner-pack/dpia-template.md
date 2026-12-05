# Data protection impact assessment: template

For a partner deciding whether to offer STRATUM at a site. Fill in every **[bracket]**. The risk register below is
pre-filled with the risks we know of; add your own, and change the ratings to fit your site. Your data-protection
officer reviews the result before anyone uses STRATUM with residents.

This template is written in our own words. The ICRC's *Handbook on Data Protection in Humanitarian Action* (third
edition, 2024) has its own DPIA template in its Appendix 1
([open-access text](https://www.cambridge.org/core/services/aop-cambridge-core/content/view/025CE3DFD1FAD908DD1412C20E49F955/9781009414623AR.pdf/Handbook_on_Data_Protection_in_Humanitarian_Action.pdf));
its licence (CC BY-NC-ND 4.0) does not allow adapted copies, so read it alongside this one rather than in its place.

## 1. The activity

| | |
| --- | --- |
| Organisation and contact | [name; who is responsible; how to reach them] |
| Site | [where; how many people; for how long] |
| Why STRATUM | [what problem at this site; what people do today without it] |
| Who will use it | [residents, staff; how many phones; one board laptop?] |
| Start and planned end | [dates] |
| Where the app is served from | [your own server (recommended: host-it-yourself.md), or the project's public site] |

## 2. The data

Start from the [data-flow statement](data-flow.md) and the [retention table](retention.md), then add what is local:

- [Who holds the site code; how it is handed out; when it is replaced]
- [The place names you will use; check they name no person or group]
- [Who may save CSV files from the board; where they are kept; for how long; who sees them]
- [The board laptop: who has it, where it is kept, who can unlock it]

## 3. Who was consulted

| Group | How, when | What they said |
| --- | --- | --- |
| Site staff who will run the board | | |
| Residents, including women, older people, people with disabilities, and parents of young children | | |
| People who will not or cannot use a phone | | |
| Your data-protection officer | | |
| [Others: local partners, security staff] | | |

## 4. Necessity and proportionality

- Could the same need be met with less data, or none (a paper list at the desk, people asking in person)?
- Is the board needed, or are family messages alone enough at this site?
- Will people who do not use STRATUM get the same help, in person, as before?
- Is the lawful basis settled? See [lawful-basis notes](lawful-basis.md).

## 5. Risk register

Likelihood and severity: low, medium or high, for this site. "Remaining" is the risk after the measures.

| # | Risk | Who is harmed | Likelihood | Severity | Measures | Owner | Remaining |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Owning STRATUM marks a person: its icon, its offline copy or browser history is found on a phone at a checkpoint | The person, their family | | | Ask before setup whether owning the app is safe here ([do-no-harm checklist](do-no-harm.md)); show how to remove it fully | | |
| 2 | A phone with the family words in its browser storage is taken: someone can read the family's recorded messages and send as the family | The family | | | Remove everything before a phone may be taken; a new family if one is taken ([incident procedure](incident-procedure.md)) | | |
| 3 | The board laptop is taken at a checkpoint or stolen: an open board page shows what it heard and the site code; CSV files on its disk show places, requests and times | Residents, staff | | | Close the board when nobody is watching it; keep no CSV on the laptop; lock the laptop; replace the site code | | |
| 4 | The site code leaks: whoever has it reads the requests sent to staff and can send false ones | Residents, staff | | | Hand the code out in person; replace it when it may have leaked; staff check a request in person before acting on it | | |
| 5 | A false request sent to staff (anyone with the site code can send one) | Staff, the person named by the place | | | Check in person; never act on a request alone where acting could harm someone | | |
| 6 | Place names, totals per place and CSV files show where a group shelters or where someone is sick | Groups at risk | | | Neutral place names; CSV files kept short and few | | |
| 7 | Sending is heard: people nearby know someone sent, and a few microphones could locate the sender | The sender | | | Tell people; Pass on stays off unless chosen | | |
| 8 | Paper with the six family words or the site code is found on a person | The family, residents | | | Advise where to keep paper, and to destroy it once remembered | | |
| 9 | A CSV file is lost, shared or kept too long | Residents | | | Retention periods filled in ([retention table](retention.md)); a named person deletes them | | |
| 10 | The server's access logs show which internet addresses loaded the app, and when | Residents | | | Host it yourself, with short logs or none | | |
| 11 | People rely on STRATUM for medical equipment or life-safety decisions | Anyone | | | Say plainly it is not for that; keep every existing way to ask for help | | |
| 12 | A child's health request is sent and kept | Children | | | Adults set up the app; children are not offered it directly | | |
| 13 | Some people are left out: no phone, cannot hear the sound, cannot read | Those people | | | Staff keep taking requests in person; the board is never the only way | | |
| 14 | A harm happens and nobody hears of it | Anyone | | | A [harm-report procedure](harm-report.md) with a named person, on paper as well as in person | | |
| [15] | [Your own] | | | | | | |

## 6. Decision

| | |
| --- | --- |
| Data-protection officer's review | [name, date, comments] |
| Decision | [go / go with the changes listed / do not go] |
| Measures to put in place first, with owners and dates | [list] |

Where the foreseeable risks and harms outweigh the intended benefits, change the plan or do not go ahead.

## 7. When to review this assessment

- Before any new STRATUM feature is used at the site, in particular a microphone that keeps listening with the screen
  off (planned, not built): it changes what a phone does in a pocket.
- When the site, the security situation or who holds the site code changes.
- After any incident.
- In any case, every [3] months while STRATUM is in use.
