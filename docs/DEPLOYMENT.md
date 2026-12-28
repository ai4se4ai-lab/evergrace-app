# Deployment

## One server with Docker Compose

Put these in `.env` next to `docker-compose.yml`:

```bash
POSTGRES_PASSWORD=...        # letters and digits; it becomes part of a URL
APP_URL=https://your.domain
AUTH_SECRET=...              # node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
CRON_SECRET=...
SEED_ADMIN_EMAIL=you@your.domain
SEED_ADMIN_PASSWORD=...
SMTP_HOST=...                # and SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM
```

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

The production file refuses to start while any of the first seven is missing,
leaves out the local mailbox, and adds no fictional members. The app listens on
`127.0.0.1:3000`; put a TLS proxy (Caddy, nginx) in front, unless one is provided
for you, as [at UFV](#ufv-campus-server). Two proxy settings matter:

- allow request bodies as large as your videos (nginx: `client_max_body_size`)
- do not buffer `/api/notifications/stream` (nginx is told this by the response itself)

### What starts

| Service | Role |
|---|---|
| `db` | PostgreSQL 16, not published outside the Compose network |
| `migrate` | Runs once per start: migrations, then content if the database is empty |
| `app` | The site and its background worker; runs as an unprivileged user |
| `mail` | Local mailbox, development only |

Data lives in two volumes: `pgdata` and `media`. **Back up both.**

```bash
docker compose exec -T db pg_dump -U evergrace evergrace > backup.sql
```

### Updating

Pull, then run the same `up -d --build`. `migrate` applies new migrations before
the new app starts. A database made by an older version from `init.sql` is
recognised and upgraded in place.

### Images from CI

Each push to `main` that passes every test publishes
`ghcr.io/<owner>/<repo>/app` and `/migrate`, tagged with the commit and `latest`;
version tags (`v1.2.0`) publish under their own name. To use them, set
`APP_IMAGE` and `MIGRATE_IMAGE` and start with `--no-build`.

### More than one app container

Every replica may run the worker: events are claimed with `SKIP LOCKED`, and
live notifications travel through PostgreSQL. Without Mux, all replicas must
share the `media` volume. To separate the work, set `WORKER_ENABLED=false` on
the containers that serve pages and leave it on for one that does not.

## UFV campus server

The site is public at `https://comp370.soc.ufv.ca`. UFV handles HTTPS and
forwards plain HTTP to port 3000 on the VM (`172.30.255.29`), so the VM needs no
certificate, HTTPS setup or nginx of its own.

On the VM, start from the campus preset and generate its secrets:

```bash
cp -n .env.campus.example .env     # keeps an existing .env; then copy the values over by hand
sed -i "s/^AUTH_SECRET=$/AUTH_SECRET=$(openssl rand -hex 32)/" .env
sed -i "s/^CRON_SECRET=$/CRON_SECRET=$(openssl rand -hex 32)/" .env
```

`.env` is ignored by git; real secrets belong only there. For a first
installation, run `docker compose up -d --build`. To apply later changes to the
app's settings, recreate only the app:

```bash
docker compose up -d --no-deps app
```

`docker compose restart` does not pick up changes to `.env`.

`BIND_ADDRESS=0.0.0.0` lets the gateway in. It also lets in any machine that can
reach the VM on port 3000, over plain HTTP, so ask UFV to limit that port to the
gateway. Without the setting, the app listens on `127.0.0.1` only, as local
development should.

### Demo staff account

These steps use the demo setup, whose staff password is published in the README.
**Change it before real use.** Editing `SEED_ADMIN_PASSWORD` does not change an
account that already exists. Instead:

1. Open the VM's mailbox from your computer: `ssh -L 8025:127.0.0.1:8025 <user>@172.30.255.29`,
   then `http://localhost:8025`.
2. At `/admin/forgot-password`, enter `admin@evergrace.example`.
3. Follow the link that arrives in the mailbox and choose a new password.

All email stays in that mailbox until `SMTP_HOST` is set, so members cannot
receive sign-in links. For real use, follow the production setup above as well.

### Checking it

```bash
docker compose port app 3000                       # on the VM: 0.0.0.0:3000
curl http://172.30.255.29:3000/api/health          # {"ok":true}
curl https://comp370.soc.ufv.ca/api/health         # {"ok":true}
```

If the second fails, check `BIND_ADDRESS` and the VM's firewall. If only the
third fails, the problem is between UFV's gateway and the VM.

## Serverless hosts

The worker needs a process that stays up, and local media needs a disk and
ffmpeg. On a host like Vercel, use Mux for video, run `npx prisma migrate deploy`
at release, and call `/api/cron/recompute-status` on a schedule (it accepts
`Authorization: Bearer $CRON_SECRET`). Emails and renewals then wait for the next
call. This arrangement has not been tested; the container is the supported one.

## Environment

| Variable | Default | Notes |
|---|---|---|
| `DATABASE_URL` | set by Compose | |
| `APP_URL` | `http://localhost:3000` | Links in emails |
| `AUTH_SECRET`, `CRON_SECRET` | none | Production will not boot without them |
| `SMTP_HOST`, `_PORT`, `_SECURE`, `_USER`, `_PASS`, `_FROM` | none | **Members cannot sign in without email** |
| `STRIPE_*`, `MUX_*`, `SENTRY_DSN` | none | [INTEGRATIONS.md](./INTEGRATIONS.md) |
| `GITHUB_PERSONAL_ACCESS_TOKEN`, `FEEDBACK_GITHUB_REPO` | none | [Staff feedback](./INTEGRATIONS.md#github-staff-feedback) |
| `BILLING_TEST_MODE` | off | `true`: free upgrades without Stripe, for testing only |
| `MEDIA_ROOT` | `./data/media` | `/data/media` in the container |
| `WORKER_ENABLED` | `true` | Background work in this process |
| `SEED` | `auto` | `auto` fills an empty database, `always`, `never` |
| `SEED_DEMO_MEMBERS` | `true` | `false` in the production file |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | demo values | The first staff account |
| `APP_PORT`, `MAIL_PORT`, `BIND_ADDRESS` | `3000`, `8025`, `127.0.0.1` | Compose only |

## Before going live

- [ ] Sign in as staff, invite the real staff, and change or remove the first account
- [ ] Send yourself a sign-in link
- [ ] **Set Stripe up; until then nobody can upgrade.** Leave `BILLING_TEST_MODE` empty
- [ ] Replace the generated demo footage and sample posts with real content
- [ ] Schedule backups of both volumes, and restore one as a test
- [ ] Watch `/api/health`; set `SENTRY_DSN`
- [ ] Have the privacy obligations for health data reviewed (HIPAA / PIPEDA)

## Security notes

- Session, sign-in and invitation tokens are stored only as SHA-256 hashes; cookies are `httpOnly`, `sameSite=lax`, and `secure` on https.
- Every staff action checks the role itself; middleware is a convenience.
- Webhooks need a valid signature, compared in constant time. Stripe events are processed once.
- Sign-in is rate limited, and answers alike whether or not an address exists.
- Locked videos expose no playable address, and the stream route checks access on every request.
