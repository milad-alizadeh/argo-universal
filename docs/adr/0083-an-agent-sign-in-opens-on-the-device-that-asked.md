# An Agent sign-in opens on the Device that asked

Proposed, pending Milad's approval, as the fix for remote sign-in.

Signing an Agent in from a phone or another Paired Device opened a browser on the Server Device, where the person was not. Claude Code's `auth login` hands its page to the Server Device's browser, and codex-acp's ChatGPT method opens one there and waits for it on `localhost`. This amends [ADR-0079](0079-an-agent-account-is-read-and-signed-out-over-acp-once-per-server.md)'s "Argo runs no CLI login or logout itself" for one Codex method.

## Decision

- **The Server knows which Device started a sign-in,** from the Connection's identity (ADR-0022, ADR-0045). A Device that asks while an attempt runs joins it as it is: if the Server Device started it, its browser has already opened, and the joining Device still gets the page to open.
- **A terminal sign-in a Paired Device starts opens no browser on the Server Device.** Its program gets `BROWSER` set to a command that opens nothing. One the Server Device starts keeps opening the browser there.
- **The sign-in state carries the page the program printed.** The Server reads the first https link from the terminal output, an OSC 8 hyperlink first, and adds it to the pending sign-in as `url`. Every Device watching gets it.
- **The App offers "Open sign-in page", which opens that page in this Device's own browser.** The person signs in there and types any code the page gives back into the sign-in terminal, which already reaches the Server from every Device.
- **Codex gets a device code sign-in, "ChatGPT with a code".** Argo adds it to codex-acp's methods as a terminal method that runs `codex-acp cli login --device-auth`, the Codex CLI codex-acp ships. It prints a page and a one-time code, so any Device can finish it. codex-acp's own ChatGPT method stays for the Server Device; a Paired Device that picks it gets the one-time code sign-in instead.

## Considered options

- **Open the link from the xterm in the App.** Rejected: the terminal draws in a web view on a phone, where a hyperlink has nowhere to open, and the person would have to find it in the output.
- **Relay Claude's `localhost` OAuth callback from the phone to the Server.** Rejected: the redirect lands on the phone's own `localhost`. Claude Code already offers a page that ends in a code to paste, which needs no relay.
- **Hide codex-acp's ChatGPT method on a Paired Device.** Rejected: the method list is shared by every Device watching, so the Server runs the one-time code for a Paired Device that picks it instead.
