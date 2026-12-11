/** libsodium's crypto_box_seal, which is how GitHub wants Actions secrets encrypted. */
import { blake2b } from 'blakejs';
import nacl from 'tweetnacl';

export function seal(message: Uint8Array, recipient: Uint8Array): Uint8Array {
  const ephemeral = nacl.box.keyPair();
  const nonce = blake2b(new Uint8Array([...ephemeral.publicKey, ...recipient]), undefined, nacl.box.nonceLength);
  const box = nacl.box(message, nonce, recipient, ephemeral.secretKey);
  return new Uint8Array([...ephemeral.publicKey, ...box]);
}
