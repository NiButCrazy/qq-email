// OTP detector - context-aware
(function () {
  function normalize(s) {
    return (s || "").toLowerCase();
  }

  function looksLikeDateOrTime(ctx) {
    if (!ctx) return false;
    return /\b\d{1,2}[:\/\-]\d{1,2}([:\/\-]\d{2,4})?\b|\b(am|pm|gmt|utc)\b/i.test(ctx);
  }

  function buildDetectorOptions(opts) {
    return Object.assign(
      {
        positiveKeywords: [
          "code",
          "otp",
          "one-time",
          "one time",
          "pin",
          "verification",
          "verify",
          "auth",
          "authentication",
          "your code",
          "verification code",
          "is your",
          "use code",
          "enter",
          "sent",
          "expires",
          "reset",
          "login",
          "security",
          "confirmation code",
          "facebook code",
          "instagram code",
          "security code",
          "login code",
          "验证码",
          "校验码",
          "动态码",
          "激活码",
          "登入代码",
          "安全码",
          "一次性代码",
          "安全代码",
          "令牌验证码",
          "一次性密码",
          "验证代码",
        ],
        negativeKeywords: [
          "order",
          "invoice",
          "tracking",
          "tracking number",
          "amount",
          "total",
          "balance",
          "receipt",
          "transaction",
          "date",
          "booking",
          "reservation",
          "payment",
          "order id",
          "ref",
          "reference",
          "txn",
          "flight",
          "ticket",
          // Address related
          "road",
          "street",
          "avenue",
          "drive",
          "lane",
          "boulevard",
          "way",
          "court",
          "suite",
          "unit",
          "building",
          "box",
          "highway",
          "st",
          "ave",
          "rd",
          "blvd",
          // Legal/Footer related
          "copyright",
          "rights reserved",
          "inc",
          "corp",
          "ltd",
          "group",
          "holdings",
          "all rights reserved",
          "unsubscribe",
          "policy",
          "terms",
          // Transactional status
          "declined",
          "denied",
          "failed",
        ],
        neighborhood: 80,
      },
      opts || {},
    );
  }

  function extractFromText(val, opts) {
    if (!val) return null;
    // Regex to match:
    // - 4-8 continuous digits: \d{4,8}
    // - 3-4 digits, separator, 3-4 digits: \d{3,4}[-\s]\d{3,4}
    // We use a non-capturing group for the main structure, then capture the whole thing to clean it later
    // However, simpler is just `\b(\d{4,8}|\d{3,4}[-\s]\d{3,4})\b`
    const otpRegex = /\b(\d{4,8}|\d{3,4}[-\s]\d{3,4})\b/g;
    otpRegex.lastIndex = 0;
    let match;
    while ((match = otpRegex.exec(val)) !== null) {
      const rawOtp = match[1];
      const cleanOtp = rawOtp.replace(/[-\s]/g, ""); // Remove separators
      if (cleanOtp.length < 4 || cleanOtp.length > 8) continue; // Safety check

      const idx = match.index;
      const start = Math.max(0, idx - opts.neighborhood);
      const end = Math.min(val.length, idx + rawOtp.length + opts.neighborhood); // use rawOtp length
      const ctx = val.substring(start, end);
      const ctxLower = normalize(ctx);

      // console.log('DEBUG: Match', cleanOtp, 'Ctx:', ctxLower);

      if (looksLikeDateOrTime(ctx)) continue;

      // Strong positive check: these override negative keywords
      const strongPositives = [
        "otp",
        "verification code",
        "security code",
        "login code",
        "confirmation code",
        "one-time",
        "one time",
        "auth code",
      ];
      const isStrong =
        strongPositives.some((k) => ctxLower.includes(k)) ||
        /code[:\s]*$/.test(ctxLower.slice(0, idx - start).slice(-12));

      if (!isStrong) {
        // Use regex with word boundaries to avoid partial matches (e.g. 'st' in 'instagram')
        const negPattern = new RegExp(`\\b(${opts.negativeKeywords.join("|")})\\b`, "i");
        if (negPattern.test(ctxLower)) continue;
      }

      // strong signal: 'code:' just before
      const before = ctxLower.slice(0, idx - start);
      if (/code[:\s]*$/.test(before.slice(-12))) return cleanOtp;

      if (opts.positiveKeywords.some((k) => ctxLower.includes(k))) return cleanOtp;

      // fallback patterns
      // Enhanced regex to allow optional Service Name: "is your (Instagram|Facebook|etc) code"
      // Matches: "is your code", "is your Instagram code", "is your Facebook confirmation code"
      // Also matched dashed OTPs if the context is strong
      const fallbackRegex =
        /(\d{4,8}|\d{3,4}[-\s]\d{3,4})[^\S\r\n]{0,8}(is|is your|is the|is a)\s+(([a-z0-9]+\s+){0,3})?(code|otp|pin|confirmation code)/i;

      if (/code[:\s]*(\d{4,8}|\d{3,4}[-\s]\d{3,4})/i.test(ctx) || fallbackRegex.test(ctx)) {
        return cleanOtp;
      }
    }
    return null;
  }

  // Email-specific extractor: accepts {subject, text, html}
  function extractOTPFromEmail({ subject, text, html } = {}, options) {
    const opts = buildDetectorOptions(options);

    // 1. Subject
    if (subject) {
      // Enhanced subject check - Added 'verify' to match "Verify your account"
      if (/\b(otp|pin|verification|code|one[-\s]*time|verify)\b/i.test(subject)) {
        const r = extractFromText(subject, opts);
        if (r) return r;
      } else {
        const quick = subject.match(new RegExp("code[:\\s]*(\\d{4,8})", "i"));
        if (quick) return quick[1];
      }
    }

    // 2. Plain text
    const fromText = extractFromText(text, opts);
    if (fromText) return fromText;

    // 3. HTML - parse out visible text if DOMParser available
    if (html) {
      try {
        if (typeof DOMParser !== "undefined") {
          const doc = new DOMParser().parseFromString(html, "text/html");

          // Recursive function to extract text with spaces around block elements
          const getBlockText = (node) => {
            if (node.nodeType === 3) return node.nodeValue; // Text node
            if (node.nodeType !== 1) return ""; // Not an element, e.g. comment

            const tagName = (node.tagName || "").toLowerCase();
            const blockTags = new Set([
              "p",
              "div",
              "br",
              "tr",
              "li",
              "h1",
              "h2",
              "h3",
              "h4",
              "h5",
              "h6",
              "blockquote",
              "article",
              "section",
              "footer",
              "header",
            ]);
            const isBlock = blockTags.has(tagName);

            let text = "";
            // Child traversal
            if (node.childNodes) {
              for (let i = 0; i < node.childNodes.length; i++) {
                text += getBlockText(node.childNodes[i]);
              }
            }

            return (isBlock ? " " : "") + text + (isBlock ? " " : "");
          };

          const plain = getBlockText(doc.body);
          const fromHtml = extractFromText(plain, opts);
          if (fromHtml) return fromHtml;
        } else {
          // fallback: strip tags roughly, replacing with space to prevent 'endstart' merging
          const plain = String(html).replace(/<[^>]+>/g, " ");
          const extract = extractFromText(plain, opts);
          if (extract) return extract;
        }
      } catch (e) {
        console.error("OTP Detector Error:", e);
      }
    }

    return null;
  }

  // Generic extractor for any text/html input (common use-case)
  function extractOTPGeneric(value, options) {
    const opts = buildDetectorOptions(options);
    if (!value) return null;
    // if value looks like HTML, strip tags with spaces
    const isHtml = /<[^>]+>/.test(value);
    const plain = isHtml ? String(value).replace(/<[^>]+>/g, " ") : String(value);
    return extractFromText(plain, opts);
  }

  // module.exports = { extractOTPFromEmail, extractOTP: extractOTPGeneric };
  // module.exports.default = extractOTPFromEmail;
  window.extractOTPFromEmail = extractOTPFromEmail;
  window.extractOTP = extractOTPGeneric;
})();
