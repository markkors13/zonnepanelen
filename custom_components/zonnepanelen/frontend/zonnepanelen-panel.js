/*
 * Zonnepanelen – zijbalkpaneel voor Home Assistant.
 *
 * Eén bestand zonder build-stap of externe bibliotheken, in dezelfde stijl
 * als de Laadplanner en de Warmtepomp. Live waarden komen uit `hass.states`
 * (welke entiteiten staat in de integratie, via `zonnepanelen/data`);
 * grafieken en totalen uit de geschiedenis en statistieken van HA.
 */

const TABS = [
  ["nu", "Nu"],
  ["opbrengst", "Opbrengst"],
  ["net", "Net"],
];
const BEREIKEN = [
  ["dag", "2 dagen"],
  ["week", "Week"],
  ["maand", "Maand"],
  ["jaar", "Jaar"],
];
const VERVERS_MS = 60_000;
const STATS_MS = 5 * 60_000;
const UUR = 3_600_000;
const DAG = 24 * UUR;

// Status van de SolarEdge-omvormer.
const OMVORMER = {
  I_STATUS_MPPT: ["Produceert", "var(--zp-zon)"],
  I_STATUS_THROTTLED: ["Begrensd", "var(--zp-doel)"],
  I_STATUS_SLEEPING: ["Slaapt", "var(--secondary-text-color)"],
  I_STATUS_STARTING: ["Start op", "var(--zp-zon)"],
  I_STATUS_SHUTTING_DOWN: ["Schakelt uit", "var(--secondary-text-color)"],
  I_STATUS_STANDBY: ["Stand-by", "var(--secondary-text-color)"],
  I_STATUS_OFF: ["Uit", "var(--secondary-text-color)"],
  I_STATUS_FAULT: ["Storing", "var(--warning-color, #e6a100)"],
};

