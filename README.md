# Living Faith Church Mahuta: Membership and Birthdays

Records members' bio data and tracks their birthdays.

## Run it

Copy `.env.example` to `.env.local` and fill in the Firebase values first.

    bun install
    bun run dev      # development, http://localhost:3000
    bun run build
    NODE_ENV=production bun run start

Set `SESSION_SECRET` in production (see `.env.example`). The server reads real environment variables; it does not load `.env` files.

## Vercel

Vercel serves only the web pages (`vercel.json`), so `server.ts` does not run there and Firebase is the only database. If members are missing, the Super Admin can restore them under Settings.

## Sign-in

Anyone can create an account. After verifying their email, a member sees only the record that carries that email. Admin rights come only from the Super Admin's administrator list.

## Database rules

`firestore.rules` must be published in the Firebase console (Firestore Database, Rules) whenever it changes.

## Member data

`data/*.json` holds real personal details. Keep this repository private.
