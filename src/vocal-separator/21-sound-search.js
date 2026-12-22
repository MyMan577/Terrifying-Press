
/* Sound Search: find songs by describing how they sound, and a map of the library's moods. */
(() => {
  // TOKENS START (tools/npu/clap2_tokens.js checks this part against the authors' tokenizer when the model is built)
  // The text model's words: GPT-2's byte pairs (r50k_base). The file lists every piece as "base64 rank", best merge first.
  const readRanks = txt => { const m = new Map(); for (const l of txt.split('\n')) { const i = l.indexOf(' '); if (i > 0) m.set(atob(l.slice(0, i)), +l.slice(i + 1)); } return m; };
  const TOK_RE = /'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu;
  function toIds(ranks, text) {                                         // -> token ids, with the start and end marks
    const ids = [50259], enc = new TextEncoder();
    for (const w of String(text).match(TOK_RE) || []) {
      const p = Array.from(enc.encode(w), b => String.fromCharCode(b));
      while (p.length > 1) {
        let at = -1, best = Infinity;
        for (let i = 0; i + 1 < p.length; i++) { const r = ranks.get(p[i] + p[i + 1]); if (r < best) { best = r; at = i; } }
        if (at < 0) break;
        p.splice(at, 2, p[at] + p[at + 1]);
      }
      for (const x of p) ids.push(ranks.get(x));
    }
    ids.push(50257); return ids;
  }
  // TOKENS END
})();