const esc = (tekst) =>
  String(tekst ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const getal = (waarde) => {
  const n = typeof waarde === "number" ? waarde : parseFloat(waarde);
  return Number.isFinite(n) ? n : null;
};

const fmt = (waarde, decimalen = 0) => {
  const n = getal(waarde);
  if (n === null) return "–";
  const tekst = n.toLocaleString("nl-NL", { minimumFractionDigits: decimalen, maximumFractionDigits: decimalen });
  // Afgerond op nul: geen minteken ("-0,0").
  return /^-[0,]+$/.test(tekst) ? tekst.slice(1) : tekst;
};

// Y-as van een grafiek: ronde stappen vanaf 0, een getal bij elke rasterlijn en
// de eenheid erboven. In elk paneel hetzelfde.
const asStap = (bereik, lijnen = 4) => {
  const macht = 10 ** Math.floor(Math.log10(bereik / lijnen));
  return [1, 2, 5, 10].map((f) => f * macht).find((s) => bereik / s <= lijnen + 1e-9);
};
const asSchaal = (max) => {
  const stap = asStap(max);
  const aantal = Math.max(1, Math.ceil(max / stap - 1e-9));
  return { stap, aantal, boven: aantal * stap };
};
const asTekst = (v, stap) => fmt(v, Math.max(0, -Math.floor(Math.log10(stap) + 1e-9)));
const yAs = ({ stap, aantal }, y, W, m, eenheid) => {
  const delen = [];
  for (let i = 0; i <= aantal; i++) {
    const yy = y(i * stap);
    delen.push(`<line x1="${m.l}" x2="${W - m.r}" y1="${yy}" y2="${yy}" class="${i ? "raster-lijn" : "nul-lijn"}"/>`);
    delen.push(`<text x="${m.l - 5}" y="${yy + 4}" class="as as-l">${asTekst(i * stap, stap)}</text>`);
  }
  delen.push(`<text x="${m.l - 5}" y="${m.t - 10}" class="as as-l">${eenheid}</text>`);
  return delen.join("");
};
const kw = (w, decimalen = 2) => (getal(w) === null ? "–" : `${fmt(w / 1000, decimalen)} kW`);
const kwh = (waarde) => (getal(waarde) === null ? "–" : `${fmt(waarde, waarde < 10 ? 1 : 0)} kWh`);
const euro = (waarde) => (getal(waarde) === null ? "–" : `€ ${fmt(waarde, 2)}`);
const procent = (deel, geheel) => (getal(deel) === null || !geheel ? null : (deel / geheel) * 100);

// Onder dit vermogen (W) telt een stroom niet mee: meetruis.
const OVERSCHOT_DREMPEL = 50;
// De auto laadt op zon vanaf 6 A op één fase (zie de Laadplanner).
const AUTO_MIN_ZON_W = 1380;
// Waarom de zonnebuffer de boiler nu niet opwarmt (reden uit de Warmtepomp).
// Een functie krijgt de attributen van de zonnebuffer (wacht_min: wachttijd).
const BUFFER_WACHT = {
  geen_overschot: (a) =>
    a.wacht_min ? `wacht tot er ${a.wacht_min} minuten genoeg overschot is` : "wacht tot er lang genoeg overschot is",
  auto_laadt: "te weinig overschot, dus het gaat naar de auto",
  auto: "de auto gaat voor tot zijn vertrekdoel",
  boiler_warm: "de boiler is nog warm genoeg",
  vandaag_al: "de zonnebuffer heeft vandaag al gedraaid",
  legionellarun: "er loopt een legionellarun",
  op_temperatuur: "de boiler is op temperatuur",
  max_duur: "de zonnebuffer had zijn maximale duur",
};

// Waar gaat het zon-overschot (alles wat het huis zelf niet gebruikt) heen?
// netW: + afname, − teruglevering. autoZonW: laadvermogen van de auto uit zon.
// boilerW: vermogen van de warmtepomp, alleen meegeteld als de zonnebuffer loopt.
// Wat de auto of boiler van het net haalt, telt niet als overschot.
function overschotVerdeling({ pv, netW, autoZonW, buffer, boilerW }) {
  if (netW === null || pv < OVERSCHOT_DREMPEL) return null;
  const afname = Math.max(0, netW);
  const auto = Math.max(0, autoZonW ?? 0);
  // Het deel van de warmtepomp dat het net niet levert, komt uit zon.
  const boiler = buffer ? Math.max(0, (boilerW ?? 0) - afname) : 0;
  const net = Math.max(0, -netW);
  const delen = [
    ["auto", auto],
    ["boiler", boiler],
    ["net", net],
  ].filter(([, w]) => w >= OVERSCHOT_DREMPEL);
  const totaal = delen.reduce((som, [, w]) => som + w, 0);
  return { totaal, delen };
}

// Werk `oud` bij naar `nieuw` zonder bestaande elementen te vervangen: alleen
// teksten, attributen en ontbrekende/overtollige kinderen. Een element dat
// tijdens een scrollgebaar (touchpad) verdwijnt, breekt dat gebaar af.
const morph = (oud, nieuw) => {
  if (oud.nodeType !== nieuw.nodeType || oud.nodeName !== nieuw.nodeName) {
    oud.replaceWith(nieuw);
    return;
  }
  if (oud.nodeType !== Node.ELEMENT_NODE) {
    if (oud.nodeValue !== nieuw.nodeValue) oud.nodeValue = nieuw.nodeValue;
    return;
  }
  for (const { name } of [...oud.attributes]) {
    if (!nieuw.hasAttribute(name)) oud.removeAttribute(name);
  }
  for (const { name, value } of nieuw.attributes) {
    if (oud.getAttribute(name) !== value) oud.setAttribute(name, value);
  }
  if (oud.nodeName === "INPUT" || oud.nodeName === "SELECT" || oud.nodeName === "TEXTAREA") {
    if (oud.value !== nieuw.value) oud.value = nieuw.value;
    if (oud.checked !== nieuw.checked) oud.checked = nieuw.checked;
  }
  morphKinderen(oud, nieuw);
};

const morphKinderen = (oud, nieuw) => {
  const oudeKinderen = [...oud.childNodes];
  const nieuweKinderen = [...nieuw.childNodes];
  nieuweKinderen.forEach((kind, i) => {
    if (i < oudeKinderen.length) morph(oudeKinderen[i], kind);
    else oud.appendChild(kind);
  });
  for (const kind of oudeKinderen.slice(nieuweKinderen.length)) kind.remove();
};

const vervang = (doel, html) => {
  if (doel._html === html) return;
  doel._html = html;
  const sjabloon = document.createElement("template");
  sjabloon.innerHTML = html;
  morphKinderen(doel, sjabloon.content);
};

const SCROLL_RUST_MS = 400;

// Wat er al geladen is, voor de volgende keer dat het paneel opent: HA maakt
// het paneel bij elk bezoek opnieuw aan. Zo staat alles er meteen en wordt
// alleen ververst wat verouderd is.
const GEHEUGEN = {};
const BEWAARD = ["_data", "_totalen", "_vandaag", "_staven", "_netHistorie"];

const foutTekst = (err) =>
  err?.message || err?.error?.message || (typeof err === "object" ? JSON.stringify(err) : String(err));
const verbindingWeg = (err) => err === 3 || err?.code === 3 || err?.error?.code === 3;

// Tijdstempel uit geschiedenis/statistiek: seconden, milliseconden of ISO-tekst.
const ms = (waarde) => (typeof waarde === "number" ? (waarde > 1e11 ? waarde : waarde * 1000) : Date.parse(waarde));

const middernacht = (t = Date.now()) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
const jaarTerug = (t) => {
  const d = new Date(t);
  d.setFullYear(d.getFullYear() - 1);
  return d.getTime();
};

class ZonnepanelenPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._tab = (location.hash || "").replace("#", "") || "nu";
    if (!TABS.some(([id]) => id === this._tab)) this._tab = "nu";
    this._data = null;
    this._fout = null;
    this._statsFout = null;
    this._sleutel = "";
    this._uitgesteld = false;
    this._grafiekBreedte = 340;
    this._bereik = "week";
    this._totalen = null;
    this._vandaag = null;
    this._staven = null;
    this._netHistorie = null;
    this._bezig = new Set();
  }

  // -- levenscyclus ---------------------------------------------------------

  set hass(hass) {
    const eerste = !this._hass;
    this._hass = hass;
    if (this._menu) this._menu.hass = hass;
    if (eerste) {
      this._bouw();
      this._laad();
      return;
    }
    if (this._herladen && hass.connected !== false) {
      this._herladen = false;
      this._laad();
    }
    const sleutel = this._stateSleutel();
    if (sleutel !== this._sleutel) {
      this._sleutel = sleutel;
      this._achtergrondRender();
    }
  }

  get hass() {
    return this._hass;
  }

  set narrow(narrow) {
    this._narrow = narrow;
    if (this._menu) {
      this._menu.narrow = narrow;
      this._menu.style.display = narrow ? "" : "none";
    }
  }

  set panel(panel) {
    this._panel = panel;
  }

  connectedCallback() {
    this._timer = setInterval(() => this._laad(), VERVERS_MS);
    this._resize = new ResizeObserver(() => {
      const breedte = this._main?.clientWidth;
      if (breedte && breedte !== this._mainBreedte) {
        this._mainBreedte = breedte;
        this._render();
      }
    });
    if (this._main) this._resize.observe(this._main);
    if (this._hass && this._main) this._laad();
  }

  disconnectedCallback() {
    clearInterval(this._timer);
    clearTimeout(this._scrollWacht);
    this._scrollWacht = null;
    this._resize?.disconnect();
  }

  _bouw() {
    for (const veld of BEWAARD) if (GEHEUGEN[veld] !== undefined) this[veld] = GEHEUGEN[veld];
    const root = this.shadowRoot;
    root.innerHTML = `<style>${CSS}</style>
      <div class="kop">
        <span class="menu"></span>
        <div class="titel">Zonnepanelen</div>
      </div>
      <nav class="tabs" role="tablist"></nav>
      <div class="scroll"><main></main></div>`;
    this._main = root.querySelector("main");
    this._scroll = root.querySelector(".scroll");
    this._tabs = root.querySelector(".tabs");
    if (customElements.get("ha-menu-button")) {
      this._menu = document.createElement("ha-menu-button");
      this._menu.hass = this._hass;
      this._menu.narrow = this._narrow;
      this._menu.style.display = this._narrow ? "" : "none";
      root.querySelector(".menu").appendChild(this._menu);
    }
    root.addEventListener("click", (ev) => this._klik(ev));
    // Zonder luisteraar op touchstart toont Safari (iOS) geen :active.
    root.addEventListener("touchstart", () => {}, { passive: true });
    root.addEventListener("pointermove", (ev) => this._tip(ev));
    root.addEventListener("pointerdown", (ev) => this._tip(ev));
    root.addEventListener("pointerout", (ev) => {
      // Bij aanraken blijft de tooltip staan na het loslaten (anders zit de
      // vinger erop); een tik buiten de grafiek haalt hem weg.
      if (ev.pointerType === "touch") return;
      const vak = ev.target.closest?.(".tipvak");
      if (vak && ev.relatedTarget?.closest?.(".tipvak") !== vak) this._tip(null);
    });
    root.addEventListener("change", (ev) => this._wijziging(ev));
    this._scroll.addEventListener("scroll", () => (this._gescrold = Date.now()), { passive: true });
    root.addEventListener("focusout", () => {
      if (this._uitgesteld) setTimeout(() => this._render(), 0);
    });
    this._resize?.observe(this._main);
    this._sleutel = this._stateSleutel();
    this._render();
  }

  _laad() {
    this._laadt ??= this._laadNu().finally(() => (this._laadt = null));
    return this._laadt;
  }

  async _laadNu() {
    if (!this._hass) return;
    if (this._hass.connected === false) {
      this._herladen = true;
      return;
    }
    try {
      this._data = await this._hass.callWS({ type: "zonnepanelen/data" });
      this._fout = null;
      this._herladen = false;
    } catch (err) {
      if (verbindingWeg(err)) {
        this._herladen = true;
        return;
      }
      this._fout = foutTekst(err);
    }
    this._achtergrondRender();
    await this._laadTab();
  }

  // Wat het actieve tabblad uit geschiedenis en statistieken nodig heeft.
  _laadTab(forceer = false) {
    if (!this._data) return;
    this._statsFout = null;
    const oud =(x) => forceer || !x || Date.now() - x.geladen > STATS_MS;
    const taken = [];
    if (oud(this._totalen)) taken.push(this._laadTotalen());
    if (this._tab === "nu" && oud(this._vandaag)) taken.push(this._laadVandaag());
    if (this._tab === "opbrengst" && (oud(this._staven) || this._staven.bereik !== this._bereik)) taken.push(this._laadStaven());
    if (this._tab === "net" && oud(this._netHistorie)) taken.push(this._laadNetHistorie());
    if (!taken.length) return Promise.resolve();
    return Promise.all(taken).then(() => this._achtergrondRender());
  }

  async _ws(bericht) {
    try {
      return await this._hass.callWS(bericht);
    } catch (err) {
      if (!verbindingWeg(err)) this._statsFout = foutTekst(err);
      return null;
    }
  }

  // Verandering van een teller over een periode (lange en korte termijn samen).
  async _verandering(id, periode) {
    if (!id) return null;
    const res = await this._ws({ type: "recorder/statistic_during_period", statistic_id: id, types: ["change"], ...periode });
    return getal(res?.change);
  }

  async _som(rollen, periode) {
    const ids = rollen.map((rol) => this._extern(rol)).filter(Boolean);
    if (!ids.length) return null;
    const waarden = await Promise.all(ids.map((id) => this._verandering(id, periode)));
    return waarden.some((w) => w !== null) ? waarden.reduce((som, w) => som + (w || 0), 0) : null;
  }

  // Vandaag, deze maand en dit jaar; plus dezelfde periode vorig jaar.
  async _laadTotalen() {
    const nu = Date.now();
    const vast = (van, tot) => ({ fixed_period: { start_time: new Date(van).toISOString(), end_time: new Date(tot).toISOString() } });
    const maandBegin = new Date(nu);
    maandBegin.setDate(1);
    maandBegin.setHours(0, 0, 0, 0);
    const jaarBegin = new Date(maandBegin);
    jaarBegin.setMonth(0);
    const perioden = {
      dag: { calendar: { period: "day" } },
      maand: { calendar: { period: "month" } },
      jaar: { calendar: { period: "year" } },
      maand_vj: vast(jaarTerug(maandBegin.getTime()), jaarTerug(nu)),
      jaar_vj: vast(jaarTerug(jaarBegin.getTime()), jaarTerug(nu)),
    };
    const uitkomst = { geladen: nu };
    await Promise.all(
      Object.entries(perioden).map(async ([naam, periode]) => {
        const [opbrengst, terug, afname] = await Promise.all([
          this._som(["pv_energie"], periode),
          this._som(["teruglevering_t1", "teruglevering_t2"], periode),
          naam === "dag" ? this._som(["afname_t1", "afname_t2"], periode) : null,
        ]);
        uitkomst[naam] = { opbrengst, terug, afname };
      }),
    );
    this._totalen = uitkomst;
  }

  async _geschiedenis(rollen, van, tot) {
    const ids = rollen.map((rol) => this._extern(rol)).filter(Boolean);
    if (!ids.length) return {};
    const ruw = await this._ws({
      type: "history/history_during_period",
      start_time: new Date(van).toISOString(),
      end_time: new Date(tot).toISOString(),
      entity_ids: ids,
      minimal_response: true,
      no_attributes: true,
      significant_changes_only: false,
    });
    const uit = {};
    for (const rol of rollen) {
      const rijen = ruw?.[this._extern(rol)] || [];
      uit[rol] = rijen
        .map((rij) => ({ t: ms(rij.lu ?? rij.lc ?? rij.last_updated ?? rij.last_changed), v: getal(rij.s ?? rij.state) }))
        .filter((p) => Number.isFinite(p.t) && p.v !== null);
    }
    return uit;
  }

  async _laadVandaag() {
    const nu = Date.now();
    const reeksen = await this._geschiedenis(["pv_vermogen"], middernacht(nu), nu);
    this._vandaag = { geladen: nu, pv: reeksen.pv_vermogen || [] };
  }

  async _laadNetHistorie() {
    const nu = Date.now();
    const reeksen = await this._geschiedenis(["net_vermogen", "pv_vermogen"], nu - DAG, nu);
    this._netHistorie = { geladen: nu, van: nu - DAG, tot: nu, ...reeksen };
  }

  // Staven per uur, dag of maand: opbrengst en teruglevering.
  async _laadStaven() {
    const bereik = this._bereik;
    const nu = Date.now();
    const vandaag = middernacht(nu);
    let van;
    let periode;
    if (bereik === "dag") {
      van = vandaag - DAG;
      periode = "hour";
    } else if (bereik === "week") {
      van = vandaag - 6 * DAG;
      periode = "day";
    } else if (bereik === "maand") {
      van = vandaag - 29 * DAG;
      periode = "day";
    } else {
      const d = new Date(vandaag);
      d.setDate(1);
      d.setMonth(d.getMonth() - 23);
      van = d.getTime();
      periode = "month";
    }
    const rollen = ["pv_energie", "teruglevering_t1", "teruglevering_t2"];
    const ids = rollen.map((rol) => this._extern(rol)).filter(Boolean);
    const ruw = await this._ws({
      type: "recorder/statistics_during_period",
      start_time: new Date(van).toISOString(),
      statistic_ids: ids,
      period: periode,
      types: ["change"],
    });
    const rijen = (rol) => (ruw?.[this._extern(rol)] || []).map((r) => ({ t: ms(r.start), v: Math.max(0, getal(r.change) || 0) }));
    const terug = new Map();
    for (const rol of ["teruglevering_t1", "teruglevering_t2"]) {
      for (const r of rijen(rol)) terug.set(r.t, (terug.get(r.t) || 0) + r.v);
    }
    this._staven = {
      geladen: nu,
      bereik,
      periode,
      van,
      rijen: rijen("pv_energie").map((r) => ({ t: r.t, pv: r.v, terug: Math.min(r.v, terug.get(r.t) || 0) })),
      heeftTerug: terug.size > 0,
    };
  }

  _achtergrondRender() {
    const rust = SCROLL_RUST_MS - (Date.now() - (this._gescrold || 0));
    if (rust <= 0) {
      this._render();
      return;
    }
    if (!this._scrollWacht) {
      this._scrollWacht = setTimeout(() => {
        this._scrollWacht = null;
        this._achtergrondRender();
      }, rust);
    }
  }

  _stateSleutel() {
    const states = this._hass?.states || {};
    if (!this._ids || this._idsVoor !== this._data) {
      this._ids = [...Object.values(this._data?.entiteiten || {}), ...(this._data?.prognose || [])];
      this._idsVoor = this._data;
    }
    return this._ids.map((id) => states[id]?.last_updated || "").join("|");
  }

  // -- hulpjes --------------------------------------------------------------

  _st(id) {
    return id ? this._hass?.states?.[id] : undefined;
  }

  _waarde(id) {
    const s = this._st(id);
    if (!s || s.state === "unavailable" || s.state === "unknown") return null;
    return s.state;
  }

  _extern(rol) {
    return this._data?.entiteiten?.[rol];
  }

  _rol(rol) {
    return this._waarde(this._extern(rol));
  }

  // Vermogen in W, ook als de sensor kW meldt.
  _watt(rol) {
    const n = getal(this._rol(rol));
    if (n === null) return null;
    return this._st(this._extern(rol))?.attributes?.unit_of_measurement === "kW" ? n * 1000 : n;
  }

  get _tz() {
    return this._hass?.config?.time_zone;
  }

  _tijd(t, opties = { hour: "2-digit", minute: "2-digit" }) {
    if (t === null || t === undefined) return "–";
    const d = new Date(t);
    if (Number.isNaN(d.getTime())) return "–";
    return d.toLocaleString("nl-NL", { timeZone: this._tz, ...opties });
  }

  _melding(tekst) {
    this.dispatchEvent(new CustomEvent("hass-notification", { detail: { message: tekst }, bubbles: true, composed: true }));
  }

  _navigeer(pad) {
    history.pushState(null, "", pad);
    window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
  }

  async _dienst(domein, dienst, data, sleutel) {
    this._bezig.add(sleutel);
    this._render();
    try {
      await this._hass.callService(domein, dienst, data);
    } catch (err) {
      this._melding(foutTekst(err));
      this._main._html = null;
      this._main.replaceChildren();
    } finally {
      this._bezig.delete(sleutel);
      this._render();
    }
  }

  // -- events ---------------------------------------------------------------

  _klik(ev) {
    const doel = ev.target.closest("[data-actie]");
    if (!doel) return;
    const waarde = doel.dataset.waarde;
    switch (doel.dataset.actie) {
      case "tab":
        this._tab = waarde;
        history.replaceState(null, "", `#${waarde}`);
        this._render();
        this._scroll.scrollTop = 0;
        this._laadTab();
        break;
      case "bereik":
        this._bereik = waarde;
        this._render();
        this._laadTab();
        break;
      case "begrenzing":
        if (Number(waarde) === 0 && !confirm("De omvormer op 0 W zetten? De panelen leveren dan niets meer tot je de begrenzing weer verhoogt.")) break;
        this._zetBegrenzing(Number(waarde));
        break;
      case "opties":
        this._navigeer("/config/integrations/integration/zonnepanelen");
        break;
      case "vernieuw":
        this._laad();
        break;
    }
  }

  _wijziging(ev) {
    const el = ev.target;
    if (el.dataset.veld === "begrenzing") {
      const w = getal(el.value);
      if (w !== null) this._zetBegrenzing(w);
    }
  }

  _zetBegrenzing(watt) {
    const id = this._extern("begrenzing");
    if (!id) return;
    const st = this._st(id);
    const min = getal(st?.attributes?.min) ?? 0;
    const max = getal(st?.attributes?.max) ?? 1_000_000;
    const waarde = Math.max(min, Math.min(max, Math.round(watt)));
    this._dienst("number", "set_value", { entity_id: id, value: waarde }, "begrenzing");
  }

  // -- render ---------------------------------------------------------------

  _bewaar() {
    for (const veld of BEWAARD) GEHEUGEN[veld] = this[veld];
  }

  _render() {
    this._bewaar();
    if (!this._main || !this._hass) return;
    const actief = this.shadowRoot.activeElement;
    if (actief && ["INPUT", "SELECT", "TEXTAREA"].includes(actief.tagName)) {
      this._uitgesteld = true;
      return;
    }
    this._uitgesteld = false;
    vervang(this._tabs, TABS.map(
      ([id, naam]) =>
        `<button role="tab" aria-selected="${id === this._tab}" class="${id === this._tab ? "actief" : ""}" data-actie="tab" data-waarde="${id}">${naam}</button>`,
    ).join(""));
    if (!this._data) {
      vervang(this._main, this._fout
        ? `<div class="kaart waarschuwing">De Zonnepanelen-integratie is niet geladen: ${esc(this._fout)} <button class="link" data-actie="vernieuw">Opnieuw</button></div>`
        : '<div class="kaart">Laden…</div>');
      return;
    }
    const inhoud = { nu: () => this._nu(), opbrengst: () => this._opbrengst(), net: () => this._net() }[this._tab]();
    const fout = this._fout || this._statsFout
      ? `<div class="kaart waarschuwing">Gegevens laden mislukt: ${esc(this._fout || this._statsFout)} <button class="link" data-actie="vernieuw">Opnieuw</button></div>`
      : "";
    vervang(this._main, fout + inhoud);
    const grafiek = this._main.querySelector(".grafiek");
    if (grafiek?.clientWidth && Math.abs(grafiek.clientWidth - this._grafiekBreedte) > 1) {
      this._grafiekBreedte = grafiek.clientWidth;
      this._render();
    }
  }

  // Afgeleide momentwaarden: zon, huis en net in W.
  _stromen() {
    const pv = Math.max(0, this._watt("pv_vermogen") ?? 0);
    const net = this._watt("net_vermogen"); // + afname, − teruglevering
    let huis = this._watt("thuisverbruik");
    if (huis === null && net !== null) huis = Math.max(0, pv + net);
    const terug = net === null ? null : Math.max(0, -net);
    const afname = net === null ? null : Math.max(0, net);
    const zonNaarHuis = huis === null ? null : Math.min(pv, huis);
    return { pv, net, huis, terug, afname, zonNaarHuis };
  }

  // Waarde van de zonnestroom in euro per uur: zelf verbruikt tegen de
  // stroomprijs, teruggeleverd tegen de terugleverprijs. Zonder terugleverprijs
  // geldt overal de stroomprijs (salderen).
  _waardeZon({ pv, terug }, prijs, terugprijs) {
    if (prijs === null) return null;
    const naarNet = Math.min(pv, terug ?? 0);
    return ((pv - naarNet) * prijs + naarNet * (terugprijs ?? prijs)) / 1000;
  }

  // -- Nu -------------------------------------------------------------------

  _nu() {
    const d = this._data;
    const s = this._stromen();
    const piek = d.piekvermogen_w || 9000;
    const t = this._totalen?.dag;
    const prognose = this._prognoseDagen();
    const verwachtVandaag = prognose[0]?.kwh ?? null;
    const probleem = this._rol("probleem") === "on";
    const begrenzing = getal(this._rol("begrenzing"));
    const begrensd = begrenzing !== null && begrenzing < piek;
    let status = this._rol("status");
    // SolarEdge meldt "Production (Curtailed)" ook bij weinig licht (na het
    // opstarten, aan het eind van de dag en kort elke tien minuten), zonder dat
    // er een begrenzing geldt. Alleen met een begrenzing onder het piekvermogen
    // is de omvormer echt begrensd.
    const weinigLicht = status === "I_STATUS_THROTTLED" && !begrensd;
    if (weinigLicht) status = s.pv > 0 ? "I_STATUS_MPPT" : "I_STATUS_STARTING";
    const [statusNaam, statusKleur] = OMVORMER[status] || [status ? status.replace(/^I_STATUS_/, "").toLowerCase() : "Onbekend", "var(--secondary-text-color)"];
    const temp = getal(this._rol("temperatuur"));
    const dcV = getal(this._rol("dc_spanning"));
    const dcW = this._watt("dc_vermogen");
    const rendement = dcW && s.pv && dcW > 50 ? (s.pv / dcW) * 100 : null;
    const prijs = getal(this._rol("stroomprijs"));
    const waarde = this._waardeZon(s, prijs, getal(this._rol("terugleverprijs")));

    const reden = [
      weinigLicht ? "weinig licht" : "",
      temp === null ? "" : `${fmt(temp, 0)} °C`,
      dcV === null ? "" : `DC ${fmt(dcV, 0)} V`,
      rendement === null ? "" : `rendement ${fmt(rendement, 1)}%`,
    ].filter(Boolean).join(" · ");

    const zelfVandaag = t && t.opbrengst !== null && t.terug !== null ? Math.max(0, t.opbrengst - t.terug) : null;
    const netRegel =
      s.net === null ? ""
      : s.net < 0 ? `<div class="label boven"><i class="stip" style="background:var(--zp-terug)"></i>Teruglevering</div><div class="middel">${kw(-s.net)}</div>`
      : `<div class="label boven"><i class="stip" style="background:var(--zp-net)"></i>Afname van het net</div><div class="middel">${kw(s.net)}</div>`;

    return `
      <section class="kaart held">
        ${this._meter(s.pv, piek, begrensd ? begrenzing : null)}
        <div class="held-info">
          <div class="label">Opbrengst vandaag</div>
          <div class="groot">${t?.opbrengst === null || t?.opbrengst === undefined ? "–" : fmt(t.opbrengst, 1)} <small>kWh</small></div>
          ${verwachtVandaag === null ? "" : `<div class="sub">Verwacht ${kwh(verwachtVandaag)}${t?.opbrengst ? ` · ${fmt(procent(t.opbrengst, verwachtVandaag))}%` : ""}</div>`}
          <div class="label boven"><i class="stip" style="background:var(--zp-huis)"></i>Thuisverbruik</div>
          <div class="middel">${kw(s.huis)}</div>
          ${netRegel}
        </div>
      </section>

      <section class="kaart">
        <div class="rij">
          <span class="pil" style="--kleur:${statusKleur}">${esc(statusNaam)}</span>
          ${probleem ? '<span class="chip waarschuwing">probleem gemeld</span>' : ""}
          ${begrensd ? `<span class="chip begrensd">begrensd op ${kw(begrenzing, 1)}</span>` : ""}
        </div>
        <p class="reden">${esc(reden)}</p>
        ${this._overschot(s)}
      </section>

      ${this._huisVerdeling(s)}

      <section class="raster">
        ${this._tegel("Zon naar huis", kw(s.zonNaarHuis), s.huis ? `${fmt(procent(s.zonNaarHuis, s.huis))}% van het verbruik` : "", "var(--zp-zon)")}
        ${this._tegel("Teruglevering", kw(s.terug), t?.terug === null || t?.terug === undefined ? "" : `vandaag ${kwh(t.terug)}`, "var(--zp-terug)")}
        ${this._tegel("Afname", kw(s.afname), t?.afname === null || t?.afname === undefined ? "" : `vandaag ${kwh(t.afname)}`, "var(--zp-net)")}
        ${this._tegel("Waarde zon nu", waarde === null ? "–" : `${euro(waarde)} <small>/uur</small>`, zelfVandaag === null || prijs === null ? "" : `zelf verbruikt vandaag ${euro(zelfVandaag * prijs)}`)}
      </section>

      <section class="kaart">
        <h2>Vandaag</h2>
        <div class="grafiek">${this._vandaagGrafiek(this._grafiekBreedte)}</div>
        <div class="legenda">
          <span><i style="background:var(--zp-zon)"></i>gemeten</span>
          <span><i class="lijn streep" style="border-color:var(--secondary-text-color)"></i>verwacht</span>
          <span><i style="background:var(--secondary-text-color);opacity:.25"></i>bandbreedte</span>
        </div>
      </section>

      <section class="kaart">
        <h2>Komende dagen</h2>
        <div class="grafiek">${this._prognoseGrafiek(this._grafiekBreedte, prognose)}</div>
        ${prognose.length ? '<p class="sub">Verwachting van Solcast; het streepje toont de bandbreedte (10–90%).</p>' : ""}
      </section>`;
  }

  _meter(pv, piek, begrenzing) {
    const r = 52;
    const omtrek = 2 * Math.PI * r;
    const fractie = (w) => Math.max(0, Math.min(1, w / piek));
    const deel = fractie(pv);
    const streep = (w) => {
      const hoek = fractie(w) * 2 * Math.PI - Math.PI / 2;
      return `<line x1="${60 + (r - 9) * Math.cos(hoek)}" y1="${60 + (r - 9) * Math.sin(hoek)}" x2="${60 + (r + 9) * Math.cos(hoek)}" y2="${60 + (r + 9) * Math.sin(hoek)}" class="meter-doelstreep"/>`;
    };
    // Zonder begrenzing loopt de ring tot het piekvermogen; anders tot de begrenzing.
    const bakDeel = begrenzing === null ? 1 : fractie(begrenzing);
    return `
      <svg class="meter" viewBox="0 0 120 120" role="img" aria-label="Zonnevermogen ${fmt(pv / 1000, 2)} kilowatt">
        <circle cx="60" cy="60" r="${r}" class="meter-bak" stroke-dasharray="${bakDeel * omtrek} ${omtrek}" transform="rotate(-90 60 60)"/>
        ${deel > 0.004 ? `<circle cx="60" cy="60" r="${r}" class="meter-vulling" stroke-dasharray="${deel * omtrek} ${omtrek}" transform="rotate(-90 60 60)"/>` : ""}
        ${begrenzing === null ? "" : streep(begrenzing)}
        <text x="60" y="62" class="meter-getal">${fmt(pv / 1000, pv < 10_000 ? 2 : 1)}</text>
        <text x="60" y="82" class="meter-label">kW zon</text>
      </svg>`;
  }

  // Hoeveel zon er over is en waar het heen gaat: auto, boiler of net.
  _overschot(s) {
    const metAuto = Boolean(this._extern("auto_zon"));
    const metBoiler = Boolean(this._extern("zonnebuffer"));
    if (!metAuto && !metBoiler) return "";
    const bufferSt = this._st(this._extern("zonnebuffer"));
    const v = overschotVerdeling({
      pv: s.pv,
      netW: s.net,
      autoZonW: this._watt("auto_zon"),
      buffer: bufferSt?.state === "on",
      boilerW: this._watt("warmtepomp_vermogen"),
    });
    if (!v) return "";
    const KLEUR = { auto: "var(--zp-auto)", boiler: "var(--zp-boiler)", net: "var(--zp-terug)" };
    const NAAM = { auto: "naar de auto", boiler: "naar de boiler", net: "terug aan het net" };
    if (!v.delen.length) {
      return `<div class="overschot"><div class="label">Overschot</div><div class="middel">Geen</div><p class="sub">Het huis gebruikt alle zonnestroom zelf.</p></div>`;
    }
    const balk = v.delen
      .map(([deel, w]) => `<span style="width:${(w / v.totaal) * 100}%;background:${KLEUR[deel]}"></span>`)
      .join("");
    const legenda = v.delen
      .map(([deel, w]) => `<span><i style="background:${KLEUR[deel]}"></i>${NAAM[deel]} ${kw(w, 1)}</span>`)
      .join("");
    // Waarom niet naar de auto (alleen als er iets naar het net gaat) en
    // waarom niet naar de boiler.
    const net = v.delen.find(([deel]) => deel === "net")?.[1] ?? 0;
    const waarom = [];
    if (net && metAuto && !v.delen.some(([deel]) => deel === "auto")) {
      const lp = this._st(this._extern("laadplanner"))?.attributes || {};
      if (lp.auto_aangesloten === false) waarom.push("Niet naar de auto: die is niet aangesloten.");
      else if (net < AUTO_MIN_ZON_W) waarom.push(`Niet naar de auto: te weinig (vanaf ${kw(AUTO_MIN_ZON_W, 1)}).`);
      else waarom.push("Niet naar de auto: die laadt niet.");
    }
    if (metBoiler && bufferSt?.state !== "on") {
      const a = bufferSt?.attributes || {};
      if (a.aan === false) waarom.push("Niet naar de boiler: de zonnebuffer staat uit.");
      else if (BUFFER_WACHT[a.reden]) {
        const tekst = BUFFER_WACHT[a.reden];
        waarom.push(`Niet naar de boiler: ${typeof tekst === "function" ? tekst(a) : tekst}.`);
      }
    }
    return `<div class="overschot">
      <div class="label">Overschot</div>
      <div class="middel">${kw(v.totaal, 1)}</div>
      <div class="splits">${balk}</div>
      <div class="legenda">${legenda}</div>
      ${waarom.map((regel) => `<p class="sub">${esc(regel)}</p>`).join("")}
    </div>`;
  }

  // Hoe het huis nu gevoed wordt: zon en net.
  _huisVerdeling(s) {
    if (!s.huis) return "";
    const zon = procent(s.zonNaarHuis, s.huis) ?? 0;
    return `<section class="kaart">
      <div class="rij"><div class="label">Huis gevoed door</div><div class="label">${fmt(zon)}% zon · ${fmt(100 - zon)}% net</div></div>
      <div class="splits"><span style="width:${zon}%;background:var(--zp-zon)"></span><span style="width:${100 - zon}%;background:var(--zp-net)"></span></div>
    </section>`;
  }

  _tegel(label, waarde, sub, kleur) {
    return `<div class="tegel">
      <div class="label">${kleur ? `<i class="stip" style="background:${kleur}"></i>` : ""}${label}</div>
      <div class="middel">${waarde}</div>
      ${sub ? `<div class="sub">${sub}</div>` : ""}
    </div>`;
  }

  // Solcast: per dag de verwachting met bandbreedte; vandaag ook per half uur.
  _prognoseDagen() {
    return (this._data?.prognose || [])
      .map((id) => {
        const st = this._st(id);
        const kwhWaarde = getal(st?.state);
        const a = st?.attributes || {};
        const eerste = a.detailedForecast?.[0]?.period_start || a.detailedHourly?.[0]?.period_start;
        if (kwhWaarde === null || !eerste) return null;
        return { t: Date.parse(eerste), kwh: kwhWaarde, laag: getal(a.estimate10), hoog: getal(a.estimate90), detail: a.detailedForecast || [] };
      })
      .filter(Boolean);
  }

  _vandaagGrafiek(breedte) {
    const prognose = this._prognoseDagen()[0];
    const gemeten = this._vandaag?.pv || [];
    const detail = (prognose?.detail || []).map((p) => ({
      t: Date.parse(p.period_start),
      v: (getal(p.pv_estimate) || 0) * 1000,
      laag: (getal(p.pv_estimate10) || 0) * 1000,
      hoog: (getal(p.pv_estimate90) || 0) * 1000,
    }));
    if (!detail.length && !gemeten.length) return '<p class="sub">Nog geen gegevens voor vandaag.</p>';
    // Alleen het daglicht tonen: van een uur voor de eerste tot een uur na de laatste zon.
    const zon = [...detail.filter((p) => p.hoog > 0).map((p) => p.t), ...gemeten.filter((p) => p.v > 20).map((p) => p.t)];
    const dag0 = middernacht();
    const t0 = zon.length ? Math.max(dag0, Math.min(...zon) - UUR) : dag0 + 7 * UUR;
    const t1 = zon.length ? Math.min(dag0 + DAG, Math.max(...zon) + UUR + 30 * 60_000) : dag0 + 18 * UUR;
    const W = Math.max(280, Math.round(breedte));
    const H = W < 500 ? 180 : 220;
    const m = { l: 36, r: 12, t: 20, b: 24 };
    const xt = (t) => m.l + ((Math.max(t0, Math.min(t1, t)) - t0) / (t1 - t0)) * (W - m.l - m.r);
    // Y-as mee met het vermogen (ook op een donkere dag), in ronde stappen.
    const max = Math.max(100, ...detail.map((p) => p.hoog), ...gemeten.map((p) => p.v));
    const as = asSchaal(max / 1000);
    const y = (w) => m.t + (1 - w / 1000 / as.boven) * (H - m.t - m.b);
    const delen = [yAs(as, (k) => y(k * 1000), W, m, "kW")];
    // Bandbreedte en verwachting: Solcast geeft het gemiddelde per half uur.
    if (detail.length) {
      const midden = (p) => p.t + 15 * 60_000;
      const boven = detail.map((p, i) => `${i ? "L" : "M"}${xt(midden(p)).toFixed(1)},${y(p.hoog).toFixed(1)}`).join("");
      const onder = [...detail].reverse().map((p) => `L${xt(midden(p)).toFixed(1)},${y(p.laag).toFixed(1)}`).join("");
      delen.push(`<path d="${boven}${onder}Z" class="band"/>`);
      delen.push(`<path d="${detail.map((p, i) => `${i ? "L" : "M"}${xt(midden(p)).toFixed(1)},${y(p.v).toFixed(1)}`).join("")}" class="lijn streep" style="stroke:var(--secondary-text-color)"/>`);
    }
    if (gemeten.length) {
      const punten = [...gemeten, { t: Math.min(Date.now(), t1), v: gemeten[gemeten.length - 1].v }].filter((p) => p.t >= t0 - UUR);
      let pad = "";
      punten.forEach((p, i) => {
        pad += `${i ? "L" : "M"}${xt(p.t).toFixed(1)},${y(p.v).toFixed(1)}`;
      });
      delen.push(`<path d="${pad}V${y(0)}H${xt(punten[0].t).toFixed(1)}Z" class="vlak" style="fill:var(--zp-zon)"/>`);
      delen.push(`<path d="${pad}" class="lijn" style="stroke:var(--zp-zon)"/>`);
    }
    const nu = Date.now();
    if (nu > t0 && nu < t1) delen.push(`<line x1="${xt(nu)}" x2="${xt(nu)}" y1="${m.t}" y2="${H - m.b}" class="nu-lijn"/>`);
    delen.push(this._tijdas(W, H, m, t0, t1, xt));
    const svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Zonnevermogen vandaag, gemeten en verwacht">${delen.join("")}</svg>`;
    // Tooltip: gemeten en verwacht vermogen op het tijdstip onder de muis.
    return this._tipVak("vandaag", W, svg, (x) => {
      if (x < m.l || x > W - m.r) return null;
      const t = t0 + ((x - m.l) / (W - m.l - m.r)) * (t1 - t0);
      const regels = [];
      const punten = [];
      const g = t <= nu ? this._opMoment(gemeten, t) : null;
      if (g) {
        regels.push(`<div class="waarde"><i style="background:var(--zp-zon)"></i>gemeten<b>${kw(g.v)}</b></div>`);
        punten.push({ y: y(g.v), kleur: "var(--zp-zon)" });
      }
      const v = detail.find((p) => p.t <= t && t < p.t + 30 * 60_000);
      if (v) {
        regels.push(`<div class="waarde"><i style="background:var(--secondary-text-color)"></i>verwacht<b>${kw(v.v)}</b></div>`);
        if (v.hoog > v.laag) regels.push(`<div class="bron">bandbreedte ${fmt(v.laag / 1000, 2)} – ${fmt(v.hoog / 1000, 2)} kW</div>`);
        punten.push({ y: y(v.v), kleur: "var(--secondary-text-color)" });
      }
      if (!regels.length) return null;
      return {
        html: `<div class="kopregel">${esc(this._tijd(t))}</div>${regels.join("")}`,
        lijn: { x, boven: m.t, onder: H - m.b },
        punten,
        boven: m.t,
      };
    });
  }

  _prognoseGrafiek(breedte, dagen) {
    if (!dagen.length) return '<p class="sub">Geen zonneprognose gekoppeld.</p>';
    const W = Math.max(280, Math.round(breedte));
    const H = 170;
    const m = { l: 36, r: 8, t: 20, b: 22 };
    const as = asSchaal(Math.max(1, ...dagen.map((d) => d.hoog ?? d.kwh)));
    const kolom = (W - m.l - m.r) / dagen.length;
    const balk = Math.max(10, kolom * 0.56);
    const y = (k) => m.t + (1 - k / as.boven) * (H - m.t - m.b);
    const delen = [yAs(as, y, W, m, "kWh")];
    dagen.forEach((d, i) => {
      const x = m.l + i * kolom + (kolom - balk) / 2;
      const midden = x + balk / 2;
      delen.push(`<rect x="${x}" y="${y(d.kwh)}" width="${balk}" height="${H - m.b - y(d.kwh)}" rx="3" class="${i === 0 ? "balk-zon vandaag" : "balk-zon"}"/>`);
      if (d.laag !== null && d.hoog !== null) {
        delen.push(`<line x1="${midden}" x2="${midden}" y1="${y(d.hoog)}" y2="${y(d.laag)}" class="snor"/>`);
        delen.push(`<line x1="${midden - 4}" x2="${midden + 4}" y1="${y(d.hoog)}" y2="${y(d.hoog)}" class="snor"/>`);
      }
      delen.push(`<text x="${midden}" y="${Math.min(y(d.kwh), d.hoog === null ? y(d.kwh) : y(d.hoog)) - 5}" class="as as-m sterk">${fmt(d.kwh, d.kwh < 10 ? 1 : 0)}</text>`);
      const naam = i === 0 ? "vandaag" : i === 1 ? "morgen" : this._tijd(d.t, { weekday: "short" });
      delen.push(`<text x="${midden}" y="${H - 6}" class="as as-m">${W < 420 && i < 2 ? naam.slice(0, 4) + "." : naam}</text>`);
    });
    const svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Verwachte opbrengst per dag in kWh">${delen.join("")}</svg>`;
    return this._tipVak("prognose", W, svg, (x) => {
      const i = Math.floor((x - m.l) / kolom);
      const d = dagen[i];
      if (!d) return null;
      return {
        html: `<div class="kopregel">${esc(this._tijd(d.t, { weekday: "long", day: "numeric", month: "short" }))}</div>
          <div class="waarde"><i style="background:var(--zp-zon)"></i>verwacht<b>${fmt(d.kwh, 1)} kWh</b></div>
          ${d.laag !== null && d.hoog !== null ? `<div class="bron">bandbreedte ${fmt(d.laag, 1)} – ${fmt(d.hoog, 1)} kWh</div>` : ""}`,
        vlak: { x1: m.l + i * kolom, x2: m.l + (i + 1) * kolom, boven: m.t, onder: H - m.b },
        boven: m.t,
      };
    });
  }


  // Grafiek met tooltip: `vind(x)` geeft voor een x in svg-eenheden
  // { html, boven, lijn?, punten?, vlak? } terug, of null voor geen tooltip.
  _tipVak(sleutel, W, svg, vind) {
    (this._tips ??= new Map()).set(sleutel, vind);
    return `<div class="tipvak" data-tip="${sleutel}" data-w="${W}">${svg}</div>`;
  }

  _tip(ev) {
    const vak = ev?.target?.closest?.(".tipvak");
    for (const oud of this.shadowRoot.querySelectorAll(".tip, .tip-lijn, .tip-punt, .tip-vlak")) {
      if (!vak || oud.parentNode !== vak) oud.remove();
    }
    if (!vak) return;
    const vind = this._tips?.get(vak.dataset.tip);
    const svg = vak.querySelector("svg");
    if (!vind || !svg) return;
    const rect = svg.getBoundingClientRect();
    const schaal = rect.width / Number(vak.dataset.w);
    const uit = vind((ev.clientX - rect.left) / schaal);
    vak.querySelectorAll(".tip-lijn, .tip-punt, .tip-vlak").forEach((e) => e.remove());
    if (!uit) {
      vak.querySelector(".tip")?.remove();
      return;
    }
    const maak = (klasse, css) => {
      const el = document.createElement("div");
      el.className = klasse;
      el.style.cssText = css;
      return el;
    };
    if (uit.vlak) {
      vak.prepend(maak("tip-vlak", `left:${uit.vlak.x1 * schaal}px;width:${(uit.vlak.x2 - uit.vlak.x1) * schaal}px;top:${uit.vlak.boven * schaal}px;height:${(uit.vlak.onder - uit.vlak.boven) * schaal}px`));
    }
    if (uit.lijn) {
      vak.appendChild(maak("tip-lijn", `left:${uit.lijn.x * schaal}px;top:${uit.lijn.boven * schaal}px;height:${(uit.lijn.onder - uit.lijn.boven) * schaal}px`));
      for (const p of uit.punten || []) {
        vak.appendChild(maak("tip-punt", `left:${uit.lijn.x * schaal}px;top:${p.y * schaal}px;background:${p.kleur}`));
      }
    }
    let tip = vak.querySelector(".tip");
    if (!tip) {
      tip = maak("tip", "");
      vak.appendChild(tip);
    }
    tip.innerHTML = uit.html;
    // Naast de muis, binnen de breedte van de grafiek.
    const px = ev.clientX - vak.getBoundingClientRect().left;
    const breed = tip.offsetWidth;
    tip.style.left = `${px + 14 + breed > vak.clientWidth ? Math.max(0, px - 14 - breed) : px + 14}px`;
    tip.style.top = `${(uit.boven ?? 0) * schaal}px`;
  }

  // Laatste meting op of voor t.
  _opMoment(reeks, t) {
    let p = null;
    for (const q of reeks) {
      if (q.t > t) break;
      p = q;
    }
    return p;
  }

  _tijdas(W, H, m, t0, t1, xt) {
    const uren = (t1 - t0) / UUR;
    const stap = uren <= 12 ? (W < 500 ? 2 : 1) : uren <= 24 ? (W < 500 ? 6 : 3) : 12;
    const delen = [];
    const eerste = new Date(t0);
    eerste.setMinutes(0, 0, 0);
    for (let t = eerste.getTime() + UUR; t < t1; t += UUR) {
      const uur = Number(new Date(t).toLocaleString("en-GB", { timeZone: this._tz, hour: "2-digit", hour12: false }));
      if (uur % stap !== 0) continue;
      const xx = xt(t);
      const tekst = uur === 0 ? new Date(t).toLocaleString("nl-NL", { timeZone: this._tz, weekday: "short" }) : `${String(uur).padStart(2, "0")}:00`;
      delen.push(`<line x1="${xx}" x2="${xx}" y1="${H - m.b}" y2="${H - m.b + 4}" class="raster-lijn"/>`);
      delen.push(`<text x="${xx}" y="${H - 7}" class="as as-m">${tekst}</text>`);
    }
    return delen.join("");
  }

  // -- Opbrengst ------------------------------------------------------------

  _opbrengst() {
    const t = this._totalen;
    const segment = `<div class="segment vier" role="radiogroup" aria-label="Periode">${BEREIKEN.map(
      ([id, naam]) => `<button class="${id === this._bereik ? "actief" : ""}" data-actie="bereik" data-waarde="${id}" role="radio" aria-checked="${id === this._bereik}">${naam}</button>`,
    ).join("")}</div>`;
    const st = this._staven;
    const grafiek = st && st.bereik === this._bereik ? this._stavenGrafiek(this._grafiekBreedte, st) : '<p class="sub">Laden…</p>';
    const somBereik = st && st.bereik === this._bereik
      ? (this._bereik === "jaar" ? st.rijen.slice(-12) : st.rijen).reduce((a, r) => ({ pv: a.pv + r.pv, terug: a.terug + r.terug }), { pv: 0, terug: 0 })
      : null;
    return `
      <section class="raster twee">
        ${this._vergelijk("Deze maand", t?.maand, t?.maand_vj)}
        ${this._vergelijk("Dit jaar", t?.jaar, t?.jaar_vj)}
      </section>
      ${segment}
      <section class="kaart">
        <div class="rij">
          <h2>${{ dag: "Per uur", week: "Per dag", maand: "Per dag", jaar: "Per maand" }[this._bereik]}</h2>
          ${somBereik ? `<span class="label">${kwh(somBereik.pv)}${st.heeftTerug ? ` · ${fmt(procent(somBereik.pv - somBereik.terug, somBereik.pv))}% zelf verbruikt` : ""}</span>` : ""}
        </div>
        <div class="grafiek">${grafiek}</div>
        <div class="legenda">
          <span><i style="background:var(--zp-zon)"></i>zelf verbruikt</span>
          ${st?.heeftTerug ? '<span><i style="background:var(--zp-terug)"></i>teruggeleverd</span>' : ""}
          ${this._bereik === "jaar" ? '<span><i class="rand"></i>vorig jaar</span>' : ""}
        </div>
      </section>`;
  }

  // Totaal van een periode met zelfverbruik en vergelijking met vorig jaar.
  _vergelijk(titel, nu, vorig) {
    if (!nu) return `<div class="tegel"><div class="label">${titel}</div><div class="middel">–</div></div>`;
    const zelf = nu.opbrengst !== null && nu.terug !== null ? procent(Math.max(0, nu.opbrengst - nu.terug), nu.opbrengst) : null;
    const verschil = vorig?.opbrengst ? procent(nu.opbrengst - vorig.opbrengst, vorig.opbrengst) : null;
    const chip = verschil === null ? "" : `<span class="chip ${verschil >= 0 ? "goed" : "waarschuwing"}">${verschil >= 0 ? "+" : "−"}${fmt(Math.abs(verschil))}%</span>`;
    return `<div class="tegel">
      <div class="label">${titel}</div>
      <div class="groot">${nu.opbrengst === null ? "–" : fmt(nu.opbrengst, nu.opbrengst < 100 ? 1 : 0)} <small>kWh</small></div>
      ${vorig?.opbrengst === null || vorig?.opbrengst === undefined ? "" : `<div class="sub">Vorig jaar t/m vandaag ${kwh(vorig.opbrengst)} ${chip}</div>`}
      ${zelf === null ? "" : `<div class="sub">${fmt(zelf)}% zelf verbruikt · ${kwh(nu.terug)} teruggeleverd</div>`}
    </div>`;
  }

  _stavenGrafiek(breedte, st) {
    let rijen = st.rijen;
    let spook = new Map();
    if (st.bereik === "jaar") {
      // Laatste 12 maanden, met dezelfde maand een jaar eerder als omtrek.
      const opMaand = new Map(rijen.map((r) => [this._tijd(r.t, { year: "numeric", month: "2-digit" }), r.pv]));
      rijen = rijen.slice(-12);
      spook = new Map(rijen.map((r) => [r.t, opMaand.get(this._tijd(jaarTerug(r.t), { year: "numeric", month: "2-digit" }))]));
    }
    if (!rijen.length) return '<p class="sub">Geen statistieken in deze periode.</p>';
    const W = Math.max(280, Math.round(breedte));
    const H = 180;
    const m = { l: 36, r: 8, t: 20, b: 22 };
    const as = asSchaal(Math.max(0.5, ...rijen.map((r) => r.pv), ...[...spook.values()].filter(Boolean)));
    const kolom = (W - m.l - m.r) / rijen.length;
    const balk = Math.max(3, kolom * (rijen.length > 24 ? 0.7 : 0.62));
    const hoogte = (k) => (k / as.boven) * (H - m.t - m.b);
    const basis = H - m.b;
    const delen = [yAs(as, (k) => basis - hoogte(k), W, m, "kWh")];
    const labelElke = rijen.length > 24 ? (W < 500 ? 6 : 3) : rijen.length > 12 && W < 500 ? 2 : 1;
    rijen.forEach((r, i) => {
      const x = m.l + i * kolom + (kolom - balk) / 2;
      const vorig = spook.get(r.t);
      if (vorig) delen.push(`<rect x="${x - 1}" y="${basis - hoogte(vorig)}" width="${balk + 2}" height="${hoogte(vorig)}" class="spook"/>`);
      const hz = hoogte(r.pv - r.terug);
      const ht = hoogte(r.terug);
      delen.push(`<rect x="${x}" y="${basis - hz}" width="${balk}" height="${hz}" class="balk-zon"/>`);
      if (ht > 0) delen.push(`<rect x="${x}" y="${basis - hz - ht}" width="${balk}" height="${ht}" class="balk-terug"/>`);
      let label;
      if (st.periode === "hour") {
        const uur = Number(this._tijd(r.t, { hour: "2-digit", hour12: false }));
        label = uur % (W < 500 ? 6 : 3) === 0 ? (uur === 0 ? this._tijd(r.t, { weekday: "short" }) : String(uur)) : "";
      } else if (st.periode === "day") {
        label = i % labelElke === (rijen.length - 1) % labelElke ? (rijen.length > 7 ? this._tijd(r.t, { day: "numeric" }) : this._tijd(r.t, { weekday: "short" })) : "";
      } else {
        const naam = this._tijd(r.t, { month: "short" }).replace(".", "");
        label = W < 420 ? naam.slice(0, 1) : naam;
      }
      if (label) delen.push(`<text x="${x + balk / 2}" y="${H - 6}" class="as as-m">${label}</text>`);
      // Waarden boven de staven alleen als ze niet over elkaar vallen.
      const ruimte = kolom >= (r.pv >= 100 ? 34 : 24);
      const toonWaarde = rijen.length <= 14 && (ruimte || i % 2 === (rijen.length - 1) % 2);
      if (toonWaarde && r.pv > 0) delen.push(`<text x="${x + balk / 2}" y="${basis - hz - ht - 4}" class="as as-m">${fmt(r.pv, r.pv < 10 ? 1 : 0)}</text>`);
    });
    const svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Opbrengst in kWh, zelf verbruikt en teruggeleverd">${delen.join("")}</svg>`;
    return this._tipVak("staven", W, svg, (x) => {
      const i = Math.floor((x - m.l) / kolom);
      const r = rijen[i];
      if (!r) return null;
      const kop = st.periode === "hour"
        ? `${this._tijd(r.t, { weekday: "short", day: "numeric", month: "short" })}, ${this._tijd(r.t)} – ${this._tijd(r.t + UUR)}`
        : st.periode === "day"
          ? this._tijd(r.t, { weekday: "short", day: "numeric", month: "short" })
          : this._tijd(r.t, { month: "long", year: "numeric" });
      const vorig = spook.get(r.t);
      return {
        html: `<div class="kopregel">${esc(kop)}</div>
          <div class="waarde">opbrengst<b>${fmt(r.pv, r.pv < 10 ? 2 : 1)} kWh</b></div>
          <div class="waarde"><i style="background:var(--zp-zon)"></i>zelf verbruikt<b>${fmt(r.pv - r.terug, r.pv < 10 ? 2 : 1)} kWh</b></div>
          ${st.heeftTerug ? `<div class="waarde"><i style="background:var(--zp-terug)"></i>teruggeleverd<b>${fmt(r.terug, r.pv < 10 ? 2 : 1)} kWh</b></div>` : ""}
          ${vorig ? `<div class="bron">vorig jaar ${fmt(vorig, 1)} kWh</div>` : ""}`,
        vlak: { x1: m.l + i * kolom, x2: m.l + (i + 1) * kolom, boven: m.t, onder: basis },
        boven: m.t,
      };
    });
  }

  // -- Net ------------------------------------------------------------------

  _net() {
    const d = this._data;
    const s = this._stromen();
    const t = this._totalen?.dag;
    const zekering = d.hoofdzekering_a || 25;
    const fasen = [1, 2, 3].map((n) => ({
      naam: `L${n}`,
      w: this._watt(`fase_vermogen_${n}`),
      a: getal(this._rol(`fase_stroom_${n}`)),
    })).filter((f) => f.w !== null || f.a !== null);
    const faseRijen = fasen.map((f) => {
      // 0 A in het midden: afname naar rechts, teruglevering naar links, elk tot de hoofdzekering.
      const deel = f.a === null ? 0 : Math.min(100, (Math.abs(f.a) / zekering) * 100);
      const richting = (f.w ?? f.a) < 0 ? "terug" : "afname";
      // Vanaf 85% van de hoofdzekering rood, in beide richtingen.
      const hoog = deel >= 85 ? " hoog" : "";
      return `<div class="fase">
        <div class="rij"><span class="rij-titel">${f.naam}</span><span class="sub">${f.a === null ? "" : `${fmt(f.a, 1)} A`}${f.w === null ? "" : ` · ${kw(f.w)}`}</span></div>
        <div class="fasebalk"><span class="${richting}${hoog}" style="width:${deel / 2}%"></span></div>
      </div>`;
    }).join("");

    const begrenzingId = this._extern("begrenzing");
    const begrenzing = getal(this._rol("begrenzing"));
    const modus = this._rol("begrenzing_modus");
    const piek = d.piekvermogen_w || 9000;
    const begrenzingKaart = begrenzingId
      ? `<section class="kaart">
          <label class="regel">Begrenzing omvormer
            <span class="invoer-eenheid"><input type="number" inputmode="numeric" min="0" step="100" value="${begrenzing ?? ""}" data-veld="begrenzing" ${this._bezig.has("begrenzing") ? "disabled" : ""}> W</span>
          </label>
          <div class="knoppen">
            <button class="knop licht klein" data-actie="begrenzing" data-waarde="0" ${this._bezig.has("begrenzing") ? "disabled" : ""}>0 W</button>
            <button class="knop licht klein" data-actie="begrenzing" data-waarde="${Math.round(piek / 2)}" ${this._bezig.has("begrenzing") ? "disabled" : ""}>${kw(piek / 2, 1)}</button>
            <button class="knop klein" data-actie="begrenzing" data-waarde="${Math.max(piek, 10000)}" ${this._bezig.has("begrenzing") ? "disabled" : ""}>Geen begrenzing</button>
          </div>
          <p class="sub">${begrenzing !== null && begrenzing < piek ? `De omvormer levert nu hooguit ${kw(begrenzing, 1)}.` : "De omvormer is niet begrensd."}${modus ? ` Modus: ${esc(modus)}.` : ""}</p>
        </section>`
      : "";

    const h = this._netHistorie;
    const grafiek = h
      ? this._netGrafiek(this._grafiekBreedte, h)
      : '<p class="sub">Laden…</p>';

    return `
      <section class="kaart held-net">
        <div>
          <div class="label">${s.net !== null && s.net < 0 ? "Teruglevering" : "Afname van het net"}</div>
          <div class="groot">${s.net === null ? "–" : fmt(Math.abs(s.net) / 1000, 2)} <small>kW</small></div>
          <div class="sub">Zon ${kw(s.pv)} · huis ${kw(s.huis)}</div>
        </div>
        <div class="rechts">
          <div class="label">Vandaag</div>
          <div class="sub"><i class="stip" style="background:var(--zp-net)"></i> afname ${kwh(t?.afname)}</div>
          <div class="sub"><i class="stip" style="background:var(--zp-terug)"></i> terug ${kwh(t?.terug)}</div>
        </div>
      </section>

      ${fasen.length ? `<section class="kaart"><div class="rij"><h2>Belasting per fase</h2><span class="label">hoofdzekering ${fmt(zekering)} A</span></div>${faseRijen}<div class="fase-schaal"><span>teruglevering ${fmt(zekering)} A</span><span>0</span><span>afname ${fmt(zekering)} A</span></div></section>` : ""}

      <section class="kaart">
        <h2>Afgelopen 24 uur</h2>
        <div class="grafiek">${grafiek}</div>
        <div class="legenda">
          <span><i style="background:var(--zp-net)"></i>afname</span>
          <span><i style="background:var(--zp-terug)"></i>teruglevering</span>
          <span><i class="lijn" style="border-color:var(--zp-zon)"></i>zon</span>
        </div>
      </section>

      ${begrenzingKaart}

      <section class="kaart">
        <div class="knoppen">
          ${this._hass?.user?.is_admin ? '<button class="knop" data-actie="opties">Opties wijzigen</button>' : ""}
        </div>
        <p class="sub">Gekoppelde entiteiten, het piekvermogen (${kw(piek, 1)}) en de hoofdzekering zijn te wijzigen in de opties van de integratie.</p>
      </section>`;
  }

  // Netvermogen rond de nullijn (boven = afname, onder = teruglevering) en zon.
  _netGrafiek(breedte, h) {
    const net = h.net_vermogen || [];
    const pv = h.pv_vermogen || [];
    if (!net.length && !pv.length) return '<p class="sub">Geen gegevens in deze periode.</p>';
    const kwSchaal = (rol, reeks) => (this._st(this._extern(rol))?.attributes?.unit_of_measurement === "kW" ? reeks.map((p) => ({ t: p.t, v: p.v * 1000 })) : reeks);
    const n = kwSchaal("net_vermogen", net);
    const z = kwSchaal("pv_vermogen", pv);
    const W = Math.max(280, Math.round(breedte));
    const H = W < 500 ? 200 : 240;
    const m = { l: 36, r: 12, t: 20, b: 24 };
    const t0 = h.van;
    const t1 = h.tot;
    const xt = (t) => m.l + ((Math.max(t0, Math.min(t1, t)) - t0) / (t1 - t0)) * (W - m.l - m.r);
    // Y-as mee met het vermogen; vanaf 0 (of lager bij teruglevering).
    const boven = Math.max(100, ...n.map((p) => p.v), ...z.map((p) => p.v));
    const onder = Math.min(0, ...n.map((p) => p.v));
    const stap = [50, 100, 200, 500, 1000, 2000].find((s) => (boven - onder) / s <= 4) || 5000;
    const hi = Math.ceil(boven / stap) * stap;
    const lo = Math.floor(onder / stap) * stap;
    const y = (w) => m.t + (1 - (w - lo) / (hi - lo)) * (H - m.t - m.b);
    const delen = [];
    for (let w = lo; w <= hi; w += stap) {
      delen.push(`<line x1="${m.l}" x2="${W - m.r}" y1="${y(w)}" y2="${y(w)}" class="${w === 0 ? "nul-lijn" : "raster-lijn"}"/>`);
      delen.push(`<text x="${m.l - 5}" y="${y(w) + 4}" class="as as-l">${fmt(w / 1000, stap < 100 ? 2 : stap < 1000 ? 1 : 0)}</text>`);
    }
    // Trappen per meting, apart gekleurd boven en onder nul.
    const trap = (reeks, filter) => {
      if (!reeks.length) return "";
      const punten = [...reeks, { t: t1, v: reeks[reeks.length - 1].v }];
      let pad = `M${xt(punten[0].t).toFixed(1)},${y(0).toFixed(1)}`;
      for (let i = 0; i < punten.length - 1; i++) {
        const v = filter(punten[i].v);
        pad += `V${y(v).toFixed(1)}H${xt(punten[i + 1].t).toFixed(1)}`;
      }
      return `${pad}V${y(0).toFixed(1)}Z`;
    };
    delen.push(`<path d="${trap(n, (v) => Math.max(0, v))}" class="vlak-net"/>`);
    delen.push(`<path d="${trap(n, (v) => Math.min(0, v))}" class="vlak-terug"/>`);
    if (z.length) {
      const punten = [...z, { t: t1, v: z[z.length - 1].v }];
      const pad = punten.map((p, i) => `${i ? "L" : "M"}${xt(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
      delen.push(`<path d="${pad}" class="lijn" style="stroke:var(--zp-zon)"/>`);
    }
    delen.push(`<text x="${m.l - 5}" y="${m.t - 10}" class="as as-l">kW</text>`);
    delen.push(this._tijdas(W, H, m, t0, t1, xt));
    const svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Netvermogen en zon, afgelopen 24 uur">${delen.join("")}</svg>`;
    // Tooltip: netvermogen (afname of teruglevering) en zon op dat moment.
    return this._tipVak("net", W, svg, (x) => {
      if (x < m.l || x > W - m.r) return null;
      const t = t0 + ((x - m.l) / (W - m.l - m.r)) * (t1 - t0);
      const regels = [];
      const punten = [];
      const pn = this._opMoment(n, t);
      if (pn) {
        const terug = pn.v < 0;
        const kleur = terug ? "var(--zp-terug)" : "var(--zp-net)";
        regels.push(`<div class="waarde"><i style="background:${kleur}"></i>${terug ? "teruglevering" : "afname"}<b>${kw(Math.abs(pn.v))}</b></div>`);
        punten.push({ y: y(pn.v), kleur });
      }
      const pz = this._opMoment(z, t);
      if (pz) {
        regels.push(`<div class="waarde"><i style="background:var(--zp-zon)"></i>zon<b>${kw(pz.v)}</b></div>`);
        punten.push({ y: y(pz.v), kleur: "var(--zp-zon)" });
      }
      if (!regels.length) return null;
      return {
        html: `<div class="kopregel">${esc(this._tijd(t, { weekday: "short", hour: "2-digit", minute: "2-digit" }))}</div>${regels.join("")}`,
        lijn: { x, boven: m.t, onder: H - m.b },
        punten,
        boven: m.t,
      };
    });
  }
}

const CSS = `
  :host {
    --zp-zon: #f2b705;
    --zp-net: #4a90e2;
    --zp-terug: #7cb342;
    --zp-afname: #f57c00;
    --zp-huis: #7e57c2;
    --zp-auto: #26a69a;
    --zp-boiler: #ff9800;
    --zp-doel: #f57c00;
    --zp-groen: var(--success-color, #2fb46e);
    /* Donkerder groen: witte tekst erop haalt een contrast van 4,5:1. */
    --zp-groen-vol: var(--paneel-knop-kleur, color-mix(in srgb, var(--zp-groen) 78%, #000));
    --zp-op-groen: var(--paneel-knop-tekst, #fff);
    --zp-link: color-mix(in srgb, var(--primary-color) 60%, var(--primary-text-color));
    --zp-rand: var(--divider-color, rgba(127,127,127,.25));
    --zp-kaart: var(--card-background-color, var(--ha-card-background, #fff));
    display: flex;
    flex-direction: column;
    height: 100%;
    padding-left: var(--safe-area-content-inset-left, 0px);
    padding-right: var(--safe-area-content-inset-right, 0px);
    box-sizing: border-box;
    background: var(--primary-background-color);
    color: var(--primary-text-color);
    font-family: var(--paper-font-body1_-_font-family, Roboto, system-ui, sans-serif);
    -webkit-font-smoothing: antialiased;
    font-variant-numeric: tabular-nums;
  }
  * { box-sizing: border-box; }
  button:active:not(:disabled) { opacity: .6; }
  .kop {
    flex: none;
    display: flex; align-items: center; gap: 4px;
    --zp-veilig-boven: var(--safe-area-inset-top, env(safe-area-inset-top, 0px));
    height: calc(var(--header-height, 56px) + var(--zp-veilig-boven));
    padding: var(--zp-veilig-boven) 12px 0;
    background: var(--app-header-background-color, var(--primary-color));
    color: var(--app-header-text-color, #fff);
  }
  .titel { font-size: 20px; font-weight: 400; margin-left: 4px; }
  .tabs {
    flex: none;
    display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px;
    padding: 8px max(8px, calc((100% - 944px) / 2));
    background: var(--primary-background-color);
    border-bottom: 1px solid var(--zp-rand);
  }
  .scroll { flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; }
  .tabs button {
    min-height: 40px; border-radius: 20px; border: 1px solid var(--zp-rand);
    background: var(--zp-kaart); color: var(--primary-text-color);
    font: inherit; font-size: 14px; cursor: pointer; padding: 0 6px;
  }
  .tabs button.actief { background: var(--zp-groen-vol); border-color: var(--zp-groen-vol); color: var(--zp-op-groen); font-weight: 500; }
  main {
    max-width: 960px; margin: 0 auto;
    padding: 12px 12px calc(24px + env(safe-area-inset-bottom));
    display: grid; gap: 12px;
    grid-template-columns: minmax(0, 1fr);
  }
  h2 { font-size: 16px; font-weight: 500; margin: 0 0 8px; }
  .kaart {
    background: var(--zp-kaart); border-radius: var(--ha-card-border-radius, 12px);
    border: 1px solid var(--zp-rand); padding: 14px 16px;
    box-shadow: var(--ha-card-box-shadow, none);
  }
  .kaart.waarschuwing { border-color: var(--warning-color, #e6a100); }
  .label { font-size: 12px; color: var(--secondary-text-color); display: flex; align-items: center; gap: 6px; }
  .label.boven { margin-top: 10px; }
  .sub { font-size: 13px; color: var(--secondary-text-color); margin: 4px 0 0; line-height: 1.4; }
  .groot { font-size: 28px; font-weight: 500; line-height: 1.15; margin: 2px 0 4px; }
  .groot small, .middel small { font-size: 15px; font-weight: 400; color: var(--secondary-text-color); margin-left: 2px; }
  .middel small { font-size: 13px; }
  .middel { font-size: 18px; font-weight: 500; margin-top: 2px; }
  .rij { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
  .rij h2 { margin: 0; }
  .rij-titel { font-size: 15px; font-weight: 500; }
  .reden { margin: 8px 0 0; font-size: 15px; line-height: 1.4; }
  .reden:empty { display: none; }
  .pil {
    display: inline-block; padding: 4px 14px; border-radius: 16px; font-weight: 500;
    background: color-mix(in srgb, var(--kleur) 18%, transparent); color: var(--primary-text-color);
    border: 1px solid var(--kleur);
  }
  .chip {
    display: inline-block; font-size: 12px; padding: 2px 8px; border-radius: 10px;
    background: color-mix(in srgb, var(--secondary-text-color) 15%, transparent); color: var(--secondary-text-color);
  }
  .chip.goed { background: color-mix(in srgb, var(--zp-groen) 18%, transparent); color: color-mix(in srgb, var(--zp-groen) 60%, var(--primary-text-color)); }
  .chip.waarschuwing { background: color-mix(in srgb, var(--warning-color, #e6a100) 20%, transparent); color: var(--warning-color, #b07800); }
  .chip.begrensd { background: color-mix(in srgb, var(--zp-doel) 18%, transparent); color: color-mix(in srgb, var(--zp-doel) 60%, var(--primary-text-color)); }
  .stip { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }

  .held { display: grid; grid-template-columns: minmax(120px, 160px) 1fr; gap: 16px; align-items: center; }
  .held-net { display: flex; justify-content: space-between; gap: 16px; align-items: flex-start; }
  .held-net .rechts { text-align: right; }
  .held-net .rechts .label { justify-content: flex-end; }
  .meter { width: 100%; height: auto; display: block; }
  .meter-bak { fill: none; stroke: var(--zp-rand); stroke-width: 10; stroke-linecap: round; }
  .meter-vulling { fill: none; stroke: var(--zp-zon); stroke-width: 10; stroke-linecap: round; transition: stroke-dasharray .6s; }
  .meter-doelstreep { stroke: var(--zp-doel); stroke-width: 3; stroke-linecap: round; }
  .meter-getal { text-anchor: middle; font-size: 26px; font-weight: 500; fill: var(--primary-text-color); }
  .meter-label { text-anchor: middle; font-size: 11px; fill: var(--secondary-text-color); }

  .raster { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; }
  .raster.twee { grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
  .tegel { background: var(--zp-kaart); border: 1px solid var(--zp-rand); border-radius: var(--ha-card-border-radius, 12px); padding: 12px 14px; }
  .overschot { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--zp-rand); }
  .splits { display: flex; height: 10px; border-radius: 5px; overflow: hidden; background: var(--zp-rand); margin-top: 8px; }

  .fase { margin-top: 10px; }
  .fase .rij { gap: 4px; }
  .fase .sub { margin: 0; }
  .fasebalk { position: relative; height: 10px; border-radius: 5px; background: var(--zp-rand); margin-top: 6px; }
  .fasebalk::after { content: ""; position: absolute; left: 50%; top: -3px; bottom: -3px; width: 2px; margin-left: -1px; border-radius: 1px; background: var(--primary-text-color); opacity: .6; }
  .fasebalk span { position: absolute; top: 0; bottom: 0; transition: width .6s; }
  .fasebalk span.afname { left: 50%; border-radius: 0 5px 5px 0; background: var(--zp-afname); }
  .fasebalk span.terug { right: 50%; border-radius: 5px 0 0 5px; background: var(--zp-terug); }
  .fasebalk span.hoog { background: var(--error-color, #db4437); }
  .fase-schaal { display: grid; grid-template-columns: 1fr auto 1fr; margin-top: 8px; font-size: 11px; color: var(--secondary-text-color); }
  .fase-schaal span:last-child { text-align: right; }
  .balk-bak { height: 10px; border-radius: 5px; background: var(--zp-rand); overflow: hidden; margin-top: 6px; }
  .balk-bak span { display: block; height: 100%; border-radius: 5px; background: var(--zp-groen); transition: width .6s; }
  .balk-bak span.midden { background: var(--zp-doel); }
  .balk-bak span.hoog { background: var(--error-color, #db4437); }

  .knop, .segment button, .link { -webkit-tap-highlight-color: transparent; }
  .knop {
    min-height: 44px; padding: 0 18px; border-radius: 22px; border: none;
    background: var(--zp-groen-vol); color: var(--zp-op-groen); font: inherit; font-weight: 500; cursor: pointer;
  }
  .knop.klein { min-height: 36px; padding: 0 14px; font-size: 14px; }
  .knop.licht { background: transparent; color: color-mix(in srgb, var(--zp-groen) 60%, var(--primary-text-color)); border: 1px solid var(--zp-groen); }
  .knop:disabled { opacity: .5; cursor: default; }
  .knoppen { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
  .knoppen:empty { display: none; }
  .link { background: none; border: none; color: var(--zp-link); font: inherit; text-decoration: underline; cursor: pointer; }

  .grafiek { width: 100%; overflow: hidden; }
  .grafiek:has(.tipvak) { overflow: visible; }
  .tipvak { position: relative; overflow-x: clip; overflow-y: visible; touch-action: pan-y; }
  .tipvak svg { position: relative; }
  .tip {
    position: absolute; z-index: 2; pointer-events: none; white-space: nowrap;
    background: var(--zp-kaart); color: var(--primary-text-color);
    border: 1px solid var(--zp-rand); border-radius: 8px; padding: 6px 10px;
    font-size: 12px; line-height: 1.5; box-shadow: 0 2px 8px rgba(0,0,0,.25);
  }
  .tip .kopregel { font-weight: 500; font-size: 13px; }
  .tip i { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 6px; flex: none; }
  .tip .bron { color: var(--secondary-text-color); }
  .tip .waarde { display: flex; align-items: center; }
  .tip .waarde b { margin-left: auto; padding-left: 14px; font-weight: 500; }
  .tip-lijn { position: absolute; width: 0; border-left: 1px dashed var(--secondary-text-color); pointer-events: none; }
  .tip-punt { position: absolute; width: 8px; height: 8px; margin: -5px 0 0 -5px; border-radius: 50%; border: 1px solid var(--zp-kaart); pointer-events: none; }
  .tip-vlak { position: absolute; pointer-events: none; border-radius: 3px; background: color-mix(in srgb, var(--secondary-text-color) 18%, transparent); }
  .grafiek svg { display: block; }
  .raster-lijn { stroke: var(--zp-rand); stroke-width: 1; }
  .nul-lijn { stroke: var(--secondary-text-color); stroke-width: 1; opacity: .6; }
  .nu-lijn { stroke: var(--secondary-text-color); stroke-width: 1; stroke-dasharray: 2 3; }
  .as { font-size: 11px; fill: var(--secondary-text-color); }
  .as.sterk { fill: var(--primary-text-color); font-weight: 500; }
  .as-l { text-anchor: end; }
  .as-m { text-anchor: middle; }
  .lijn { fill: none; stroke-width: 2.25; stroke-linejoin: round; }
  .lijn.streep { stroke-width: 1.75; stroke-dasharray: 5 4; }
  .vlak { opacity: .25; stroke: none; }
  .band { fill: var(--secondary-text-color); opacity: .14; }
  .vlak-net { fill: var(--zp-net); opacity: .55; }
  .vlak-terug { fill: var(--zp-terug); opacity: .7; }
  .balk-zon { fill: var(--zp-zon); }
  .balk-zon.vandaag { opacity: .7; }
  .balk-terug { fill: var(--zp-terug); }
  .spook { fill: none; stroke: var(--secondary-text-color); stroke-width: 1; stroke-dasharray: 2 2; opacity: .8; }
  .snor { stroke: var(--primary-text-color); stroke-width: 1.25; opacity: .55; }
  .legenda { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-top: 8px; font-size: 12px; color: var(--secondary-text-color); }
  .legenda i { display: inline-block; width: 12px; height: 12px; border-radius: 3px; margin-right: 5px; vertical-align: -2px; }
  .legenda i.lijn { height: 0; border-radius: 0; border-top: 2px solid; background: none; vertical-align: 3px; }
  .legenda i.lijn.streep { border-top-style: dashed; }
  .legenda i.rand { border: 1px dashed var(--secondary-text-color); background: none; }

  label { display: grid; gap: 6px; font-size: 13px; color: var(--secondary-text-color); }
  label.regel { display: flex; justify-content: space-between; align-items: center; gap: 12px; font-size: 15px; color: var(--primary-text-color); }
  input[type="number"] {
    min-height: 44px; padding: 0 12px; border-radius: 8px; border: 1px solid var(--zp-rand);
    background: var(--primary-background-color); color: var(--primary-text-color); font: inherit; font-size: 16px;
    width: 100%; max-width: 100%; min-width: 0; box-sizing: border-box; display: block;
  }
  .invoer-eenheid { display: flex; align-items: center; gap: 8px; color: var(--secondary-text-color); }
  .invoer-eenheid input { width: 110px; }
  .segment { display: grid; grid-template-columns: 1fr 1fr; border: 1px solid var(--zp-rand); border-radius: 22px; overflow: hidden; }
  .segment.vier { grid-template-columns: repeat(4, 1fr); background: var(--zp-kaart); }
  .segment button { min-height: 40px; border: none; background: transparent; color: var(--primary-text-color); font: inherit; font-size: 14px; cursor: pointer; padding: 0 4px; }
  .segment button.actief { background: var(--zp-groen-vol); color: var(--zp-op-groen); }

  @media (min-width: 700px) {
    main { padding: 8px 24px 32px; gap: 16px; }
    .held { grid-template-columns: 200px 1fr; }
  }
  @media (max-width: 380px) {
    .tabs button, .segment button { font-size: 13px; }
    .groot { font-size: 24px; }
  }
`;

if (!customElements.get("zonnepanelen-panel")) {
  customElements.define("zonnepanelen-panel", ZonnepanelenPanel);
}
