import { blake2b } from 'blakejs';
import nacl from 'tweetnacl';
import { describe, expect, it } from 'vitest';
import { seal } from '../src/client/lib/sealed-box';

describe('sealed box', () => {
  it('opens with the recipient’s secret key', () => {
    const them = nacl.box.keyPair();
    const sealed = seal(new TextEncoder().encode('secret value'), them.publicKey);
    const from = sealed.slice(0, 32);
    const nonce = blake2b(new Uint8Array([...from, ...them.publicKey]), undefined, 24);
    expect(new TextDecoder().decode(nacl.box.open(sealed.slice(32), nonce, from, them.secretKey)!)).toBe('secret value');
  });
});
