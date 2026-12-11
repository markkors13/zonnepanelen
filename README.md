# Zonnepanelen

Home Assistant-integratie met een eigen zijbalkpaneel voor de zonnepanelen, in
dezelfde stijl als de Laadplanner en de Warmtepomp. Vervangt het
SolarEdge-dashboard.

## Paneel

- **Nu**: meter met het actuele PV-vermogen tegen het piekvermogen (met een
  streepje bij de begrenzing), opbrengst vandaag tegen de Solcast-verwachting,
  thuisverbruik en teruglevering, status van de omvormer, waarmee het huis
  gevoed wordt, de grafiek van vandaag (gemeten tegen de prognose met
  bandbreedte) en de verwachting voor de komende dagen.
- **Opbrengst**: deze maand en dit jaar tegen vorig jaar tot en met dezelfde
  dag, het deel dat je zelf verbruikt, en staven per uur, dag of maand
  (2 dagen, week, maand, jaar), gesplitst in zelf verbruikt en teruggeleverd.
- **Net**: afname en teruglevering, belasting per fase tegen de
  hoofdzekering, het netvermogen van de afgelopen 24 uur en de begrenzing van
  de omvormer, die je hier ook kunt aanpassen.

De integratie maakt geen eigen entiteiten. Ze leest bestaande entiteiten en
schrijft alleen de begrenzing (`number.set_value`) als je die in het paneel
wijzigt.

## Installeren

Kopieer `custom_components/zonnepanelen` naar `config/custom_components`,
herstart Home Assistant en voeg de integratie toe via Settings → Devices &
services → Add integration → Zonnepanelen. Gevonden SolarEdge-, P1- en
Solcast-entiteiten zijn vooraf ingevuld. Piekvermogen en hoofdzekering stel je
in via de opties van de integratie.

## Licentie

[PolyForm Noncommercial 1.0.0](LICENSE): vrij te gebruiken, aan te passen en te delen voor privé- en ander niet-commercieel gebruik. Commercieel gebruik is niet toegestaan.
