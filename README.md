# CLUB360 | Madrid Tigers

**One Club. One Fan. One Experience.**

CLUB360 is a small CRM for Madrid Tigers, a fictional football club. It brings tickets, memberships, merchandise and stadium experiences into one profile per fan, so the club can see who its fans are and who to contact.

**Live site (no login):** https://club360-eight.vercel.app
**Video (3 minutes):** add the link here

All data is fictional and synthetic. No real person's data is used anywhere in this project.

## The business

Madrid Tigers is a football club in Madrid that is currently in the top three of the national league. Its biggest rival is the Barcelona Cats, who are first in the table at this point in the season. It also has a big historical rivalry with the Madrid Cows. Its fans are historically people from the city centre, especially the south of the centre. A CRM is important for a club like this because it keeps everything in one place, gives access to all the information, and makes it possible to quickly detect a problem or an opportunity.

## What you can do on the site

| Screen | What it answers |
| --- | --- |
| **Dashboard** | How many fans, customers and members do we have, how much revenue, and what happened recently? |
| **Fans** | Who is this person? Search by name, email or CRM ID, then open a profile with every purchase, booking and consent. |
| **Segments** | Which fans should we contact? Two saved audiences with live counts and a CSV export. |
| **Journey** | What happens to a fan after their first ticket? Entry rules, exclusions and a control group. |
| **Data Quality** | Can we trust the data? Six numbers, each with its denominator, plus the identity rules. |

## How one person is recognised across four systems (the identity rule in 5 lines)

1. Every person gets a CRM ID made by us (CRM-000001), never an email or a phone number.
2. Same email as someone we know: it is the same person. Next, a ticket ID on an experience booking, then an exact phone match when there is no email.
3. Same phone but a different email: link them and flag it for a human.
4. Same name and city only: never merge. Create a new person and send it to the review queue.
5. Original records are never changed. Every record gets a link saying how it was matched and how sure we are.

Full rules: [docs/identity-resolution-spec.md](docs/identity-resolution-spec.md)

### What the rules did (1,689 source records became 635 people)

| Rule | Records |
| --- | --- |
| 1. Same email | 916 |
| 2b. Ticket ID | 25 |
| 2. Same phone | 101 |
| 3. Same phone, different email (flagged) | 12 |
| 4 and 5. New person | 635 |

Decisions waiting for a human: 9 bridge cases, 21 name and city, 67 name only, 12 phone with a different email.

## The six data quality numbers

| Measure | Result |
| --- | --- |
| Contacts with a usable email | 505 of 635 (79.5%) |
| Contacts with marketing consent (email or SMS) | 451 of 635 (71.0%) |
| Duplicates merged, of those found | 0 of 42 (merging waits for a human) |
| Source records left unresolved | 97 of 1,689 (5.7%) |
| Contacts with no interaction in 24 months | 67 of 635 (10.6%) |
| Contacts reachable on no channel | 196 of 635 (30.9%) |

## Segments and journey

Segments are saved as rules in JSON, never as lists of people, so the count is always calculated live. Consent and a usable email are written inside the query and cannot be switched off.

| Audience | Rule | Size |
| --- | --- | --- |
| Lapsed Ticket Buyers | Bought a ticket for a match already played, and attended no match in the last 9 months | 95 fans |
| Engaged Fans Without Merchandise | Attended at least 3 matches in the last 6 months, and bought no merchandise in the last 12 months | 40 fans |

**Journey: First-Time Ticket Buyer.** Entry is exactly one completed ticket, bought in the last 60 days. Active members and fans without email consent are excluded. The first 10% of the remaining fans (rounded up) are held back as a control group. Today: 31 entered, 18 excluded, 2 in control, 11 receive the journey. No emails are sent from this CRM. The journey is defined, decided and recorded.

## What it deliberately cannot do

- A record with no email, no phone and no ticket ID, such as a till receipt with no loyalty card, cannot be linked safely. It becomes its own profile and is counted as unresolved. Those purchases are invisible to every segment. The fix is at the till: ask for an email.
- Merging is not automatic for uncertain cases. A wrong merge is worse than a duplicate.
- With only 2 fans in the journey control group, results could not be read as proof. A real club would enrol continuously.

## Built with

Next.js (TypeScript, Tailwind) for the screens, Supabase (Postgres) for the data, GitHub for the code and Vercel for hosting. The code was written with AI assistance. See the AI log for what worked and what had to be fixed.

## Where things are

| Folder | Contents |
| --- | --- |
| `app/` | The screens and the server routes |
| `components/` and `lib/` | Shared interface pieces, the cleaning rules (normalise), the matcher and the database queries |
| `supabase/` | `schema.sql` (tables), `views.sql` (calculated views, segments), `journey.sql` (journey rules), `tests.sql` (9 checks) |
| `data/` and `scripts/` | The synthetic data and the program that made it |
| `docs/` | The identity rules in one page |

## Setup (for a developer)

1. Create a Supabase project and run `supabase/schema.sql`, then `supabase/views.sql`, then `supabase/journey.sql`.
2. In Vercel, set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `ADMIN_TOKEN` as environment variables. The secret key is used only on the server and is never committed.
3. Open `/admin`, enter the admin token, load the synthetic data, then rebuild fan profiles.
4. In the Supabase SQL Editor, run `select * from enrol_first_ticket_buyers();`.
