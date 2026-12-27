const PIECE_SPOKEN_ID: Record<string, string> = {
  N: 'Kuda',
  B: 'Gajah',
  R: 'Benteng',
  Q: 'Menteri',
  K: 'Raja',
};

export function isCoachSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/**
 * Converts chess notation (SAN, castling, evaluation scores, markdown symbols)
 * into clean natural Indonesian text for Web Speech API narration.
 */
export function formatChessTextForSpeech(rawText: string): string {
  let text = rawText
    // Strip markdown formatting
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#+\s+/gm, '')
    // Replace arrows and symbols
    .replace(/->|→/g, ' menjadi ')
    .replace(/~(\d)/g, 'sekitar $1');

  // Castling first (longest match first)
  text = text.replace(/\bO-O-O([+#]{1,2})?\b/g, (_, suffix) => {
    const end = suffix === '#' ? ', skakmat' : suffix ? ', skak' : '';
    return `rokade panjang${end}`;
  });
  text = text.replace(/\bO-O([+#]{1,2})?\b/g, (_, suffix) => {
    const end = suffix === '#' ? ', skakmat' : suffix ? ', skak' : '';
    return `rokade pendek${end}`;
  });

  // Piece moves: e.g. Nf3, Nxf7+, Rae1, Qd8#, Bg5!
  text = text.replace(
    /\b([NBRQK])([a-h]?[1-8]?)(x?)([a-h][1-8])([+#]{1,2})?([!?]{1,2})?\b/g,
    (_, piece: string, disamb: string, cap: string, dest: string, check: string) => {
      const pieceName = PIECE_SPOKEN_ID[piece] ?? piece;
      const fromHint = disamb ? ` dari ${disamb}` : '';
      const action = cap ? 'memakan di' : 'ke';
      const checkStr = check === '#' ? ', skakmat' : check ? ', skak' : '';
      return `${pieceName}${fromHint} ${action} ${dest}${checkStr}`;
    }
  );

  // Pawn captures + optional promotion: e.g. exd5, axb8=Q+
  text = text.replace(
    /\b([a-h])x([a-h][1-8])(?:=([NBRQ]))?([+#]{1,2})?([!?]{1,2})?\b/g,
    (_, fromFile: string, dest: string, promo: string, check: string) => {
      const promoStr = promo ? ` promosi menjadi ${PIECE_SPOKEN_ID[promo] ?? promo}` : '';
      const checkStr = check === '#' ? ', skakmat' : check ? ', skak' : '';
      return `pion ${fromFile} memakan di ${dest}${promoStr}${checkStr}`;
    }
  );

  // Pawn push promotion: e.g. e8=Q+
  text = text.replace(
    /\b([a-h][18])=([NBRQ])([+#]{1,2})?\b/g,
    (_, dest: string, promo: string, check: string) => {
      const checkStr = check === '#' ? ', skakmat' : check ? ', skak' : '';
      return `pion ke ${dest} promosi menjadi ${PIECE_SPOKEN_ID[promo] ?? promo}${checkStr}`;
    }
  );

  // Evaluation decimals: +0.5 -> plus 0 koma 5, -1.4 -> minus 1 koma 4
  text = text.replace(/([+-])(\d+)\.(\d+)/g, (_, sign: string, whole: string, frac: string) => {
    const signWord = sign === '+' ? 'plus' : 'minus';
    return `${signWord} ${whole} koma ${frac}`;
  });

  // Mate notation: M3 / -M2
  text = text.replace(/\b(-?)M(\d+)\b/g, (_, neg: string, num: string) => {
    return neg ? `skakmat lawan dalam ${num} langkah` : `skakmat dalam ${num} langkah`;
  });

  return text.replace(/\s+/g, ' ').trim();
}

function pickIndonesianVoice(): SpeechSynthesisVoice | null {
  if (!isCoachSpeechSupported()) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const exactId = voices.find((v) => v.lang.toLowerCase() === 'id-id');
  if (exactId) return exactId;

  const prefixId = voices.find((v) => v.lang.toLowerCase().startsWith('id'));
  if (prefixId) return prefixId;

  return voices[0] ?? null;
}

export function stopCoachSpeech(): void {
  if (!isCoachSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore browser speech errors
  }
}

export function speakCoachText(
  rawText: string,
  callbacks?: { onStart?: () => void; onEnd?: () => void }
): boolean {
  if (!isCoachSpeechSupported()) return false;
  const spoken = formatChessTextForSpeech(rawText);
  if (!spoken) return false;

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(spoken);
    utterance.lang = 'id-ID';
    utterance.rate = 1.04;
    utterance.pitch = 1.0;

    const voice = pickIndonesianVoice();
    if (voice) {
      utterance.voice = voice;
    }

    utterance.onstart = () => callbacks?.onStart?.();
    utterance.onend = () => callbacks?.onEnd?.();
    utterance.onerror = () => callbacks?.onEnd?.();

    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    callbacks?.onEnd?.();
    return false;
  }
}
