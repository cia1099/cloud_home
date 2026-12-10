# cities.tsv

City names and coordinates derived from the GeoNames `cities15000` dump
(https://download.geonames.org/export/dump/), licensed under Creative Commons
Attribution 4.0 (CC BY 4.0): https://creativecommons.org/licenses/by/4.0/ .
Credit: GeoNames, https://www.geonames.org/ .

Changes: only the columns name, country code, latitude and longitude are kept
(tab separated, three decimals), plus two columns with the Simplified and the
Traditional Chinese city name taken from the GeoNames `alternateNamesV2` dump
(same licence, same credit). Where GeoNames has no Traditional name, it is
converted from the Simplified one with OpenCC (Apache-2.0,
https://github.com/BYVoid/OpenCC); empty columns mean "no Chinese name".
`scripts/build_cities.py` regenerates the file. The file is compiled into the
program and read offline; coordinates of photos are never sent over the network.
