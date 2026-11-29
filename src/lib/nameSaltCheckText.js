// src/lib/nameSaltCheckText.js — the approved public wording of the verify
// page's "Check a name and salt" (src/wiki/NameSaltCheck.jsx) and of the ledger
// link to it. Kept in plain JS so the tests pin the exact text.

export const CHECK_ANCHOR = "check";

export const CHECK_TEXT = Object.freeze({
  heading: "Check a name and salt",
  intro: "If you hold the name and salt behind this commitment, you can check them here. The check runs in your browser: the name and salt are not sent anywhere, stored, or added to the page address.",
  nameLabel: "Name, exactly as given at adoption",
  saltLabel: "Salt",
  button: "Check",
  matchLead: "Matches.",
  match: "This name and salt produce the commitment on this record.",
  noMatchLead: "Does not match.",
  noMatch: "This name and salt do not produce the commitment on this record.",
  badSalt: "That is not a salt as shown on the confirmation page: 32 characters, using 0–9 and a–f.",
  howLabel: "How it is computed:",
  how: "The SHA-256 of UPD-ADOPTER-v1, a zero byte, the name (spaces removed from both ends, then Unicode NFC), a zero byte, and the salt decoded from hex, written as sha256-salted: followed by lowercase hex. Capital letters in the name matter.",
  // The link from each commitment row on the ledger.
  ledgerLink: "Check a name and salt →",
});
