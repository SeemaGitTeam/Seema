(function () {
  "use strict";
  var doc = document.documentElement, $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  $$("[data-copy]").forEach(function (b) { b.addEventListener("click", function () { var t = $(b.dataset.copy); navigator.clipboard.writeText(t ? t.textContent : b.dataset.copy).then(function () { var l = $("span", b) || b, o = l.textContent; l.textContent = b.dataset.done; setTimeout(function () { l.textContent = o; }, 1800); }); }); });
  /* ---------- 10. Enquiry form ---------- */
  var form = $("#enquiry");
  if (form) {
    var status = $("#enquiry-status"), summary = $("#enquiry-summary"), mailLink = $("#enquiry-mail");
    var msgs = JSON.parse(form.dataset.msgs || "{}");
    var openedAt = Date.now();
    var setErr = function (f, m) {
      var wrap = f.closest(".fld"), out = wrap && wrap.querySelector(".err");
      if (wrap) wrap.classList.toggle("has-error", !!m);
      if (out) out.textContent = m || "";
      f.setAttribute("aria-invalid", m ? "true" : "false");
    };
    var validate = function () {
      var ok = true, first = null;
      ["name", "email", "phone", "message"].forEach(function (id) {
        var f = form.elements[id], v = (f.value || "").trim(), m = "", digits = v.replace(/\D/g, "").length;
        if (id === "phone") m = v && (!/^[+\d\s().\-]+$/.test(v) || digits < 8 || digits > 15) ? msgs.phone : "";
        else if (!v) m = msgs.required;
        else if (id === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) m = msgs.email;
        else if (id === "message" && v.length < 20) m = msgs.short;
        setErr(f, m); if (m) { ok = false; first = first || f; }
      });
      if (first) first.focus();
      return ok;
    };
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!validate()) return;
      var d = new FormData(form);
      var lines = [
        msgs.l_name + ": " + d.get("name"), msgs.l_company + ": " + (d.get("company") || "—"),
        msgs.l_email + ": " + d.get("email"), msgs.l_phone + ": " + (d.get("phone") || "—"),
        msgs.l_services + ": " + (d.getAll("services").join(", ") || "—"), msgs.l_budget + ": " + (d.get("budget") || "—"),
        msgs.l_timeline + ": " + (d.get("timeline") || "—"), msgs.l_lang + ": " + (d.get("lang") || "—"), "", d.get("message")
      ].join("\n");
      var ready = function () {
        $("[data-sent]", status).hidden = true; $("[data-ready]", status).style.display = "grid";
        summary.textContent = lines;
        mailLink.href = "mailto:hello@seema.qa?subject=" + encodeURIComponent(msgs.subject + " — " + d.get("name")) + "&body=" + encodeURIComponent(lines);
        status.hidden = false; status.focus();
      };
      if (form.dataset.endpoint) {
        /* Seema One checks these: time to fill in (bots are instant), the page, and the visit's source */
        var q = new URLSearchParams(location.search), first = {};
        try { first = JSON.parse(sessionStorage.getItem("s1v") || "{}"); } catch (err) {}
        /* Seema One knows seven service groups: send the group, and keep the exact choice in the message */
        var picked = $$('input[name="services"]:checked', form), groups = [];
        d.delete("services");
        picked.forEach(function (x) { if (groups.indexOf(x.dataset.g) < 0) { groups.push(x.dataset.g); d.append("services", x.dataset.g); } });
        if (picked.length) d.set("message", msgs.l_services + ": " + picked.map(function (x) { return x.value; }).join(", ") + "\n\n" + d.get("message"));
        d.set("elapsed", String(Date.now() - openedAt));
        d.set("page", location.href.split("#")[0]);
        ["utm_source", "utm_medium", "utm_campaign"].forEach(function (k) { d.set(k, q.get(k) || first[k] || ""); });
        var btn = form.querySelector('[type="submit"]');
        btn.disabled = true;
        fetch(form.dataset.endpoint, { method: "POST", body: d, headers: { Accept: "application/json" } })
          .then(function (r) {
            if (r.ok) { $("[data-sent]", status).hidden = false; $("[data-ready]", status).style.display = "none"; status.hidden = false; status.focus(); form.reset(); return; }
            if (r.status !== 400) throw new Error();
            /* a field Seema One refused: show it on the form, never the email fallback */
            return r.json().then(function (body) {
              var first = null;
              Object.keys((body && body.fields) || {}).forEach(function (k) {
                var f = form.elements[k], wrap = f && f.closest && f.closest(".fld");
                if (!wrap || !wrap.querySelector(".err")) return;  /* list choices have no message slot */
                var why = body.fields[k];
                setErr(f, why === "required" ? msgs.required : k === "email" ? msgs.email : k === "phone" ? msgs.phone
                  : k === "message" && why === "short" ? msgs.short : (msgs.invalid || msgs.required));
                first = first || f;
              });
              if (!first) throw new Error();
              first.focus();
            });
          })
          .catch(ready)
          .then(function () { btn.disabled = false; });
      } else ready();
    });
  }

  /* ---------- 11. Careers: open positions from Seema One, application with the CV ---------- */
  var apply = $("#apply");
  if (apply) {
    var am = JSON.parse(apply.dataset.msgs || "{}");
    var jobsBox = $("#jobs"), jobsNote = $("#jobs-note"), koBox = $("#ko"), koSet = $("#ko-set");
    var aStatus = $("#apply-status"), aOpened = Date.now(), jobQs = { general: [] };
    var CV_EXT = /\.(pdf|docx?)$/i, CV_MAX = 5 * 1024 * 1024;
    var el = function (tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
    var wrapOf = function (k) {
      var w = apply.querySelector('[data-f="' + k + '"]'), f = apply.elements[k];
      return w || (f && f.closest ? f.closest(".fld") : null);
    };
    var aErr = function (k, m) {
      var w = wrapOf(k), out = w && w.querySelector(".err");
      if (!w) return false;
      w.classList.toggle("has-error", !!m);
      if (out) out.textContent = m || "";
      $$("input, textarea", w).forEach(function (f) { f.setAttribute("aria-invalid", m ? "true" : "false"); });
      return true;
    };
    var posVal = function () { var c = apply.querySelector('input[name="position"]:checked'); return c ? c.value : ""; };
    var focusFirst = function (k) { var w = wrapOf(k), f = w && $("input, textarea", w); if (f) f.focus(); };
    var renderKo = function () {
      var pos = posVal(), qs = jobQs[pos] || [];
      koBox.textContent = "";
      qs.forEach(function (q) {
        var name = "ko_" + q.id, w = el("div", "fld"), chips = el("div", "chips");
        w.setAttribute("data-f", name);
        var p = el("p", "kq", (doc.lang === "ar" ? q.ar : q.en) || q.en); p.id = name + "-q";
        chips.setAttribute("role", "radiogroup"); chips.setAttribute("aria-labelledby", p.id);
        ["yes", "no"].forEach(function (v) {
          var l = el("label", "chip"), i = el("input"); i.type = "radio"; i.name = name; i.value = v;
          l.appendChild(i); l.appendChild(el("span", "", am[v])); chips.appendChild(l);
        });
        w.appendChild(p); w.appendChild(chips); w.appendChild(el("p", "err")); koBox.appendChild(w);
      });
      koSet.hidden = !qs.length;
      $("[data-n4]", apply).textContent = qs.length ? (doc.lang === "ar" ? "٠٤" : "04") : (doc.lang === "ar" ? "٠٣" : "03");
    };
    apply.addEventListener("change", function (e) {
      if (e.target.name === "position") { aErr("position", ""); renderKo(); }
      else if (e.target.name && e.target.name.indexOf("ko_") === 0) aErr(e.target.name, "");
    });
    var general = $(".job--general", jobsBox);
    fetch(apply.dataset.jobs, { headers: { Accept: "application/json" } })
      .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
      .then(function (data) {
        jobQs.general = (data.general && data.general.questions) || [];
        (data.jobs || []).forEach(function (j) {
          jobQs[String(j.id)] = j.questions || [];
          var l = el("label", "job"), i = el("input"), c = el("span", "jc");
          i.type = "radio"; i.name = "position"; i.value = String(j.id);
          c.appendChild(el("span", "jn", j.name));
          var meta = [j.department, j.type].filter(Boolean).join(" · ");
          if (meta) c.appendChild(el("span", "jm", meta));
          if (j.summary) c.appendChild(el("span", "js", j.summary));
          l.appendChild(i); l.appendChild(c); jobsBox.insertBefore(l, general);
        });
        jobsNote.textContent = (data.jobs || []).length ? "" : am.none;
        var want = new URLSearchParams(location.search).get("position");
        var pick = want && apply.querySelector('input[name="position"][value="' + want.replace(/[^\w-]/g, "") + '"]');
        if (pick) pick.checked = true;
        renderKo();
      })
      .catch(function () { jobsNote.textContent = am.failed; });

    var aValidate = function () {
      var bad = [], E = apply.elements;
      var check = function (k, m) { aErr(k, m); if (m) bad.push(k); };
      check("position", posVal() ? "" : am.position);
      var name = E.name.value.trim(), email = E.email.value.trim(), phone = E.phone.value.trim(), li = E.linkedin.value.trim();
      var digits = phone.replace(/\D/g, "").length;
      check("name", name.length < 2 ? am.required : "");
      check("email", !email ? am.required : !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? am.email : "");
      check("phone", !phone ? am.required : (!/^[+\d\s().\-]+$/.test(phone) || digits < 8 || digits > 15) ? am.phone : "");
      check("linkedin", li && !/^https?:\/\/([a-z]{2,3}\.)?linkedin\.com\/\S+$/i.test(li) ? am.linkedin : "");
      (jobQs[posVal()] || []).forEach(function (q) { check("ko_" + q.id, E["ko_" + q.id].value ? "" : am.answer); });
      var file = E.cv.files && E.cv.files[0];
      check("cv", !file ? am.cv_required : !CV_EXT.test(file.name) ? am.cv_type : file.size > CV_MAX ? am.cv_large : "");
      check("message", E.message.value.length > 4000 ? am.long : "");
      check("consent", E.consent.checked ? "" : am.consent);
      if (bad.length) focusFirst(bad[0]);
      return !bad.length;
    };
    var showStatus = function (sent) {
      $("[data-sent]", aStatus).hidden = !sent; $("[data-fail]", aStatus).hidden = sent;
      aStatus.hidden = false; aStatus.focus();
    };
    apply.addEventListener("submit", function (e) {
      e.preventDefault();
      aStatus.hidden = true;
      if (!aValidate()) return;
      var d = new FormData(apply), q = new URLSearchParams(location.search), first = {};
      try { first = JSON.parse(sessionStorage.getItem("s1v") || "{}"); } catch (err) {}
      d.set("elapsed", String(Date.now() - aOpened));
      d.set("page", location.href.split("#")[0]);
      ["utm_source", "utm_medium", "utm_campaign"].forEach(function (k) { d.set(k, q.get(k) || first[k] || ""); });
      var picked = apply.querySelector('input[name="position"]:checked'), role = picked ? $(".jn", picked.parentNode).textContent : "";
      $("#apply-mail").href = "mailto:hello@seema.qa?subject=" + encodeURIComponent(am.subject + " — " + role + " — " + d.get("name"));
      var btn = apply.querySelector('[type="submit"]');
      btn.disabled = true;
      fetch(apply.dataset.endpoint, { method: "POST", body: d, headers: { Accept: "application/json" } })
        .then(function (r) {
          if (r.ok) {
            showStatus(true);
            apply.reset();
            renderKo();
            return;
          }
          if (r.status !== 400 && r.status !== 413) throw new Error();
          /* a field Seema One refused: show it on the form */
          return r.json().then(function (body) {
            var bad = [];
            Object.keys((body && body.fields) || {}).forEach(function (k) {
              var why = body.fields[k];
              var m = k === "cv" ? (am["cv_" + why] || am.cv_type)
                : k.indexOf("ko_") === 0 ? am.answer
                : (k === "position" || k === "consent" || k === "linkedin") ? am[k]
                : why === "required" ? am.required : k === "email" ? am.email : k === "phone" ? am.phone
                : k === "message" ? am.long : am.invalid;
              if (aErr(k, m)) bad.push(k);
            });
            if (!bad.length) throw new Error();
            focusFirst(bad[0]);
          });
        })
        .catch(function () { showStatus(false); })
        .then(function () { btn.disabled = false; });
    });
  }
})();

