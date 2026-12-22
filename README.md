# Petal Forms

Petal is an MIT-licensed Typeform alternative for conversational forms and surveys.

[Website and demo](https://gabecodez.github.io/petal-forms/) · [Builder](https://gabecodez.github.io/petal-forms/builder/)

## What you can do

- Create and reorder short text, long text, email, number, and multiple-choice questions.
- Set required fields and a thank-you message. Preview the form as a respondent.
- Save a draft in your browser or move a form between instances with JSON import and export.
- Self-host to publish forms, collect responses in SQLite, and download responses as CSV.

The GitHub Pages builder creates preview links that contain the form definition. Anyone with the link can read its questions. Preview answers are kept in memory and discarded.

## Self-hosting

Install Node.js 22.13 or later. Petal uses Node's built-in SQLite module and has no npm dependencies.

```sh
git clone https://github.com/gabecodez/petal-forms.git
cd petal-forms
npm start
```

Open http://127.0.0.1:3000/builder/ and sign in as `petal` with the password printed on startup. Edit your form and select **Publish form**. Each publish creates a new link with a fixed set of questions. Earlier links keep their own responses. Use the Responses section to select a published form and download its CSV.

For a public deployment, configure an HTTPS reverse proxy and a persistent value for `PETAL_ADMIN_PASSWORD`. Serve Petal at the root of its own hostname. Publish from that hostname so the share link points to the public address.

| Setting | Default | Purpose |
| --- | --- | --- |
| `PETAL_HOST` | `127.0.0.1` | Address to listen on. |
| `PORT` | `3000` | HTTP port. |
| `PETAL_ADMIN_PASSWORD` | Generated at startup for loopback | Password for the single administrator account, `petal`. |
| `PETAL_DB` | `data/petal.db` | SQLite database path. Put this on persistent storage. |

The public response endpoint accepts submissions from anyone who has the form link. Configure proxy rate limits for public deployments and use SQLite's backup tools to back up the database. The Pages site serves only the files in `public/`.

## Tests

Run `npm test` to exercise the self-hosted publish, response, validation, and export flow.

The application is licensed under MIT. Manrope is distributed under the [SIL Open Font License](public/assets/manrope-OFL.txt).

