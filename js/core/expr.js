// Safe arithmetic for engineering input. No eval(), no Function().
// Accepts Arabic-Indic digits, decimal comma, × ÷ x, ² ³, π, sqrt(), parentheses.

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export function normalizeDigits(input) {
  if (input === null || input === undefined) return '';
  return String(input)
    .replace(/[٠-٩]/g, (c) => String(AR_DIGITS.indexOf(c)))
    .replace(/٫/g, '.')
    .replace(/٬/g, '')
    .replace(/،/g, ',')
    .trim();
}

// Plain number from a form value: "1,25" and "1.25" both mean 1.25. NaN when blank or invalid.
export function parseNumber(input) {
  const s = normalizeDigits(input).replace(/\s+/g, '');
  if (s === '') return NaN;
  const t = s.includes('.') ? s.replace(/,/g, '') : s.replace(/,/g, '.');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(t)) return NaN;
  return Number(t);
}

function tokenize(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) {
      const m = /^(\d+\.?\d*|\.\d+)/.exec(src.slice(i));
      out.push({ t: 'num', v: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if (/[a-zA-Zπ]/.test(c)) {
      const m = /^[a-zA-Zπ]+/.exec(src.slice(i));
      out.push({ t: 'id', v: m[0].toLowerCase() });
      i += m[0].length;
      continue;
    }
    if ('+-*/^()'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    if (c === '²' || c === '³') {
      out.push({ t: 'op', v: '^' }, { t: 'num', v: c === '²' ? 2 : 3 });
      i++;
      continue;
    }
    throw new Error(`رمز غير مدعوم: "${c}"`);
  }
  return out;
}

export function evaluate(expression) {
  const src = normalizeDigits(expression)
    .replace(/,/g, '.')
    .replace(/[×·]/g, '*')
    .replace(/÷/g, '/')
    .replace(/(\d|\))\s*[xX]\s*(?=[\d(.π]|pi|sqrt)/g, '$1*');
  if (src.trim() === '') throw new Error('التعبير فارغ');
  const tokens = tokenize(src);
  let p = 0;
  const peek = () => tokens[p];
  const eat = (op) => {
    const tk = tokens[p];
    if (tk && tk.t === 'op' && tk.v === op) { p++; return true; }
    return false;
  };
  const isOp = (tk, ...ops) => tk && tk.t === 'op' && ops.includes(tk.v);

  function parseExpr() {
    let v = parseTerm();
    while (isOp(peek(), '+', '-')) {
      const op = tokens[p++].v;
      const r = parseTerm();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }
  function parseTerm() {
    let v = parseUnary();
    while (isOp(peek(), '*', '/')) {
      const op = tokens[p++].v;
      const r = parseUnary();
      if (op === '/' && r === 0) throw new Error('القسمة على صفر');
      v = op === '*' ? v * r : v / r;
    }
    return v;
  }
  function parseUnary() {
    if (eat('-')) return -parseUnary();
    if (eat('+')) return parseUnary();
    return parsePower();
  }
  function parsePower() {
    const base = parsePrimary();
    if (eat('^')) return Math.pow(base, parseUnary());
    return base;
  }
  function parsePrimary() {
    const tk = tokens[p];
    if (!tk) throw new Error('التعبير غير مكتمل');
    if (tk.t === 'num') { p++; return tk.v; }
    if (tk.t === 'id') {
      p++;
      if (tk.v === 'pi' || tk.v === 'π') return Math.PI;
      if (tk.v === 'sqrt') {
        if (!eat('(')) throw new Error('sqrt يحتاج قوساً');
        const inner = parseExpr();
        if (!eat(')')) throw new Error('ينقص القوس ")"');
        if (inner < 0) throw new Error('الجذر لعدد سالب');
        return Math.sqrt(inner);
      }
      throw new Error(`اسم غير معروف: ${tk.v}`);
    }
    if (eat('(')) {
      const v = parseExpr();
      if (!eat(')')) throw new Error('ينقص القوس ")"');
      return v;
    }
    throw new Error('رمز غير متوقع');
  }

  const value = parseExpr();
  if (p !== tokens.length) throw new Error('يوجد جزء زائد في التعبير');
  if (!Number.isFinite(value)) throw new Error('النتيجة ليست رقماً صالحاً');
  return value;
}

export function tryEvaluate(expression) {
  try {
    return { ok: true, value: evaluate(expression) };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}