/* Anonymous visit count for Seema One: no cookies, no identifier. */
(function () {
  "use strict";
  var ENDPOINT = "https://erp.seema.qa/seema/visit";
  if (!navigator.sendBeacon || navigator.globalPrivacyControl || navigator.doNotTrack === "1") return;
  if (!/^(www\.)?seema\.qa$/.test(location.hostname)) return;
  var first = null, entry = false;
  try { first = JSON.parse(sessionStorage.getItem("s1v") || "null"); } catch (e) {}
  if (!first) {
    var q = new URLSearchParams(location.search);
    first = { referrer: document.referrer || "", utm_source: q.get("utm_source") || "",
              utm_medium: q.get("utm_medium") || "", utm_campaign: q.get("utm_campaign") || "" };
    entry = true;
    try { sessionStorage.setItem("s1v", JSON.stringify(first)); } catch (e) {}
  }
  var w = Math.min(screen.width || innerWidth, innerWidth);
  var device = w < 768 ? "mobile" : (w <= 1024 && "ontouchstart" in window ? "tablet" : "desktop");
  var body = JSON.stringify({ page: location.href.split("#")[0], referrer: first.referrer,
    utm_source: first.utm_source, utm_medium: first.utm_medium, utm_campaign: first.utm_campaign,
    device: device, entry: entry });
  try { navigator.sendBeacon(ENDPOINT, new Blob([body], { type: "text/plain" })); } catch (e) {}
})();
/* arriving from a service page: that service is already chosen */
(function () { var k = new URLSearchParams(location.search).get("service"), i = k && document.querySelector('#enquiry input[data-k="' + k.replace(/[^\w-]/g, "") + '"]'); if (i) i.checked = true; })();
