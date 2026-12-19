# Toast → Meta purchases

Every morning a GitHub Actions job ([`toast-meta-sync.yml`](../../.github/workflows/toast-meta-sync.yml))
downloads yesterday's order files from Toast's nightly data export, turns each order that has an
email address or phone number into a Meta **Purchase** event, and sends it to the Pita Bowl dataset
(`4742237319433695`) through the Conversions API. Meta matches the scrambled contact details to
its accounts and credits the ads those people saw or clicked, for orders at the counter as well
as online.

## What is sent

One event per Toast order:

| Field | Value |
|---|---|
| `event_name` | `Purchase` |
| `event_id` | `toast_order_<Toast order ID>`; Meta drops a repeat of the same order sent within 48 hours |
| `event_time` | when the order closed (Pacific time) |
| `action_source` | `physical_store` for every order. Meta requires browser details for `website` events, and Toast's files don't have them. |
| `custom_data` | order total before tax and tip, `USD`, order ID, and `order_channel` (`in_store` or `online`) |
| `user_data` | SHA-256 hashes of email, phone (digits with country code), first and last name, and the Toast customer ID. `country` (`us`) only when the guest's phone number is North American. |

Not sent: what was ordered, payment details, delivery-app orders (DoorDash, Uber Eats, Grubhub and
their relay emails), voided, fully refunded or $0 orders, orders with no email or phone, and
anyone on the do-not-share list.

Safeguards: contact details are hashed on the job's computer before anything is sent; the log
shows counts only, never names, contact details or hashes (this repository is public, so its logs
are too); downloaded files are deleted at the end of each run and never uploaded; the
[privacy policy](../../src/app/privacy/page.tsx) describes this and how to opt out.

## One-time setup

1. **Toast:** ask Toast support to turn on nightly Data Exports with SFTP access for Pita Bowl
   (restaurant ID 249881). They give you an SFTP username, server address and export ID.
2. **SSH key** (on your computer):

   ```bash
   ssh-keygen -t ed25519 -N "" -C "pita-bowl-toast-export" -f ~/.ssh/toast_export
   ```

   Add the contents of `~/.ssh/toast_export.pub` (the public half) in Toast Web, where Toast
   support tells you (Reports → Settings → SSH keys).
3. **Meta token:** Events Manager → Pita Bowl dataset → Settings → Conversions API →
   *Generate access token*.
4. **GitHub secrets** (repository Settings → Secrets and variables → Actions, or with `gh`):

   ```bash
   gh secret set META_CAPI_TOKEN --repo pitabowl/Pita-Bowl
   gh secret set TOAST_SFTP_PRIVATE_KEY --repo pitabowl/Pita-Bowl < ~/.ssh/toast_export
   gh secret set TOAST_SFTP_HOST --repo pitabowl/Pita-Bowl
   gh secret set TOAST_SFTP_USER --repo pitabowl/Pita-Bowl
   gh secret set TOAST_EXPORT_ID --repo pitabowl/Pita-Bowl
   ```

   Optional: `TOAST_SFTP_KNOWN_HOSTS` (output of `ssh-keyscan <server>`, pins Toast's server key),
   `META_SYNC_SUPPRESS` (do-not-share list, below), and the repository variable `META_LDU=true` to
   send Meta's Limited Data Use flag.
5. **First runs:** Actions → *Toast to Meta purchases* → *Run workflow*:
   1. with **Dry run** ticked: check the counts and the column names it found;
   2. with the **physical store test event code** from Events Manager → Test events, while that
      tab is open: yesterday's real orders show up there as they arrive. They still count as real
      purchases, so never send made-up orders this way;
   3. then leave it to the daily schedule.
6. **Ads Manager:** once the dataset shows in-store purchases, open each running ad's *Tracking*
   section, tick the Pita Bowl dataset under *Offline events*, and publish only that change.

## Day to day

- Runs every day at 14:15 UTC and sends the previous business date.
- If a run fails, GitHub emails the account that last changed the workflow. Rerun it with the
  date filled in within 7 days (Toast deletes export files after 7 days; Meta accepts in-store
  purchases up to 62 days old). Only rerun dates that failed: Meta ignores a repeated order only
  within 48 hours of the first send.
- GitHub pauses scheduled workflows in a public repository after 60 days without commits, and
  emails before it does. Re-enable it in the Actions tab.

### Do-not-share list

When a guest asks to be left out, hash their details:

```bash
node scripts/toast-meta-sync/hash.mjs "guest@example.com" "(858) 555-0123"
```

Add the printed hashes to a private list (not in this repository), one per line, then replace
the secret with the whole list:

```bash
gh secret set META_SYNC_SUPPRESS --repo pitabowl/Pita-Bowl < do-not-share.txt
```

## Known limits

- Toast's own Meta pixel also reports online orders as website purchases for guests who accept
  its cookie banner. Those orders are sent here as well, and Toast doesn't expose the event ID it
  uses, so Meta may count a few online orders twice.
- Counter orders are only sent when the guest gave an email or phone (digital receipt, rewards).
- Toast sometimes renames export columns. The dry run lists the columns it found; the code
  accepts the known variants.

## Running it locally

```bash
node --test scripts/toast-meta-sync/test/sync.test.mjs
node scripts/toast-meta-sync/sync.mjs --dir <folder with YYYYMMDD subfolders> --dates 20261218 --dry-run
```

| Setting | Meaning |
|---|---|
| `META_CAPI_TOKEN` | Conversions API access token (not needed for `--dry-run`) |
| `META_DATASET_ID` | Dataset ID, default `4742237319433695` |
| `META_GRAPH_VERSION` | Graph API version, default `v26.0` |
| `META_SYNC_SUPPRESS` | Do-not-share list: emails, phones or SHA-256 hashes |
| `META_LDU` | `true` adds Meta's Limited Data Use flag (California) |
| `TOAST_TIMEZONE` | Restaurant time zone, default `America/Los_Angeles` |
| `--include-delivery-apps` | Also send DoorDash/Uber Eats/Grubhub orders (off by default) |
| `--test-event-code CODE` | Also show the events in Events Manager → Test events (they still count as real) |
