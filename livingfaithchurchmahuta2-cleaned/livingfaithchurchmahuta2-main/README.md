# Living Faith Church Mahuta: Membership and Birthdays

Records members' bio data and tracks their birthdays.

## Run it

    bun install
    bun run dev      # development, http://localhost:3000
    bun run build
    NODE_ENV=production bun run start

Set `SESSION_SECRET` in production (see `.env.example`). The server reads real environment variables; it does not load `.env` files.

## Administrators

Only emails on the administrator list can sign in. The Super Admin adds a person first; that person then uses Sign Up (or Google) with the same email.

## Member data

`data/*.json` holds real personal details. Keep this repository private.
