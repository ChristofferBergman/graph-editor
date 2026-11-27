# Remembered connection target and password-manager integration

Date: 2026-11-27. User-requested follow-up before milestone 7. Existing dependency pins are unchanged.

## Behavior

- Each validated Connect submission remembers only its normalized URL and trimmed database in `neo4j-visual-editor.connection.v1`, as `{version:1,url,database}`. Failed/cancelled connection attempts retain that target for the next visit. Unsubmitted edits do not replace it. Disconnect keeps preferences. A blank database remains the default-database choice rather than the resolved home database.
- Reload restores those fields, keeps the workspace disconnected and defaults the username to `neo4j` unless the password manager fills another account. App local/session storage never contains usernames, passwords, tokens, graph data or element IDs. Storage validation rejects malformed/version-mismatched records and credential-bearing URLs. Blocked/full storage does not break connection.
- The form uses stable named username/password fields and standard autocomplete hints, preserves the masked password/read-only credential fields during verification, and closes on success or clears the password on failure. FormData captures password-manager autofill even when no React change event fires.
- Only after successful connection verification, the optional secure-context PasswordCredential/store API offers credentials to the browser vault. Failed/invalid/cancelled/stale attempts do not call it. API denial, absence or browser policy does not affect the connection. Other password managers can use normal form recognition/autofill. The browser controls prompts and consent; the app cannot force a save prompt.
- Browser vault entries belong to the editor website origin. Switching Bolt targets/databases does not create a separate credential origin; choose the appropriate saved account. App storage never substitutes for password-manager storage. There is no automatic credential retrieval or automatic database connection.

## Verification

Commands: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run test:browser`.

All checks pass: strict type check, lint, **130 unit/component tests**, static production build and **74 real Chrome checks** at pixel ratios 1 and 2. The existing bundle-size advisory remains. Native password-manager prompt acceptance is a manual check below; automated tests exercise the actual credential constructor but intercept vault writes.

Nine added unit/component tests cover URL/database-only serialization, reload/default-database semantics, invalid or credential-bearing stored URLs, unavailable/quota-failed storage, credential API feature detection/denial, and DOM-only autofill with save offered only after verification. Existing connection tests now assert an exact storage allowlist and no API offer for rejected/cancelled verification. Two additional browser journeys (each at pixel ratios 1/2) exercise reload restoration, standard autocomplete, the actual Chrome PasswordCredential constructor with intercepted store calls, no-autoconnect, cancelled form edits and blocked storage/API absence. Existing real driver error/cancellation tests also assert no credential offer. No automated test saves credentials into a real browser vault.

The successful browser connection uses the isolated simulated driver; the failure/cancellation paths use the real driver with unreachable/held WebSocket endpoints. No live database writes or live connection credentials were used. This does not close the existing milestones’ live database acceptance.

## Manual password-manager check

On the intended editor origin (HTTPS or localhost), enable the browser/extension’s password manager and permit save prompts for the site. Use a designated test connection, select Connect, and verify its normal save/update offer after success. Accept if desired. Reload, open Connect, confirm the URL/database are restored, then choose the saved account and connect. Verify failure/cancellation behavior and switching to a different database/server with an appropriate saved account. Disabled or declined password saving must leave manual connection usable. Clear site data to remove remembered URL/database; manage/delete saved credentials through the password manager. Native prompt display/acceptance/autofill in a personal browser profile and third-party extensions remain manual, since browser chrome is outside the app’s DOM and automation intercepts vault writes.

References reviewed: [W3C asynchronous password sign-in and store](https://www.w3.org/TR/credential-management-1/#password-signin), [PasswordCredential constructor](https://developer.mozilla.org/en-US/docs/Web/API/PasswordCredential/PasswordCredential), [CredentialsContainer.store](https://developer.mozilla.org/en-US/docs/Web/API/CredentialsContainer/store).
