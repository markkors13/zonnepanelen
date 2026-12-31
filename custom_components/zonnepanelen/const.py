"""Constanten voor de Zonnepanelen-integratie."""

from __future__ import annotations

DOMAIN = "zonnepanelen"

# Rollen van de gekoppelde entiteiten (sleutels in entry.data).
CONF_PV_VERMOGEN = "pv_vermogen"
CONF_PV_ENERGIE = "pv_energie"
CONF_NET_VERMOGEN = "net_vermogen"
CONF_THUISVERBRUIK = "thuisverbruik"
CONF_AFNAME_T1 = "afname_t1"
CONF_AFNAME_T2 = "afname_t2"
CONF_TERUGLEVERING_T1 = "teruglevering_t1"
CONF_TERUGLEVERING_T2 = "teruglevering_t2"
CONF_BEGRENZING = "begrenzing"
CONF_BEGRENZING_MODUS = "begrenzing_modus"
CONF_STATUS = "status"
CONF_PROBLEEM = "probleem"
CONF_TEMPERATUUR = "temperatuur"
CONF_DC_VERMOGEN = "dc_vermogen"
CONF_DC_SPANNING = "dc_spanning"
CONF_FASE_VERMOGEN = ("fase_vermogen_1", "fase_vermogen_2", "fase_vermogen_3")
CONF_FASE_STROOM = ("fase_stroom_1", "fase_stroom_2", "fase_stroom_3")
CONF_STROOMPRIJS = "stroomprijs"
CONF_TERUGLEVERPRIJS = "terugleverprijs"
CONF_PROGNOSE = "prognose"
# Waar het overschot heen gaat (Laadplanner en Warmtepomp), sinds 2026-12-15.
CONF_AUTO_ZON = "auto_zon"
CONF_LAADPLANNER = "laadplanner"
CONF_ZONNEBUFFER = "zonnebuffer"
CONF_WARMTEPOMP_VERMOGEN = "warmtepomp_vermogen"

# (rol, domeinen, verplicht). Volgorde = volgorde in het formulier.
ENTITEIT_VELDEN: list[tuple[str, list[str], bool]] = [
    (CONF_PV_VERMOGEN, ["sensor"], True),
    (CONF_PV_ENERGIE, ["sensor"], True),
    (CONF_NET_VERMOGEN, ["sensor"], False),
    (CONF_THUISVERBRUIK, ["sensor"], False),
    (CONF_AFNAME_T1, ["sensor"], False),
    (CONF_AFNAME_T2, ["sensor"], False),
    (CONF_TERUGLEVERING_T1, ["sensor"], False),
    (CONF_TERUGLEVERING_T2, ["sensor"], False),
    (CONF_BEGRENZING, ["number"], False),
    (CONF_BEGRENZING_MODUS, ["select", "sensor"], False),
    (CONF_STATUS, ["sensor"], False),
    (CONF_PROBLEEM, ["binary_sensor"], False),
    (CONF_TEMPERATUUR, ["sensor"], False),
    (CONF_DC_VERMOGEN, ["sensor"], False),
    (CONF_DC_SPANNING, ["sensor"], False),
    *((rol, ["sensor"], False) for rol in CONF_FASE_VERMOGEN),
    *((rol, ["sensor"], False) for rol in CONF_FASE_STROOM),
    (CONF_STROOMPRIJS, ["sensor"], False),
    (CONF_TERUGLEVERPRIJS, ["sensor"], False),
    (CONF_AUTO_ZON, ["sensor"], False),
    (CONF_LAADPLANNER, ["sensor"], False),
    (CONF_ZONNEBUFFER, ["binary_sensor"], False),
    (CONF_WARMTEPOMP_VERMOGEN, ["sensor"], False),
]

# Standaardwaarden, gecontroleerd in Home Assistant op 2026-12-06.
STANDAARD_ENTITEITEN: dict[str, str] = {
    CONF_PV_VERMOGEN: "sensor.solaredge_i1_ac_power",
    CONF_PV_ENERGIE: "sensor.solaredge_i1_ac_energy",
    CONF_NET_VERMOGEN: "sensor.p1_meter_power",
    CONF_THUISVERBRUIK: "sensor.thuisverbruik",
    CONF_AFNAME_T1: "sensor.electricity_meter_energy_consumption_tarif_1",
    CONF_AFNAME_T2: "sensor.electricity_meter_energy_consumption_tarif_2",
    CONF_TERUGLEVERING_T1: "sensor.electricity_meter_energy_production_tarif_1",
    CONF_TERUGLEVERING_T2: "sensor.electricity_meter_energy_production_tarif_2",
    CONF_BEGRENZING: "number.solaredge_i1_site_limit",
    CONF_BEGRENZING_MODUS: "select.solaredge_i1_limit_control_mode",
    CONF_STATUS: "sensor.solaredge_i1_status",
    CONF_PROBLEEM: "binary_sensor.solaredge_i1_problem",
    CONF_TEMPERATUUR: "sensor.solaredge_i1_temp_sink",
    CONF_DC_VERMOGEN: "sensor.solaredge_i1_dc_power",
    CONF_DC_SPANNING: "sensor.solaredge_i1_dc_voltage",
    "fase_vermogen_1": "sensor.p1_meter_power_phase_1",
    "fase_vermogen_2": "sensor.p1_meter_power_phase_2",
    "fase_vermogen_3": "sensor.p1_meter_power_phase_3",
    "fase_stroom_1": "sensor.electricity_meter_current_phase_l1",
    "fase_stroom_2": "sensor.electricity_meter_current_phase_l2",
    "fase_stroom_3": "sensor.electricity_meter_current_phase_l3",
    CONF_STROOMPRIJS: "sensor.totale_stroomprijs",
    CONF_TERUGLEVERPRIJS: "sensor.totale_terugleverprijs",
    # Overschot, gecontroleerd op 2026-12-15.
    CONF_AUTO_ZON: "sensor.laadplanner_laadvermogen_zon",
    CONF_LAADPLANNER: "sensor.laadplanner_strategie",
    CONF_ZONNEBUFFER: "binary_sensor.warmtepomp_zonnebuffer",
    CONF_WARMTEPOMP_VERMOGEN: "sensor.ebusd_hmu00_rundataelectricpowerconsumption",
}

# Versie van de config entry. Per minor version de rollen die erbij kwamen;
# de migratie vult ze met de standaard als die entiteit bestaat.
MINOR_VERSIE = 3
NIEUWE_ROLLEN: dict[int, list[str]] = {
    2: [CONF_AUTO_ZON, CONF_LAADPLANNER, CONF_ZONNEBUFFER, CONF_WARMTEPOMP_VERMOGEN],
    3: [CONF_TERUGLEVERPRIJS],
}

# Solcast: vandaag, morgen en dag 3 t/m 7 (in die volgorde).
STANDAARD_PROGNOSE = [
    "sensor.solcast_pv_forecast_forecast_today",
    "sensor.solcast_pv_forecast_forecast_tomorrow",
    *(f"sensor.solcast_pv_forecast_forecast_day_{dag}" for dag in range(3, 8)),
]

# Opties.
CONF_PIEKVERMOGEN = "piekvermogen_w"
STANDAARD_PIEKVERMOGEN = 9000  # SE9K
CONF_HOOFDZEKERING = "hoofdzekering_a"
STANDAARD_HOOFDZEKERING = 25

# Paneel.
PANEEL_URL = "zonnepanelen"
PANEEL_COMPONENT = "zonnepanelen-panel"
PANEEL_STATISCH = "/zonnepanelen_static"
