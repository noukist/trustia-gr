# Backup and restore

One locked file with the database, the sign-in accounts and every uploaded file. Only the secret key opens it.

| | |
|---|---|
| `backup.mjs <folder>` | makes the file. It only reads |
| `restore.mjs <file> <secret key>` | brings it back, only into an **empty** Supabase project |
| `npm run check:backup` | proves both on a throwaway copy with made-up people. Never touches live |
| `weekly.yml.example` | the weekly clock. Not active, waits for a yes |

Needs Docker, Node 22 and [age](https://github.com/FiloSottile/age).

## The two keys
`age-keygen -o trustia-backup-key.txt` makes both. The line `age1…` only locks and goes in the settings.
The file itself opens every backup: keep it in two places that are not GitHub, for example a password manager
and paper. **If it is lost, every backup is useless.** If it leaks, make a new one and delete the old backups.

## Settings
| Backup | Restore | Where it is |
|---|---|---|
| `BACKUP_DB_URL` | `RESTORE_DB_URL` | Supabase, Connect, "Session pooler", port 5432 (the direct address needs IPv6) |
| `BACKUP_API_URL` | `RESTORE_API_URL` | Supabase, the address of the project |
| `BACKUP_SERVICE_KEY` | `RESTORE_SERVICE_KEY` | Supabase, API keys, the secret one |
| `BACKUP_PUBLIC_KEY` | | the `age1…` line |

## Bringing it back
1. A new, empty Supabase project. Never the damaged one: the script refuses it.
2. `restore.mjs`. For a trial add `--practice`: the clock and web calls stay off, so nobody real gets an email.
3. By hand, because no database holds them: Google sign-in keys, site address and return addresses, email sender and
   texts, the function `send-notification-emails` with its secrets.
4. In Vercel, the address and keys of the new project, then a new deployment.

One deleted thing: restore with `--practice` in a new project and copy only that thing from there.

## Good to know
- Everybody signs in again after a restore. Passwords stay the same.
- Someone who deleted their account after the backup comes back with it: delete them again. So keep backups for 90 days, not for ever.
- The backup is one moment. What happened after it is lost, up to a week with a weekly clock.
