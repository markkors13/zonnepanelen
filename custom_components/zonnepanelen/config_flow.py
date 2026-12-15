"""Config flow en options flow voor de Zonnepanelen-integratie."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.config_entries import (
    ConfigEntry,
    ConfigFlow,
    ConfigFlowResult,
    OptionsFlowWithReload,
)
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er, selector

from .const import (
    CONF_HOOFDZEKERING,
    CONF_PIEKVERMOGEN,
    CONF_PROGNOSE,
    DOMAIN,
    ENTITEIT_VELDEN,
    MINOR_VERSIE,
    STANDAARD_ENTITEITEN,
    STANDAARD_HOOFDZEKERING,
    STANDAARD_PIEKVERMOGEN,
    STANDAARD_PROGNOSE,
)

ROLLEN = {rol for rol, _, _ in ENTITEIT_VELDEN} | {CONF_PROGNOSE}


def _bestaat(hass: HomeAssistant, entity_id: str) -> bool:
    """Ook kort na een herstart, als de entiteit nog geen state heeft."""
    return (
        hass.states.get(entity_id) is not None
        or er.async_get(hass).async_get(entity_id) is not None
    )


def _entiteit_velden() -> dict[Any, Any]:
    """Zonder defaults: voorgestelde waarden, zodat een veld leeg te maken is."""
    velden: dict[Any, Any] = {}
    for rol, domeinen, verplicht in ENTITEIT_VELDEN:
        sleutel = vol.Required if verplicht else vol.Optional
        velden[sleutel(rol)] = selector.EntitySelector(
            selector.EntitySelectorConfig(domain=domeinen)
        )
    velden[vol.Optional(CONF_PROGNOSE)] = selector.EntitySelector(
        selector.EntitySelectorConfig(domain="sensor", multiple=True)
    )
    return velden


def _controleer(hass: HomeAssistant, invoer: dict[str, Any]) -> dict[str, str]:
    fouten = {}
    for rol, waarde in invoer.items():
        if rol not in ROLLEN or not waarde:
            continue
        waarden = waarde if isinstance(waarde, list) else [waarde]
        if not all(_bestaat(hass, entity_id) for entity_id in waarden):
            fouten[rol] = "entiteit_onbekend"
    return fouten


def _standaard(hass: HomeAssistant) -> dict[str, Any]:
    standaard: dict[str, Any] = {
        rol: entity_id
        for rol, entity_id in STANDAARD_ENTITEITEN.items()
        if _bestaat(hass, entity_id)
    }
    prognose = [entity_id for entity_id in STANDAARD_PROGNOSE if _bestaat(hass, entity_id)]
    if prognose:
        standaard[CONF_PROGNOSE] = prognose
    return standaard


class ZonnepanelenConfigFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1
    MINOR_VERSION = MINOR_VERSIE

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if self._async_current_entries():
            return self.async_abort(reason="single_instance_allowed")
        fouten: dict[str, str] = {}
        if user_input is not None:
            fouten = _controleer(self.hass, user_input)
            if not fouten:
                return self.async_create_entry(title="Zonnepanelen", data=user_input)
        return self.async_show_form(
            step_id="user",
            data_schema=self.add_suggested_values_to_schema(
                vol.Schema(_entiteit_velden()), user_input or _standaard(self.hass)
            ),
            errors=fouten,
        )

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> ZonnepanelenOptionsFlow:
        return ZonnepanelenOptionsFlow()


class ZonnepanelenOptionsFlow(OptionsFlowWithReload):
    """Piekvermogen, hoofdzekering en de gekoppelde entiteiten."""

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        fouten: dict[str, str] = {}
        if user_input is not None:
            fouten = _controleer(self.hass, user_input)
            if not fouten:
                data = {rol: waarde for rol, waarde in user_input.items() if rol in ROLLEN and waarde}
                opties = {
                    sleutel: int(waarde)
                    for sleutel, waarde in user_input.items()
                    if sleutel not in ROLLEN
                }
                self.hass.config_entries.async_update_entry(self.config_entry, data=data)
                return self.async_create_entry(data=opties)

        opties = self.config_entry.options
        schema = vol.Schema(
            {
                vol.Required(
                    CONF_PIEKVERMOGEN,
                    default=opties.get(CONF_PIEKVERMOGEN, STANDAARD_PIEKVERMOGEN),
                ): selector.NumberSelector(
                    selector.NumberSelectorConfig(
                        min=500, max=50000, step=100, unit_of_measurement="W",
                        mode=selector.NumberSelectorMode.BOX,
                    )
                ),
                vol.Required(
                    CONF_HOOFDZEKERING,
                    default=opties.get(CONF_HOOFDZEKERING, STANDAARD_HOOFDZEKERING),
                ): selector.NumberSelector(
                    selector.NumberSelectorConfig(
                        min=10, max=80, step=1, unit_of_measurement="A",
                        mode=selector.NumberSelectorMode.BOX,
                    )
                ),
                **_entiteit_velden(),
            }
        )
        return self.async_show_form(
            step_id="init",
            data_schema=self.add_suggested_values_to_schema(
                schema, user_input or dict(self.config_entry.data)
            ),
            errors=fouten,
        )
