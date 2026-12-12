# CLUB360 Identity Resolution: the one-page spec

## Principles (say these first in the video)
1. **The CRM ID is minted by us** (`CRM-000001`). Never an email, phone or source ID.
2. **Source records are never edited or deleted.** The matcher only adds a link.
3. **Every source record gets exactly one link** saying how it was matched and how confident we are.
4. **Never merge on a similar name alone.**
5. **Repeatable:** a record that already has a link is skipped, so running the matcher twice changes nothing.

## Step 0: Normalise (src/lib/normalise.ts)
- Email: trim spaces, lowercase. Broken emails become empty (never guessed). Gmail dots and +tags are NOT stripped.
- Phone: digits only, one format `+34XXXXXXXXX`. Unreadable numbers become empty.
- Name and city (for matching only): lowercase, no accents, single spaces. The original is kept for display.

## The rules, checked in this order (first hit wins)

| # | Condition | Action | Method | Confidence |
|---|-----------|--------|--------|-----------|
| 1 | Email equals an email already linked to a person | Auto-match | `email_exact` | 1.00 |
| 2b | Experience whose ticket ID is a known ticket | Auto-match | `ticket_id` | 0.95 |
| 2 | Phone matches exactly one person and the record has no email (or the person has none) | Auto-match | `phone_exact` | 0.90 |
| 3 | Record has an email, no email match, phone matches a person who has a different email | Link **provisionally** + review row | `phone_diff_email` | 0.70 |
| 4 | Same name + same city, nothing else shared | **New person** + review row | `new_person` | 0.50 |
| 5 | Nothing matches | **New person** | `new_person` | 1.00 |
| 5* | Nothing matches and the record has no email, phone or ticket | New person + `name_only` review (unresolved) | `new_person` | 0.30 |

## Edge cases
- **Phone shared by 2+ different people** (e.g. a family line): never auto-matched. New person plus review rows.
- **Bridge:** a record's email points to person A, but its phone also belongs to person B. The record joins A (email is stronger) and a `bridge` review is queued. We never auto-merge here, because a shared phone could just be a family.
- **Merge** happens only when a reviewer approves: the older CRM ID survives, the other gets `merged_into`, links are re-pointed (keeping how they were first matched). Nothing is deleted.

## Consent at fan level
Any opt-out wins: a fan has email consent only if every source that recorded a value says yes and at least one does. Unknown never counts as yes.

## What the matcher deliberately cannot do
A record with no email, no phone and no ticket ID (a till receipt without a loyalty card, a booking with only a name) cannot be linked safely. It becomes its own profile and is counted as **unresolved**. The business cost: that person's purchase is invisible to every segment.

## Definitions for the Data Quality page (see supabase/views.sql)
- **Unresolved source records** = records with a pending review for `name_only`, `name_city` or `bridge`: the matcher could not place them with confidence. Provisional `phone_diff_email` links are counted as matched, but flagged.
- **Duplicates found** = reviews that point at a possible duplicate profile; **merged** = fans with `merged_into` set (only after a reviewer approves).

## Lifecycle rules (first match wins)
1. **Member**: an active membership (status active, renewal date not passed)
2. **Lapsed**: at least 1 completed transaction but no activity in the last 12 months
3. **Repeat customer**: 2 or more completed transactions
4. **Customer**: exactly 1 completed transaction
5. **Prospect**: no completed transaction
