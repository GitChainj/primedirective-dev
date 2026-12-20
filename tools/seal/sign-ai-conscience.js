'use strict';

// RETIRED (key ceremony, 14 December 2026). This tool signed the v1 attestation
// for UPD-2026-0001 directly with the Foundation's FIRST root key,
// e06538b29c5044e3, now retired. Attestations are now v2, issued by the signing
// service under an intermediate key whose certificate the new root
// (6261511baecf52bd) signed. Kept as the record of how the v1 document was
// made; it refuses to run, so nothing is ever signed with the retired root again.
console.error('RETIRED: sign-ai-conscience.js signed with the retired root key (e06538b29c5044e3) and no longer runs. Attestations are issued by the signing service.');
process.exit(1);

// Signs public/.well-known/ai-conscience.json with the Foundation's offline
// Ed25519 key, replacing the "__PLACEHOLDER_SIGN_MANUALLY__" signature.
//
// Run this ONLY on the machine with the encrypted key volume mounted:
//   node tools/seal/sign-ai-conscience.js
//
// The signature is a detached Ed25519 signature over the CANONICAL form of the
// document: keys sorted alphabetically, the "signature" field removed, and
// serialised as JSON with no whitespace. Verifiers recompute that exact string
// and check it against tools/seal/public_ed25519.pem.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { canonicalize } = require('../attest/canonicalize.js');

const PRIVATE_KEY_PATH = '/Volumes/UPD Keys/private_ed25519.pem';
const FILE = path.resolve(__dirname, '../../public/.well-known/ai-conscience.json');

function main() {
  if (!fs.existsSync(PRIVATE_KEY_PATH)) {
    console.error('ERROR: private key not found at', PRIVATE_KEY_PATH);
    console.error('Mount the encrypted key volume before signing.');
    process.exit(1);
  }

  const doc = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const message = Buffer.from(canonicalize(doc), 'utf8');
  const privateKey = crypto.createPrivateKey(fs.readFileSync(PRIVATE_KEY_PATH, 'utf8'));
  const signature = crypto.sign(null, message, privateKey).toString('base64'); // Ed25519

  doc.signature = signature;
  fs.writeFileSync(FILE, JSON.stringify(doc, null, 2) + '\n');

  console.log('Signed', FILE);
  console.log('  canonical message :', message.toString('utf8'));
  console.log('  signature (base64):', signature);
  console.log('\nCommit the updated file. Anyone can verify with tools/seal/public_ed25519.pem.');
}

main();
