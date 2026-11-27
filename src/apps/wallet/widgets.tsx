import { useMemo, useState } from "react";
import { Hash } from "../../os/ui/kit";
import { deriveWallet, hash160, isWord, mnemonicBreakdown, toHex, fromHex, wordlist } from "../../crypto/wallet";

/* Teaching widgets shared by the Wallet app and lesson 10. Styles in wallet.css (.wallet-). */

/** The 12 words as a numbered grid. */
export function WordGrid({ mnemonic, blur }: { mnemonic: string; blur?: boolean }) {
  return (
    <ol className={`wallet-words${blur ? " is-blurred" : ""}`}>
      {mnemonic.split(" ").map((w, i) => (
        <li key={i}>
          <span className="wallet-words-n">{i + 1}</span>
          <span className="wallet-words-w">{w}</span>
        </li>
      ))}
    </ol>
  );
}

/** m / 84' / 0' / 0' / 0 / i with a label under every part. */
export function PathExplainer({ index = 0 }: { index?: number }) {
  const parts: [string, string][] = [
    ["m", "master key (from the seed)"],
    ["84'", "purpose: native SegWit (BIP84)"],
    ["0'", "coin: bitcoin"],
    ["0'", "account #0"],
    ["0", "receive (1 = change)"],
    [String(index), `address #${index}`],
  ];
  return (
    <div className="wallet-path" aria-label={`Derivation path m/84'/0'/0'/0/${index}`}>
      {parts.map(([p, label], i) => (
        <div key={i} className="wallet-path-part">
          <code>
            {i > 0 && <span className="wallet-path-slash">/</span>}
            {p}
          </code>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}

/** Type a word, see its number in the list of 2048 and its 11 bits. */
export function WordToNumber() {
  const [word, setWord] = useState("satoshi");
  const w = word.trim().toLowerCase();
  const idx = wordlist.indexOf(w);
  const suggestions = w.length >= 2 && idx < 0 ? wordlist.filter((x) => x.startsWith(w)).slice(0, 6) : [];
  return (
    <div className="wallet-w2n">
      <input className="kit-input" value={word} onChange={(e) => setWord(e.target.value)} spellCheck={false} aria-label="A seed word" />
      {idx >= 0 ? (
        <div className="wallet-w2n-out">
          <span>
            word <strong>#{idx + 1}</strong> of 2048 → number <strong>{idx}</strong>
          </span>
          <code>{idx.toString(2).padStart(11, "0")}</code>
        </div>
      ) : (
        <div className="wallet-w2n-out is-miss">
          Not in the list.{suggestions.length ? ` Did you mean: ${suggestions.join(", ")}?` : ""}
        </div>
      )}
    </div>
  );
}

/** From 12 words to an address, every step with its real value. */
export function SeedPipeline({ mnemonic, compact, showSecrets = true }: { mnemonic: string; compact?: boolean; showSecrets?: boolean }) {
  const data = useMemo(() => {
    const b = mnemonicBreakdown(mnemonic);
    const w = deriveWallet(mnemonic, 1);
    const a = w.addresses[0];
    return { b, w, a, h160: toHex(hash160(fromHex(a.publicKeyHex))) };
  }, [mnemonic]);
  const { b, w, a, h160 } = data;
  const bits = b.words.map((x) => x.bits).join("");
  const secret = (v: string) => (showSecrets ? v : "•".repeat(Math.min(v.length, 64)));
  return (
    <ol className={`wallet-pipe${compact ? " is-compact" : ""}`}>
      <li>
        <p className="wallet-pipe-title">
          <span>1</span>Each word is a number
        </p>
        <div className="wallet-pipe-words">
          {b.words.map((x, i) => (
            <span key={i}>
              <em>{x.word}</em>
              <code>{x.index}</code>
            </span>
          ))}
        </div>
      </li>
      <li>
        <p className="wallet-pipe-title">
          <span>2</span>12 × 11 = 132 bits: 128 random bits + 4 checksum bits
        </p>
        <code className="wallet-pipe-bits">
          {secret(bits.slice(0, b.entropyBits))}
          <mark>{bits.slice(b.entropyBits)}</mark>
        </code>
        <p className="wallet-pipe-note">The checksum lets a wallet notice a typo in your words.</p>
      </li>
      <li>
        <p className="wallet-pipe-title">
          <span>3</span>Stretched into a 512-bit seed
        </p>
        <p className="wallet-pipe-note">PBKDF2-HMAC-SHA512, 2048 rounds. Same words → same seed, on any wallet.</p>
        <Hash value={secret(w.seedHex)} group={16} copy={false} />
      </li>
      <li>
        <p className="wallet-pipe-title">
          <span>4</span>Master key, fingerprint <code className="wallet-chip">{w.fingerprint}</code>
        </p>
        <p className="wallet-pipe-note">The fingerprint is a short ID of the wallet. It is safe to show.</p>
      </li>
      <li>
        <p className="wallet-pipe-title">
          <span>5</span>Follow the path to one private key
        </p>
        <PathExplainer index={0} />
        <Hash label="private key" value={secret(a.privateKeyHex)} copy={false} />
      </li>
      <li>
        <p className="wallet-pipe-title">
          <span>6</span>Public key = private key × G (secp256k1)
        </p>
        <Hash label="public key" value={a.publicKeyHex} copy={false} />
        <p className="wallet-pipe-note">Easy in this direction, impossible to reverse.</p>
      </li>
      <li>
        <p className="wallet-pipe-title">
          <span>7</span>Address = bech32( RIPEMD-160( SHA-256( public key ) ) )
        </p>
        <Hash label="hash160" value={h160} copy={false} />
        <code className="wallet-pipe-address">{a.address}</code>
      </li>
    </ol>
  );
}

/** Group an address in blocks of 4 for reading aloud. */
export const AddressText = ({ address }: { address: string }) => (
  <code className="wallet-addr">
    {address.match(/.{1,4}/g)!.map((g, i) => (
      <span key={i}>{g}</span>
    ))}
  </code>
);

export { isWord };
