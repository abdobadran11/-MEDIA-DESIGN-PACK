/* print-studio.js — A4 print documents (economical white/ink mode) with PDF
   through the browser print pipeline. No server-side rendering. */
'use strict';

(function () {
  const U = window.MediaPackUtil;
  const ST = window.MediaPackStorage;
  const $ = (id) => document.getElementById(id);

  const today = () => new Date().toISOString().slice(0, 10);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const normalize = (d = {}) => ({
    size: d.size === "landscape" ? "landscape" : "portrait",
    margins: Math.max(5, Math.min(40, Number(d.margins) || 15)),
    economical: d.economical !== false,
    org: String(d.org ?? "").slice(0, 200),
    title: String(d.title ?? "").slice(0, 200),
    ref: String(d.ref ?? "").slice(0, 100),
    date: String(d.date ?? "").slice(0, 100),
    body: String(d.body ?? "").slice(0, 20000),
    sign: String(d.sign ?? "").slice(0, 200),
    sign2: String(d.sign2 ?? "").slice(0, 200),
    rows: Math.max(0, Math.min(40, Number(d.rows) || 0)),
    cols: Math.max(0, Math.min(12, Number(d.cols) || 0))
  });

  const defaults = () => ({
    size: "portrait",
    margins: 15,
    economical: true,
    org: "الجهة المسؤولة",
    title: "مذكرة داخلية",
    ref: "2026/001",
    date: today(),
    body: "يُفتح هذا المستند للمراجعة والتعديل. يُحفظ محلياً ويمكن طباعته أو تصديره بصيغة PDF.",
    sign: "",
    sign2: "",
    rows: 0,
    cols: 0
  });

  let doc = defaults();

  function sizeCss() {
    return doc.size === "landscape" ? "297mm 210mm" : "210mm 297mm";
  }

  function buildHtml() {
    const m = Math.max(5, Number(doc.margins) || 15);
    const econ = !!doc.economical;
    const ink = econ ? "#000" : "#111";
    const soft = econ ? "#000" : "#333";
    const headBg = econ ? "#fff" : "#eef1f6";
    const headBorder = econ ? "#000" : "#061344";
    const tableHead = econ ? "#fff" : "#e7ebf1";
    const rows = Math.max(0, Math.min(40, Number(doc.rows) || 0));
    const cols = Math.max(0, Math.min(12, Number(doc.cols) || 0));
    let table = "";
    if (rows > 0 && cols > 0) {
      const heads = Array.from({ length: cols }, (_, i) => `<th>عمود ${i + 1}</th>`).join("");
      let body = "";
      for (let r = 0; r < rows; r++) {
        body += "<tr>" + Array.from({ length: cols }, () => "<td>&nbsp;</td>").join("") + "</tr>";
      }
      table = `<table class="doc-table"><thead><tr>${heads}</tr></thead><tbody>${body}</tbody></table>`;
    }
    return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<title>${esc(U.safeFilename(doc.title, "مستند"))}</title>
<base href="${location.href}">
<style>
@font-face{font-family:'Cairo';src:url('fonts/Cairo-400.ttf') format('truetype');font-weight:400;font-display:block}
@font-face{font-family:'Cairo';src:url('fonts/Cairo-700.ttf') format('truetype');font-weight:700;font-display:block}
@font-face{font-family:'Cairo';src:url('fonts/Cairo-900.ttf') format('truetype');font-weight:900;font-display:block}
@page{size:${sizeCss()};margin:0}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#fff;color:${ink};font-family:Cairo,"Noto Sans Arabic",Arial,sans-serif}
.sheet{width:${sizeCss().split(" ")[0]};height:${sizeCss().split(" ")[1]};margin:0 auto;padding:${m}mm;background:${econ ? "#fff" : "#fff"};color:${ink};display:flex;flex-direction:column}
.doc-head{background:${headBg};border-bottom:${econ ? "2px solid #000" : "2px solid #061344"};padding:10px 14px;margin:-${m}mm calc(-${m}mm) 12px;display:flex;justify-content:space-between;gap:16px;align-items:flex-start}
.doc-org{font-size:13pt;font-weight:900;${econ ? "" : "color:#061344"}}
.doc-title{font-size:21pt;font-weight:900;margin:6px 0 2px}
.doc-meta{font-size:10pt;color:${soft}}
.doc-body{flex:1;font-size:12pt;line-height:1.95;white-space:pre-line;direction:rtl;text-align:right}
.doc-table{width:100%;border-collapse:collapse;margin:14px 0;font-size:10.5pt}
.doc-table th,.doc-table td{border:1px solid ${econ ? "#000" : "#555"};padding:7px 9px;text-align:right;vertical-align:top}
.doc-table thead th{background:${tableHead};font-weight:900}
.doc-sign{display:flex;justify-content:space-between;gap:24px;margin-top:auto;padding-top:28px;font-size:11pt;direction:rtl}
.doc-sign .line{border-top:1px solid ${econ ? "#000" : "#333"};padding-top:6px;min-width:200px;text-align:center}
.doc-foot{margin-top:10px;border-top:1px solid ${econ ? "#000" : "#aaa"};padding-top:6px;font-size:8.5pt;color:${soft};text-align:center}
</style></head>
<body><div class="sheet">
  <div class="doc-head">
    <div>
      <div class="doc-org">${esc(doc.org)}</div>
      <div class="doc-title">${esc(doc.title)}</div>
      <div class="doc-meta">المرجع: ${esc(doc.ref || "—")} · التاريخ: ${esc(doc.date || "—")}</div>
    </div>
  </div>
  <div class="doc-body">${esc(doc.body)}</div>
  ${table}
  <div class="doc-sign">
    <div class="line">${esc(doc.sign || "الاسم والتوقيع")}</div>
    <div class="line">${esc(doc.sign2 || "الصفة")}</div>
  </div>
  <div class="doc-foot">مستند إداري · أُنتج من استوديو MEDIAPACK · الخطة ${econ ? "اقتصادية (أبيض/أقل حبر)" : "واضحة"}</div>
</div></body></html>`;
  }

  function render() {
    const frame = $("printDocFrame");
    if (!frame) return;
    frame.srcdoc = buildHtml();
  }

  let modal = null;
  function openPrintModal() {
    if (modal) modal.remove();
    modal = document.createElement("div");
    modal.className = "modal";
    modal.innerHTML = `<div class="modal-box">
      <div class="modal-head"><strong>طباعة / PDF — A4</strong><button id="printDocClose" class="ghost">إغلاق</button></div>
      <div class="modal-body"><iframe id="printDocModalFrame" title="معاينة الطباعة" style="width:100%;height:72vh;border:1px solid var(--line);border-radius:10px;background:#fff"></iframe></div>
      <div class="modal-foot"><span class="mini" style="flex:1">اختر Print ثم Save as PDF.</span><button id="printDocDo" class="primary">طباعة / حفظ PDF</button></div>
    </div>`;
    document.body.append(modal);
    const frame = modal.querySelector("#printDocModalFrame");
    frame.srcdoc = buildHtml();
    modal.querySelector("#printDocClose").onclick = () => modal.remove();
    modal.querySelector("#printDocDo").onclick = () => {
      frame.contentWindow.focus();
      frame.contentWindow.print();
    };
    modal.addEventListener("click", (e) => { if (e.target === modal) modal.remove(); });
  }

  function updateFromInputs() {
    doc = {
      size: $("printSize").value,
      margins: Number($("printMargins").value),
      economical: $("printEconomical").checked,
      org: $("docOrg").value,
      title: $("docTitle").value,
      ref: $("docRef").value,
      date: $("docDate").value,
      body: $("docBody").value,
      sign: $("docSign").value,
      sign2: $("docSign2").value,
      rows: Number($("docRows").value),
      cols: Number($("docCols").value)
    };
    doc = normalize(doc);
    render();
  }

  function saveLocal() {
    updateFromInputs();
    ST.saveMeta("mediapack.printDoc", doc).then(() => U.toast("تم حفظ المستند محلياً.", "ok")).catch((e) => U.toast("تعذر الحفظ: " + e.message, "danger"));
  }

  function reset() {
    doc = defaults();
    $("printSize").value = doc.size;
    $("printMargins").value = doc.margins;
    $("printEconomical").checked = doc.economical;
    $("docOrg").value = doc.org;
    $("docTitle").value = doc.title;
    $("docRef").value = doc.ref;
    $("docDate").value = doc.date;
    $("docBody").value = doc.body;
    $("docSign").value = doc.sign;
    $("docSign2").value = doc.sign2;
    $("docRows").value = doc.rows;
    $("docCols").value = doc.cols;
    render();
    U.toast("تمت استعادة النموذج.", "ok");
  }

  async function init() {
    const saved = await ST.loadMeta("mediapack.printDoc").catch(() => null);
    if (saved && typeof saved === "object") {
      doc = normalize({ ...defaults(), ...saved });
      $("printSize").value = doc.size;
      $("printMargins").value = doc.margins;
      $("printEconomical").checked = doc.economical;
      $("docOrg").value = doc.org;
      $("docTitle").value = doc.title;
      $("docRef").value = doc.ref;
      $("docDate").value = doc.date;
      $("docBody").value = doc.body;
      $("docSign").value = doc.sign;
      $("docSign2").value = doc.sign2;
      $("docRows").value = doc.rows;
      $("docCols").value = doc.cols;
    }
    render();
    const debounced = U.wait ? U.debounce ? U.debounce(updateFromInputs, 250) : updateFromInputs : updateFromInputs;
    ["printSize", "printMargins", "printEconomical", "docOrg", "docTitle", "docRef", "docDate", "docBody", "docSign", "docSign2", "docRows", "docCols"].forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener("input", debounced);
      el.addEventListener("change", debounced);
    });
    $("printUpdate").addEventListener("click", updateFromInputs);
    $("printSave").addEventListener("click", saveLocal);
    $("printReset").addEventListener("click", reset);
    $("printPdf").addEventListener("click", openPrintModal);
  }

  window.MediaPackPrint = { init, buildHtml, defaults, getDoc: () => doc };
})();