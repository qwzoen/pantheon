"use strict";
/* 04-markdown-aktarim.js — Tekil not Markdown dışa/içe aktarma
   Not: bu dosyalar klasik script olarak sırayla yüklenir ve tek bir ortak alanı paylaşır (index.html'deki sıra önemlidir). */

  /* ================= Tekil Not Markdown Dışa Aktarma ================= */
  function htmlToMarkdown(html) {
    if (!html) return "";
    const doc = new DOMParser().parseFromString(html, "text/html");
    function walk(node) {
      if (!node) return "";
      if (node.nodeType === Node.TEXT_NODE) {
        return node.nodeValue;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) {
        return "";
      }
      const tag = node.tagName.toLowerCase();
      if (tag === "br") return "\n";

      let inner = "";
      for (let i = 0; i < node.childNodes.length; i++) {
        inner += walk(node.childNodes[i]);
      }

      if (tag === "b" || tag === "strong") {
        const trimmed = inner.trim();
        if (!trimmed) return inner;
        const lead = inner.match(/^\s*/)[0];
        const trail = inner.match(/\s*$/)[0];
        return lead + "**" + trimmed + "**" + trail;
      }
      if (tag === "i" || tag === "em") {
        const trimmed = inner.trim();
        if (!trimmed) return inner;
        const lead = inner.match(/^\s*/)[0];
        const trail = inner.match(/\s*$/)[0];
        return lead + "*" + trimmed + "*" + trail;
      }
      if (tag === "s" || tag === "strike" || tag === "del") {
        const trimmed = inner.trim();
        if (!trimmed) return inner;
        const lead = inner.match(/^\s*/)[0];
        const trail = inner.match(/\s*$/)[0];
        return lead + "~~" + trimmed + "~~" + trail;
      }
      if (tag === "code") {
        const trimmed = inner.trim();
        if (!trimmed) return inner;
        const lead = inner.match(/^\s*/)[0];
        const trail = inner.match(/\s*$/)[0];
        return lead + "`" + trimmed + "`" + trail;
      }
      if (tag === "a") {
        const href = (node.getAttribute("href") || "").trim();
        const trimmed = inner.trim();
        if (!trimmed) return inner;
        return href ? "[" + trimmed + "](" + href + ")" : inner;
      }
      if (tag === "p") {
        return "\n" + inner + "\n";
      }
      if (tag === "div") {
        return "\n" + inner;
      }
      return inner;
    }
    let md = walk(doc.body);
    const rawLines = md.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
    const cleaned = [];
    let blankCount = 0;
    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i].trimEnd();
      if (line === "") {
        blankCount++;
        if (blankCount <= 1) {
          cleaned.push("");
        }
      } else {
        blankCount = 0;
        cleaned.push(line);
      }
    }
    while (cleaned.length && cleaned[0] === "") cleaned.shift();
    while (cleaned.length && cleaned[cleaned.length - 1] === "") cleaned.pop();
    return cleaned.join("\n");
  }

  function formatBlocksMarkdown(blocks, indent, widgetList) {
    const lines = [];
    const pad = indent || "";
    let numberedIndex = 0;

    (blocks || []).forEach((b) => {
      if (!b) return;

      if (b.type === "numbered") {
        numberedIndex++;
      } else {
        numberedIndex = 0;
      }

      if (b.type === "paragraph") {
        const txt = htmlToMarkdown(b.html);
        if (txt) {
          const parts = txt.split("\n");
          parts.forEach((p) => lines.push(pad + p));
        } else {
          lines.push("");
        }
      } else if (b.type === "h1" || b.type === "h2" || b.type === "h3") {
        const hashes = b.type === "h1" ? "# " : b.type === "h2" ? "## " : "### ";
        const txt = htmlToMarkdown(b.html).replace(/\n+/g, " ").trim();
        lines.push(pad + hashes + txt);
      } else if (b.type === "code") {
        const rawCode = htmlToPlainTextWithBreaks(b.html || "");
        lines.push(pad + "```");
        rawCode.split("\n").forEach((cl) => lines.push(pad + cl));
        lines.push(pad + "```");
      } else if (b.type === "divider") {
        lines.push(pad + "---");
      } else if (b.type === "callout") {
        const ico = b.calloutIcon || "💡";
        const txt = htmlToMarkdown(b.html).replace(/\n+/g, " ").trim();
        lines.push(pad + "> " + ico + " " + txt);
      } else if (b.type === "quote") {
        const txt = htmlToMarkdown(b.html).replace(/\n+/g, " ").trim();
        lines.push(pad + "> " + txt);
      } else if (b.type === "checkbox") {
        const txt = htmlToMarkdown(b.html);
        const parts = txt.split("\n");
        lines.push(pad + "- [" + (b.checked ? "x" : " ") + "] " + (parts[0] || ""));
        for (let i = 1; i < parts.length; i++) lines.push(pad + "  " + parts[i]);
      } else if (b.type === "bulleted") {
        const txt = htmlToMarkdown(b.html);
        const parts = txt.split("\n");
        lines.push(pad + "- " + (parts[0] || ""));
        for (let i = 1; i < parts.length; i++) lines.push(pad + "  " + parts[i]);
      } else if (b.type === "numbered") {
        const txt = htmlToMarkdown(b.html);
        const parts = txt.split("\n");
        lines.push(pad + numberedIndex + ". " + (parts[0] || ""));
        for (let i = 1; i < parts.length; i++) lines.push(pad + "  " + parts[i]);
      } else if (b.type === "toggle") {
        const txt = htmlToMarkdown(b.html);
        const parts = txt.split("\n");
        lines.push(pad + "- " + (parts[0] || ""));
        for (let i = 1; i < parts.length; i++) lines.push(pad + "  " + parts[i]);
        if (b.children && b.children.length) {
          const childLines = formatBlocksMarkdown(b.children, pad + "  ", widgetList);
          lines.push.apply(lines, childLines);
        }
      } else if (b.type === "row") {
        if (b.columns && b.columns.length) {
          b.columns.forEach((col, idx) => {
            if (idx > 0) lines.push("");
            const colLines = formatBlocksMarkdown(col, pad, widgetList);
            lines.push.apply(lines, colLines);
          });
        }
      } else if (b.type === "noteref") {
        const target = (widgetList || state.widgets || []).find((x) => x.id === b.refId);
        const refTitle = target ? (target.title || "Adsız Not") : "silinmiş not";
        lines.push(pad + "[[" + refTitle + "]]");
      } else if (b.type === "table" && Array.isArray(b.rows) && b.rows.length) {
        const cleanCell = (s) => htmlToMarkdown(String(s || "")).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
        const head = b.rows[0].map(cleanCell);
        lines.push(pad + "| " + head.join(" | ") + " |");
        lines.push(pad + "| " + head.map(() => "---").join(" | ") + " |");
        for (let r = 1; r < b.rows.length; r++) {
          lines.push(pad + "| " + b.rows[r].map(cleanCell).join(" | ") + " |");
        }
      } else if (b.type === "image") {
        const cap = (b.caption || "Görsel").replace(/[\[\]]/g, "");
        lines.push(pad + "![" + cap + "](inline-image)");
      } else {
        const txt = htmlToMarkdown(b.html || b.content || "");
        if (txt) {
          const parts = txt.split("\n");
          parts.forEach((p) => lines.push(pad + p));
        }
      }
    });

    return lines;
  }

  function formatMonthKey(key) {
    if (!key) return "";
    const parts = key.split("-");
    const year = parts[0];
    const mIdx = parseInt(parts[1], 10);
    const mName = (typeof MONTH_NAMES !== "undefined" && MONTH_NAMES[mIdx]) ? MONTH_NAMES[mIdx] : "";
    return mName + " " + year;
  }

  function formatExportTimestamp(d) {
    const pad = (n) => String(n).padStart(2, "0");
    return pad(d.getDate()) + "." + pad(d.getMonth() + 1) + "." + d.getFullYear() + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }

  function generateExportFileName(title) {
    let s = (title || "").toLowerCase();
    s = s.replace(/ç/g, "c")
         .replace(/ğ/g, "g")
         .replace(/ı/g, "i")
         .replace(/ö/g, "o")
         .replace(/ş/g, "s")
         .replace(/ü/g, "u");
    s = s.replace(/[\/\\:*?"<>|]/g, "");
    s = s.replace(/\s+/g, "-");
    s = s.replace(/-+/g, "-");
    s = s.replace(/^-+|-+$/g, "");
    if (s.length > 60) {
      s = s.slice(0, 60).replace(/-+$/, "");
    }
    if (!s) {
      const now = new Date();
      const pad = (n) => String(n).padStart(2, "0");
      s = "not-" + now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
    }
    return s + ".md";
  }

  function collapseBlankLines(lines) {
    const result = [];
    let blankCount = 0;
    for (let i = 0; i < lines.length; i++) {
      const line = (lines[i] == null ? "" : String(lines[i])).trimEnd();
      if (line === "") {
        blankCount++;
        if (blankCount <= 1) {
          result.push("");
        }
      } else {
        blankCount = 0;
        result.push(line);
      }
    }
    while (result.length && result[0] === "") result.shift();
    while (result.length && result[result.length - 1] === "") result.pop();
    return result;
  }

  function downloadMarkdownFile(filename, content) {
    const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast("İndirildi: " + filename);
  }

  function widgetToMarkdown(w) {
    if (!w) return "";
    const lines = [];

    // Başlık
    lines.push("# " + (w.title || "Adsız Not"));
    lines.push("");

    if (w.type === "text") {
      if (w.blocks && w.blocks.length) {
        const bLines = formatBlocksMarkdown(w.blocks, "", state.widgets);
        lines.push.apply(lines, bLines);
      } else if (w.content) {
        const cLines = htmlToMarkdown(w.content).split("\n");
        lines.push.apply(lines, cLines);
      }
    } else if (w.type === "sticky" || w.type === "generic") {
      if (w.content) {
        const cLines = htmlToMarkdown(w.content).split("\n");
        lines.push.apply(lines, cLines);
      }
    } else if (w.type === "money") {
      const curKey = w.moneyCurrentMonthKey || (new Date().getFullYear() + "-" + new Date().getMonth());
      lines.push("## Güncel Ay (" + formatMonthKey(curKey) + ")");
      lines.push("");

      const entries = w.moneyEntries || [];
      const totalIn = (w.moneyBudget || 0) + entries.filter((e) => e.sign === "+").reduce((s, e) => s + e.amount, 0);
      const totalOut = entries.filter((e) => e.sign === "-").reduce((s, e) => s + e.amount, 0);
      const net = totalIn - totalOut;

      lines.push("- **Bütçe:** " + (w.moneyBudget || 0).toLocaleString("tr-TR"));
      lines.push("- **Net Bakiye:** " + (net >= 0 ? "+" : "") + net.toLocaleString("tr-TR"));
      lines.push("");

      lines.push("| Kalem | Tür | Tutar | Tekrarlayan |");
      lines.push("| --- | --- | --- | --- |");
      if (entries.length === 0) {
        lines.push("| *(Henüz kalem yok)* | | | |");
      } else {
        entries.forEach((e) => {
          const lbl = (e.label || "").replace(/\|/g, "\\|");
          const type = e.sign === "+" ? "Gelir" : "Gider";
          const amt = (e.sign === "+" ? "+" : "-") + (e.amount || 0).toLocaleString("tr-TR");
          const rec = e.recurring ? "Evet" : "Hayır";
          lines.push("| " + lbl + " | " + type + " | " + amt + " | " + rec + " |");
        });
      }
      lines.push("");

      if (w.moneyArchive && Object.keys(w.moneyArchive).length > 0) {
        const archiveKeys = Object.keys(w.moneyArchive).sort((a, b) => {
          const [yA, mA] = a.split("-").map(Number);
          const [yB, mB] = b.split("-").map(Number);
          return (yB * 12 + mB) - (yA * 12 + mA);
        });

        archiveKeys.forEach((k) => {
          const rec = w.moneyArchive[k];
          lines.push("## Arşiv — " + formatMonthKey(k));
          lines.push("");
          lines.push("- **Bütçe:** " + (rec.budget || 0).toLocaleString("tr-TR"));
          lines.push("- **Net Bakiye:** " + (rec.net >= 0 ? "+" : "") + (rec.net || 0).toLocaleString("tr-TR"));
          lines.push("");
          lines.push("| Kalem | Tür | Tutar | Tekrarlayan |");
          lines.push("| --- | --- | --- | --- |");
          const aEntries = rec.entries || [];
          if (aEntries.length === 0) {
            lines.push("| *(Henüz kalem yok)* | | | |");
          } else {
            aEntries.forEach((e) => {
              const lbl = (e.label || "").replace(/\|/g, "\\|");
              const type = e.sign === "+" ? "Gelir" : "Gider";
              const amt = (e.sign === "+" ? "+" : "-") + (e.amount || 0).toLocaleString("tr-TR");
              const r = e.recurring ? "Evet" : "Hayır";
              lines.push("| " + lbl + " | " + type + " | " + amt + " | " + r + " |");
            });
          }
          lines.push("");
        });
      }
    } else if (w.type === "calendar") {
      const srcW = (typeof getCalendarDataSource === "function" ? getCalendarDataSource(w) : null) || w;
      const rawNotes = srcW.calNotes || {};
      const rawExtras = srcW.calExtras || {};
      const allKeysSet = new Set([
        ...Object.keys(rawNotes).filter((k) => (rawNotes[k] || "").trim() !== ""),
        ...Object.keys(rawExtras).filter((k) => (rawExtras[k] || "").trim() !== ""),
      ]);
      const validKeys = Array.from(allKeysSet);
      if (validKeys.length === 0) {
        lines.push("(Takvimde not yok)");
      } else {
        validKeys.sort((a, b) => {
          const [yA, mA, dA] = a.split("-").map(Number);
          const [yB, mB, dB] = b.split("-").map(Number);
          return (yA - yB) || (mA - mB) || (dA - dB);
        });

        validKeys.forEach((key) => {
          const [y, m, d] = key.split("-").map(Number);
          const monthName = (typeof MONTH_NAMES !== "undefined" && MONTH_NAMES[m]) ? MONTH_NAMES[m] : "";
          const catId = (srcW.calNoteCats && srcW.calNoteCats[key]) || "";
          const cats = (srcW.calCategories && srcW.calCategories.length ? srcW.calCategories : (typeof DEFAULT_CAL_CATEGORIES !== "undefined" ? DEFAULT_CAL_CATEGORIES : []));
          const catObj = cats.find((c) => c.id === catId);
          const catSuffix = catObj && catObj.name ? " (" + catObj.name + ")" : "";

          lines.push("### " + d + " " + monthName + " " + y + catSuffix);
          lines.push("");
          if ((rawNotes[key] || "").trim()) lines.push(rawNotes[key].trim());
          if (rawExtras[key] && rawExtras[key].trim()) {
            lines.push("");
            lines.push("**Ekstra:**");
            lines.push(rawExtras[key].trim());
          }
          lines.push("");
        });
      }
    }

    if (w.imageOverlays && w.imageOverlays.length > 0) {
      lines.push("");
      lines.push("> " + w.imageOverlays.length + " görsel bu dosyaya aktarılmadı.");
    }

    lines.push("");
    lines.push("---");
    lines.push("*Pantheon'dan dışa aktarıldı — " + formatExportTimestamp(new Date()) + "*");

    const collapsed = collapseBlankLines(lines);
    return collapsed.join("\n");
  }

  /* ================= Tekil Not Markdown İçe Aktarma ================= */
  function markdownInlineToHtml(text) {
    if (!text) return "";
    let s = escapeHtml(text);
    const codeTokens = [];
    s = s.replace(/`([^`\n]+?)`/g, (_, code) => {
      const idx = codeTokens.length;
      codeTokens.push('<code class="inline-code">' + code + "</code>");
      return "\u0000CODE" + idx + "\u0000";
    });
    const linkTokens = [];
    s = s.replace(/\[(.+?)\]\((https?:\/\/[^\s)"'<>]+)\)/g, (_, label, url) => {
      const idx = linkTokens.length;
      linkTokens.push('<a href="' + url + '" target="_blank" rel="noopener">' + label + "</a>");
      return "\u0000LINK" + idx + "\u0000";
    });
    s = s.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
    s = s.replace(/(^|\s)__([^_\s][^_\n]*?[^_\s]|[^_\s])__(?=$|[\s.,!?;:)])/g, "$1<b>$2</b>");
    s = s.replace(/(^|[^*])\*(?!\s)(.+?)(?<!\s)\*(?=[^*]|$)/g, "$1<i>$2</i>");
    s = s.replace(/(^|\s)_(?!\s)([^_\n]+?)(?<!\s)_(?=$|[\s.,!?;:)])/g, "$1<i>$2</i>");
    s = s.replace(/~~(.+?)~~/g, "<s>$1</s>");
    s = s.replace(/\u0000LINK(\d+)\u0000/g, (_, idx) => linkTokens[Number(idx)] || "");
    s = s.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeTokens[Number(idx)] || "");
    return s;
  }

  function parseMarkdownToBlocks(lines, widgetList) {
    const blocks = [];
    let i = 0;

    while (i < lines.length) {
      const rawLine = lines[i];
      const trimmed = rawLine.trim();

      if (!trimmed) {
        blocks.push({ id: uid("b"), type: "paragraph", html: "", checked: false, children: [] });
        i++;
        continue;
      }

      const indentMatch = rawLine.match(/^(\s*)/);
      const indentLen = indentMatch ? indentMatch[1].length : 0;

      // Fenced code block: ```
      if (trimmed.startsWith("```")) {
        const codeLines = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith("```")) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++; // closing ```
        blocks.push({
          id: uid("b"),
          type: "code",
          html: escapeHtml(codeLines.join("\n")),
          children: []
        });
        continue;
      }

      // Horizontal Divider: --- or ***
      if (/^(---|\*\*\*|___)$/.test(trimmed)) {
        blocks.push({
          id: uid("b"),
          type: "divider",
          html: "",
          children: []
        });
        i++;
        continue;
      }

      // Markdown Table: | col1 | col2 | followed by | --- | --- |
      if (trimmed.startsWith("|") && trimmed.endsWith("|") && i + 1 < lines.length && /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())) {
        const parseRow = (ln) => {
          const inner = ln.trim().slice(1, -1);
          return inner.split(/(?<!\\)\|/).map((c) => markdownInlineToHtml(c.trim().replace(/\\\|/g, "|")));
        };
        const rows = [parseRow(trimmed)];
        i += 2; // skip header and separator
        while (i < lines.length && lines[i].trim().startsWith("|") && lines[i].trim().endsWith("|")) {
          rows.push(parseRow(lines[i]));
          i++;
        }
        const colCount = Math.max(1, rows[0].length);
        const normRows = rows.map((r) => {
          const out = r.slice(0, colCount);
          while (out.length < colCount) out.push("");
          return out;
        });
        blocks.push({
          id: uid("b"),
          type: "table",
          rows: normRows,
          children: []
        });
        continue;
      }

      // Markdown Inline Image: ![caption](url or data:)
      const imgMd = trimmed.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
      if (imgMd && /^(https?:\/\/|data:image\/)/i.test(imgMd[2])) {
        blocks.push({
          id: uid("b"),
          type: "image",
          src: imgMd[2],
          widthPct: 100,
          caption: imgMd[1] || "",
          children: []
        });
        i++;
        continue;
      }

      // Headings: # / ## / ###
      const hMatch = trimmed.match(/^(#{1,3})\s+(.*)$/);
      if (hMatch) {
        const hLevel = hMatch[1].length;
        blocks.push({
          id: uid("b"),
          type: "h" + hLevel,
          html: markdownInlineToHtml(hMatch[2]),
          children: []
        });
        i++;
        continue;
      }

      // Callout / Blockquote: > text
      const calloutMatch = trimmed.match(/^>\s*(?:(💡|⚠️|🔥|✅|📌)\s*)?(.*)$/);
      if (calloutMatch) {
        blocks.push({
          id: uid("b"),
          type: "callout",
          calloutIcon: calloutMatch[1] || "💡",
          html: markdownInlineToHtml(calloutMatch[2]),
          children: []
        });
        i++;
        continue;
      }

      // Checkbox: - [x] or - [ ]
      const cbMatch = trimmed.match(/^-\s*\[([ xX])\]\s*(.*)$/);
      if (cbMatch) {
        const isChecked = cbMatch[1].toLowerCase() === "x";
        const content = cbMatch[2];
        blocks.push({
          id: uid("b"),
          type: "checkbox",
          checked: isChecked,
          html: markdownInlineToHtml(content),
          children: []
        });
        i++;
        continue;
      }

      // Note reference: [[Title]]
      const refMatch = trimmed.match(/^\[\[(.*?)\]\]$/);
      if (refMatch) {
        const refTitle = refMatch[1].trim();
        const target = (widgetList || state.widgets || []).find((w) => (w.title || "").trim().toLowerCase() === refTitle.toLowerCase());
        blocks.push({
          id: uid("b"),
          type: "noteref",
          refId: target ? target.id : null,
          html: target ? "" : "[[silinmiş not]]",
          children: []
        });
        i++;
        continue;
      }

      // Bulleted / Toggle: - text or * text
      const bulletMatch = trimmed.match(/^[-*•]\s+(.*)$/);
      if (bulletMatch) {
        const content = bulletMatch[1];
        const childLines = [];
        let j = i + 1;
        while (j < lines.length) {
          const nextRaw = lines[j];
          if (!nextRaw.trim()) {
            if (j + 1 < lines.length && lines[j + 1].match(/^\s{2,}/)) {
              childLines.push("");
              j++;
              continue;
            } else {
              break;
            }
          }
          const nextIndentMatch = nextRaw.match(/^(\s*)/);
          const nextIndentLen = nextIndentMatch ? nextIndentMatch[1].length : 0;
          if (nextIndentLen > indentLen) {
            childLines.push(nextRaw.replace(new RegExp("^\\s{" + (indentLen + 2) + "}"), ""));
            j++;
          } else {
            break;
          }
        }

        if (childLines.length > 0) {
          const children = parseMarkdownToBlocks(childLines, widgetList);
          blocks.push({
            id: uid("b"),
            type: "toggle",
            collapsed: false,
            html: markdownInlineToHtml(content),
            children: children
          });
          i = j;
        } else {
          blocks.push({
            id: uid("b"),
            type: "bulleted",
            html: markdownInlineToHtml(content),
            children: []
          });
          i++;
        }
        continue;
      }

      // Numbered: 1. text
      const numMatch = trimmed.match(/^\d+\.\s+(.*)$/);
      if (numMatch) {
        blocks.push({
          id: uid("b"),
          type: "numbered",
          html: markdownInlineToHtml(numMatch[1]),
          children: []
        });
        i++;
        continue;
      }

      // Standard paragraph
      blocks.push({
        id: uid("b"),
        type: "paragraph",
        html: markdownInlineToHtml(trimmed),
        children: []
      });
      i++;
    }

    return blocks;
  }

  function parseMarkdownDocument(mdText, fallbackTitle, widgetList) {
    if (!mdText) return { title: fallbackTitle || "Not", blocks: [], contentHtml: "" };

    const rawLines = mdText.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
    const lines = [];

    // Filter out trailing footer & image notes
    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i];
      const trimmed = line.trim();
      if (trimmed === "---") {
        if (i + 1 < rawLines.length && (rawLines[i + 1].includes("Pantheon'dan dışa aktarıldı") || rawLines[i + 1].includes("Not Hub'dan dışa aktarıldı"))) {
          break;
        }
      }
      if (trimmed.startsWith("> ") && trimmed.includes("görsel bu dosyaya aktarılmadı")) {
        continue;
      }
      lines.push(line);
    }

    // Extract title from first # Header line
    let title = fallbackTitle || "";
    let contentStartIdx = 0;
    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (!trimmed) continue;
      if (trimmed.startsWith("# ")) {
        title = trimmed.slice(2).trim();
        contentStartIdx = i + 1;
        break;
      } else {
        break;
      }
    }

    const contentLines = lines.slice(contentStartIdx);
    while (contentLines.length && !contentLines[0].trim()) contentLines.shift();
    while (contentLines.length && !contentLines[contentLines.length - 1].trim()) contentLines.pop();

    const blocks = parseMarkdownToBlocks(contentLines, widgetList);
    const contentHtml = contentLines.map((l) => markdownInlineToHtml(l.trim())).join("<br>");

    return {
      title: title || fallbackTitle || "Not",
      blocks: blocks,
      contentHtml: contentHtml,
      rawLines: contentLines
    };
  }

  function importMarkdownIntoWidget(w, mdText, fileName) {
    if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
    const fallbackTitle = fileName ? fileName.replace(/\.[^/.]+$/, "") : w.title;
    const parsed = parseMarkdownDocument(mdText, fallbackTitle, state.widgets);

    if (parsed.title && parsed.title !== "Not" && parsed.title !== "Adsız Not") {
      w.title = parsed.title;
    }

    const updateWidgetTitleDom = (el) => {
      if (!el) return;
      const nameInp = el.querySelector(".tb-name");
      if (nameInp) {
        nameInp.value = w.title;
        nameInp.size = Math.max(1, (w.title || "").length);
      }
    };

    if (w.type === "text") {
      w.blocks = parsed.blocks && parsed.blocks.length ? parsed.blocks : [makeBlock("paragraph", { html: "" })];
      const el = getWidgetEl(w.id);
      if (el) {
        updateWidgetTitleDom(el);
        const rootEl = el.querySelector(".block-editor-root");
        if (rootEl) rerenderBlockEditor(w, rootEl);
      }
    } else if (w.type === "sticky" || w.type === "generic") {
      w.content = parsed.contentHtml;
      const el = getWidgetEl(w.id);
      if (el) {
        updateWidgetTitleDom(el);
        const contentEl = el.querySelector(w.type === "sticky" ? ".sticky-content" : ".widget-content");
        if (contentEl) contentEl.innerHTML = w.content;
      }
    } else if (w.type === "money") {
      const budgetMatch = mdText.match(/Bütçe:\s*\**\s*([0-9.,]+)/i);
      if (budgetMatch) {
        const numStr = budgetMatch[1].replace(/\./g, "").replace(",", ".");
        w.moneyBudget = parseFloat(numStr) || 0;
      }
      const lines = mdText.split("\n");
      const newEntries = [];
      let inTable = false;
      for (const line of lines) {
        const trimmed = line.trim();
        if (/^##\s+Arşiv/i.test(trimmed)) {
          inTable = false;
          break;
        }
        if (trimmed.startsWith("|") && trimmed.includes("Kalem") && trimmed.includes("Tutar")) {
          inTable = true;
          continue;
        }
        if (inTable) {
          if (!trimmed.startsWith("|")) { inTable = false; continue; }
          if (/^\|[\s:|-]+\|?$/.test(trimmed)) continue;
          const innerRow = trimmed.replace(/^\|/, "").replace(/\|$/, "");
          const cells = innerRow.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
          if (cells.length >= 3) {
            const label = cells[0];
            if (label.includes("Henüz kalem yok")) continue;
            const type = cells[1];
            const rawAmt = cells[2].replace(/[+−\-]/g, "").replace(/\./g, "").replace(",", ".");
            const amount = parseFloat(rawAmt) || 0;
            const sign = type.toLowerCase() === "gider" || cells[2].includes("-") || cells[2].includes("−") ? "-" : "+";
            const recurring = cells.length >= 4 && cells[3].toLowerCase() === "evet";
            newEntries.push({ id: uid("m"), label: label, amount: amount, sign: sign, recurring: recurring });
          }
        }
      }
      if (newEntries.length) w.moneyEntries = newEntries;
      const el = getWidgetEl(w.id);
      updateWidgetTitleDom(el);
      if (el && el._moneyRerender) el._moneyRerender();
    } else if (w.type === "calendar") {
      // Dışa aktarma alt bilgisini (--- / *Pantheon'dan...*) temizle
      const srcW = (typeof getCalendarDataSource === "function" ? getCalendarDataSource(w) : null) || w;
      const cleanedMd = mdText.replace(/\r?\n---\r?\n\*(?:Pantheon|Not Hub)'dan dışa aktarıldı[\s\S]*$/m, "");
      const regex = /###\s+(\d+)\s+([^\s(]+)\s+(\d{4})(?:\s*\(([^)]+)\))?/g;
      let match;
      const notes = srcW.calNotes || {};
      const importedKeys = [];
      while ((match = regex.exec(cleanedMd)) !== null) {
        const day = parseInt(match[1], 10);
        const mName = match[2];
        const year = parseInt(match[3], 10);
        const cat = match[4] || "";
        const mIdx = (typeof MONTH_NAMES !== "undefined" ? MONTH_NAMES.indexOf(mName) : -1);
        if (mIdx !== -1) {
          const key = year + "-" + mIdx + "-" + day;
          const afterIdx = match.index + match[0].length;
          const nextHeaderIdx = cleanedMd.indexOf("### ", afterIdx);
          const chunk = cleanedMd.slice(afterIdx, nextHeaderIdx !== -1 ? nextHeaderIdx : undefined).trim();
          const parts = chunk.split("**Ekstra:**");
          notes[key] = parts[0].trim();
          importedKeys.push(key);
          if (parts[1]) {
            if (!srcW.calExtras) srcW.calExtras = {};
            srcW.calExtras[key] = parts[1].trim();
          }
          if (cat) {
            if (!srcW.calNoteCats) srcW.calNoteCats = {};
            const cats = (srcW.calCategories && srcW.calCategories.length ? srcW.calCategories : (typeof DEFAULT_CAL_CATEGORIES !== "undefined" ? DEFAULT_CAL_CATEGORIES : []));
            const foundCat = cats.find((c) => c.name.toLowerCase() === cat.toLowerCase());
            if (foundCat) srcW.calNoteCats[key] = foundCat.id;
          }
        }
      }
      srcW.calNotes = notes;
      importedKeys.forEach((key) => {
        if (typeof syncCalTextToItems === "function") syncCalTextToItems(srcW, key, notes[key]);
        if (typeof syncCalNoteTimesForKey === "function") syncCalNoteTimesForKey(srcW, key, notes[key]);
      });
      if (typeof syncCalTodayToTodayWidgets === "function") syncCalTodayToTodayWidgets(srcW);
      if (typeof refreshAllCalendarWidgets === "function") refreshAllCalendarWidgets();
      updateWidgetTitleDom(getWidgetEl(w.id));
      if (typeof refreshCalendarIfOpen === "function") refreshCalendarIfOpen();
      if (typeof renderCfpTodayNotes === "function") renderCfpTodayNotes();
      if (window.NHMobile && typeof window.NHMobile.refreshToday === "function") window.NHMobile.refreshToday();
    }

    scheduleSave();
    renderAllNotesList();
    showToast("İçe aktarıldı: " + (fileName || w.title));
  }

  function createWidgetFromMarkdown(mdText, fallbackTitle, spawnPos) {
    if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
    const parsed = parseMarkdownDocument(mdText, fallbackTitle, state.widgets);
    const center = spawnPos || (typeof viewportCenterWorld === "function" ? viewportCenterWorld() : { x: 100, y: 100 });
    const w = makeWidget({
      x: center.x,
      y: center.y,
      type: "text",
      title: parsed.title || fallbackTitle || "Not",
      emoji: "note",
      w: 280,
      h: 320,
      blocks: parsed.blocks && parsed.blocks.length ? parsed.blocks : [makeBlock("paragraph", { html: "" })]
    });
    state.widgets.push(w);
    const el = buildWidgetEl(w);
    el.classList.add("widget-boot");
    canvasInner.appendChild(el);
    scheduleSave();
    renderAllNotesList();
    showToast("Not eklendi: " + (w.title || "Not"));
    return w;
  }

  function fitImageCardToNaturalSize(w, el, dataUrl) {
    if (!dataUrl || !w) return;
    const probe = new Image();
    probe.onload = () => {
      const natW = probe.naturalWidth || 240;
      const natH = probe.naturalHeight || 200;
      const maxW = 360, maxH = 340;
      const minW = 150, minH = 100;
      let dispW = natW;
      let dispH = natH;
      if (dispW > maxW || dispH > maxH) {
        const scale = Math.min(maxW / dispW, maxH / dispH);
        dispW = Math.round(dispW * scale);
        dispH = Math.round(dispH * scale);
      } else if (dispW < minW && dispH < minH) {
        const scale = Math.max(minW / dispW, minH / dispH);
        dispW = Math.min(maxW, Math.round(dispW * scale));
        dispH = Math.min(maxH, Math.round(dispH * scale));
      }
      w.w = Math.max(150, dispW + 16);
      w.h = Math.max(140, dispH + 38 + 38);
      const widgetEl = el || getWidgetEl(w.id);
      if (widgetEl) {
        widgetEl.style.width = w.w + "px";
        widgetEl.style.height = w.h + "px";
      }
      if (typeof renderConnections === "function") renderConnections();
      scheduleSave();
    };
    probe.src = dataUrl;
  }

  function createImageCardWidget(dataUrl, fallbackTitle, spawnPos) {
    if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
    const center = spawnPos || (typeof viewportCenterWorld === "function" ? viewportCenterWorld() : { x: 120, y: 120 });
    const w = makeWidget({
      x: center.x,
      y: center.y,
      type: "image",
      title: fallbackTitle || "Kanıt / Görsel",
      emoji: "image",
      w: 240,
      h: 240,
      imageSrc: dataUrl || null,
      content: "",
      pinned: true,
    });
    state.widgets.push(w);
    const el = buildWidgetEl(w);
    el.classList.add("widget-boot");
    canvasInner.appendChild(el);
    if (dataUrl) fitImageCardToNaturalSize(w, el, dataUrl);
    scheduleSave();
    renderAllNotesList();
    if (typeof renderConnections === "function") renderConnections();
    showToast("Görsel panoya pinlendi: " + (w.title || "Görsel"));
    return w;
  }

  function wireCanvasFileDrop() {
    let lastDropHoverWidget = null;
    function clearDropHover() {
      if (lastDropHoverWidget) {
        lastDropHoverWidget.classList.remove("img-drop-hover");
        lastDropHoverWidget = null;
      }
    }

    window.addEventListener("dragover", (e) => {
      if (document.body.classList.contains("invisible-mode") || document.body.classList.contains("page-calendar-active")) return;
      if (e.dataTransfer && e.dataTransfer.types && Array.from(e.dataTransfer.types).includes("Files")) {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        const hoverW = e.target && e.target.closest ? e.target.closest(".widget") : null;
        if (hoverW !== lastDropHoverWidget) {
          clearDropHover();
          if (hoverW) {
            hoverW.classList.add("img-drop-hover");
            lastDropHoverWidget = hoverW;
          }
        }
      }
    });

    window.addEventListener("dragleave", (e) => {
      if (e.relatedTarget === null) clearDropHover();
    });

    window.addEventListener("drop", (e) => {
      clearDropHover();
      if (document.body.classList.contains("invisible-mode") || document.body.classList.contains("page-calendar-active")) {
        e.preventDefault();
        return;
      }
      let files = e.dataTransfer ? e.dataTransfer.files : null;
      if (!files || !files.length) {
        if (e.dataTransfer && e.dataTransfer.items) {
          files = Array.from(e.dataTransfer.items)
            .filter((item) => item.kind === "file")
            .map((item) => item.getAsFile())
            .filter(Boolean);
        }
      }
      if (!files || !files.length) return;

      const fileList = Array.from(files);
      const mdFiles = fileList.filter((f) => {
        const name = (f.name || "").toLowerCase();
        return name.endsWith(".md") || name.endsWith(".markdown") || name.endsWith(".txt");
      });
      const imgFiles = fileList.filter((f) => {
        const name = (f.name || "").toLowerCase();
        const type = (f.type || "").toLowerCase();
        return type.startsWith("image/") || /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(name);
      });
      if (!mdFiles.length && !imgFiles.length) return;

      if (e.target && e.target.closest && e.target.closest("#all-notes-panel")) return;

      e.preventDefault();
      e.stopPropagation();

      const dropWorld = (typeof worldPointFromClient === "function") ? worldPointFromClient(e.clientX, e.clientY) : { x: e.clientX, y: e.clientY };

      mdFiles.forEach((file, idx) => {
        const reader = new FileReader();
        reader.onload = () => {
          const content = String(reader.result || "");
          const trimmed = content.trim();
          const lowerName = (file.name || "").toLowerCase();
          // Yedek dosyası (hafiza.txt / not-hub-yedek.txt) bırakıldıysa metin notu yapmak yerine içe aktarmaya yönlendir
          if (
            trimmed.indexOf("[NOT_HUB_STATE_JSON_START]") !== -1 ||
            trimmed.startsWith("NH2:") ||
            lowerName === "hafiza.txt" ||
            lowerName.startsWith("pantheon-yedek") ||
            lowerName.startsWith("not-hub-yedek")
          ) {
            if (typeof importData === "function") importData(file);
            return;
          }
          const spawnPos = {
            x: dropWorld.x + idx * 30,
            y: dropWorld.y + idx * 30
          };
          createWidgetFromMarkdown(content, file.name.replace(/\.[^/.]+$/, ""), spawnPos);
        };
        reader.readAsText(file, "utf-8");
      });

      const targetWidgetEl = e.target && e.target.closest ? e.target.closest(".widget") : null;
      const targetWidget = targetWidgetEl ? getWidgetById(targetWidgetEl.dataset.id) : null;

      imgFiles.forEach((file, idx) => {
        const targetLocked = !!(targetWidget && (targetWidget.locked || (typeof isNoteLocked === "function" && isNoteLocked(targetWidget))));
        if (targetWidget && targetWidget.type === "image" && !targetLocked) {
          fileToDataURL(file).then((dataUrl) => {
            if (typeof pushUndoSnapshot === "function") pushUndoSnapshot();
            targetWidget.imageSrc = dataUrl;
            if (!targetWidget.title || targetWidget.title === "Kanıt / Görsel" || targetWidget.title === "Görsel Kartı") {
              targetWidget.title = file.name.replace(/\.[^/.]+$/, "");
            }
            const imgEl = targetWidgetEl.querySelector(".image-card-img");
            const emptyEl = targetWidgetEl.querySelector(".image-card-empty");
            const chBtn = targetWidgetEl.querySelector(".image-card-change-btn");
            const rmBtn = targetWidgetEl.querySelector(".image-card-remove-btn");
            if (imgEl) { imgEl.src = dataUrl; imgEl.style.display = "block"; }
            if (emptyEl) emptyEl.style.display = "none";
            if (chBtn) chBtn.style.display = "flex";
            if (rmBtn) rmBtn.style.display = "flex";
            const tbName = targetWidgetEl.querySelector(".tb-name");
            if (tbName) {
              tbName.value = targetWidget.title;
              tbName.size = Math.max(1, targetWidget.title.length);
            }
            fitImageCardToNaturalSize(targetWidget, targetWidgetEl, dataUrl);
            scheduleSave();
            renderAllNotesList();
          });
        } else if (targetWidget && targetWidgetEl && !targetLocked && targetWidget.type !== "spotify" && typeof addImageOverlayToWidget === "function") {
          const wRect = targetWidgetEl.getBoundingClientRect();
          const dropLocalPos = {
            x: Math.max(0, e.clientX - wRect.left),
            y: Math.max(0, e.clientY - wRect.top - 36),
          };
          addImageOverlayToWidget(targetWidget, targetWidgetEl, file, dropLocalPos).then(() => {
            showToast("Resim widget'a yapıştırıldı (boyutlandırınca birlikte hareket eder)");
          });
        } else if (targetLocked) {
          showToast("Kilitli widget üzerine görsel bırakılamaz");
        } else {
          fileToDataURL(file).then((dataUrl) => {
            const spawnPos = {
              x: dropWorld.x + idx * 30,
              y: dropWorld.y + idx * 30
            };
            createImageCardWidget(dataUrl, file.name.replace(/\.[^/.]+$/, ""), spawnPos);
          });
        }
      });
    });
  }

  const ICON = {
    bell: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/></svg>',
    download: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3"/></svg>',
    upload: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg>',
    plus: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    pencil: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l4-1 11-11-3-3L5 16l-1 4z"/><path d="M14 6l3 3"/></svg>',
    gear: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/></svg>',
    eye: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    close: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    minus: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>',
    more: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="19" cy="12" r="1.3" fill="currentColor"/></svg>',
    magnet: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3v8a6 6 0 0012 0V3M6 8h4M14 8h4"/></svg>',
    copy: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 012-2h8"/></svg>',
    lock: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/></svg>',
    unlock: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 017.5-2"/></svg>',
    note: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg>',
    check: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 12l3 3 5-6"/></svg>',
    calendar: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
    money: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 12h.01M18 12h.01"/></svg>',
    clock: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    timepie: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M21.21 15.89A10 10 0 118 2.83"/><path d="M22 12A10 10 0 0012 2v10z"/></svg>',
    countdown: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14M5 21h14M7 3v4l5 5 5-5V3M7 21v-4l5-5 5 5v4"/></svg>',
    today: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>',
    sticky: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 3H5a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2V8.5L15.5 3z"/><path d="M15 3v6h6"/></svg>',
    target: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/></svg>',
    bulb: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 22h4M15.09 14c.18-.98.65-1.74 1.41-2.5A6 6 0 106 8c0 1.33.47 2.52 1.5 3.5.76.76 1.23 1.52 1.41 2.5"/></svg>',
    star: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
    palette: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2a10 10 0 00-10 10c0 5.52 4.48 10 10 10 1.38 0 2.5-1.12 2.5-2.5 0-.62-.23-1.2-.62-1.64-.38-.42-.63-.97-.63-1.61 0-1.38 1.12-2.5 2.5-2.5H16c3.31 0 6-2.69 6-6 0-4.96-4.48-9-10-9z"/></svg>',
    pin: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17v5M9 10.76a2 2 0 01-1.11 1.79l-1.78.9A2 2 0 005 15.24V16h14v-.76a2 2 0 00-1.11-1.79l-1.78-.9A2 2 0 0115 10.76V6a1 1 0 011-1h.5a.5.5 0 00.5-.5v-1a.5.5 0 00-.5-.5h-9a.5.5 0 00-.5.5v1a.5.5 0 00.5.5H8a1 1 0 011 1v4.76z"/></svg>',
    flame: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 14.5A2.5 2.5 0 0011 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 11-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 002.5 2.5z"/></svg>',
    folder: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/></svg>',
    archive: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="4" width="20" height="5" rx="1"/><path d="M4 9v9a2 2 0 002 2h12a2 2 0 002-2V9M10 13h4"/></svg>',
    trash: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/></svg>',
    save: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>',
    highlighter: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 11l-6 6v3h9l3-3"/><path d="M22 12l-4.6 4.6a2 2 0 01-2.8 0l-5.2-5.2a2 2 0 010-2.8L14 4"/></svg>',
    eraser: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 20H7L3 16c-.8-.8-.8-2 0-2.8L13.4 2.8c.8-.8 2-.8 2.8 0L21.2 7.8c.8.8.8 2 0 2.8L12 20"/></svg>',
    stamp: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21h14M6 17h12a2 2 0 002-2v-1H4v1a2 2 0 002 2zM9 14v-3a3 3 0 116 0v3"/></svg>',
    link: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71"/></svg>',
    repeat: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 014-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 01-4 4H3"/></svg>',
    history: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/></svg>',
    undo: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 015.5 5.5v0a5.5 5.5 0 01-5.5 5.5H11"/></svg>',
    sliders: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>',
    image: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>',
    rocket: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 00-2.91-.09z"/><path d="M12 15l-3-3a22 22 0 012-3.95A12.88 12.88 0 0122 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 01-4 2z"/></svg>',
    code: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>',
    bookmark: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z"/></svg>',
    spotify: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 14.8c2.7-1.1 5.6-.9 8 .5"/><path d="M7.3 11.8c3.3-1.3 6.9-1.1 9.8.6"/><path d="M6.7 8.8c3.9-1.5 8.3-1.2 11.6.7"/></svg>',
    weather: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v2M4.93 4.93l1.41 1.41M20 12h2M17.66 6.34l1.41-1.41"/><path d="M16 10a4 4 0 00-7.46-1.78"/><path d="M7 19h10a4 4 0 000-8h-1.26A5 5 0 106 16.5"/></svg>',
    bookmarks: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z"/></svg>',
    series: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="7" width="20" height="15" rx="2"/><polyline points="17 2 12 7 7 2"/></svg>',
    box: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/></svg>',
  };

  // Eski kaydedilmiş emoji anahtarlarını da otomatik SVG ikona çeviren harita
  const LEGACY_EMOJI_TO_ICON = {
    "📝": "note", "✨": "star", "✅": "check", "📅": "calendar", "💰": "money",
    "⏰": "clock", "🕐": "clock", "⏱️": "timepie", "⏳": "countdown", "🌅": "today",
    "🗒️": "sticky", "🖊️": "pencil", "◻️": "box", "🎯": "target", "🔒": "lock",
    "💡": "bulb", "⭐": "star", "🎨": "palette", "📌": "pin", "🔥": "flame",
    "📁": "folder", "🚀": "rocket", "🎵": "spotify", "🎧": "spotify",
  };

  function getWidgetIconHtml(keyOrEmoji, typeFallback) {
    let key = LEGACY_EMOJI_TO_ICON[keyOrEmoji] || keyOrEmoji;
    if (!ICON[key]) {
      const typeMap = {
        text: "note", calendar: "calendar", timepie: "timepie", clock: "clock",
        money: "money", habit: "check", countdown: "countdown", today: "today",
        sticky: "sticky", pensettings: "pencil", image: "image", spotify: "spotify", weather: "weather", bookmarks: "bookmarks", series: "series", generic: "box",
      };
      key = typeMap[typeFallback] || "note";
    }
    return ICON[key] || ICON.note;
  }

  const ICON_CHOICES = [
    "note", "check", "calendar", "money", "clock", "bell", "timepie",
    "countdown", "today", "sticky", "pencil", "target", "bulb",
    "star", "palette", "pin", "flame", "folder", "rocket",
    "code", "bookmark", "lock", "archive", "image", "spotify", "box",
  ];
  const DETACH_THRESHOLD = 28;
  const SNAP_THRESHOLD = 10;
  const NARROW_WIDTH = 190;
  const WIDGET_DRAG_MARGIN = 150; // görünür alanın bu kadar dışına kadar sürüklenebilir
