# Security

Please report a vulnerability privately through [GitHub's private reporting form](https://github.com/imran9945/seller-ledger/security/advisories/new), not in a public issue.
Include the steps to reproduce it and what an attacker could do with it.

Only the latest version on `main` gets fixes.

## What is protected

- Passwords are hashed with scrypt. Session tokens are stored only as hashes, in cookies that scripts can't read.
- Sign-in answers the same way, and takes as long, for a wrong password and an unknown email. It blocks after 10 failures in 15 minutes.
- Every query is tied to the signed-in seller by one function, `ledgerFor`. Tests check that one account can't read or change another's data.
- Requests that change something are refused when they come from another site.

## Known limits

- Failed sign-ins are counted in memory, so each server process counts on its own.
- There is no email, so there is no password reset and no check that an address is real.
