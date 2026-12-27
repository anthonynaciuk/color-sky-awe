window.REGIONS = {
  "alaska": {
    "name": "Alaska", "center": [61.5, -149.5], "dir": "data/", "tz": "America/Anchorage", "terrain": "terrain.webp", "light": "light.webp",
    "goodKp": 4, "sky": {"clear": 40, "perfect": 20},
    "bands": [
      {"goodKp": 2, "from": "Nenana and Delta Junction", "line": [[64.47, -149.09], [63.95, -145.73]]},
      {"goodKp": 3, "from": "Cantwell and Glennallen", "line": [[63.30, -148.95], [62.02, -145.55]]}
    ],
    "areas": [
      {"id": "anchorage", "town": "Anchorage", "at": [61.217, -149.89], "center": [61.5, -149.5]},
      {"id": "denali", "town": "Denali", "at": [63.73, -148.91], "center": [63.5, -149.0]},
      {"id": "fairbanks", "town": "Fairbanks", "at": [64.838, -147.716], "center": [64.7, -147.4]},
      {"id": "glennallen", "town": "Glennallen", "at": [62.109, -145.546], "center": [62.4, -145.2]},
      {"id": "valdez", "town": "Valdez", "at": [61.131, -146.348], "center": [61.2, -145.9]}
    ]
  },
  "revelstoke": {
    "name": "Revelstoke, BC", "group": "Canada", "town": "Revelstoke", "center": [50.998, -118.196], "dir": "data/revelstoke/", "tz": "Etc/GMT+7",
    "tzName": "Pacific time", "radiusKm": 48.3, "goodKp": 5, "cells": 100, "contour": 500, "relief": 1, "demZoom": 11
  },
  "edmonton": {
    "name": "Edmonton, AB", "group": "Canada", "town": "Edmonton", "center": [53.546, -113.494], "dir": "data/edmonton/", "tz": "Etc/GMT+6",
    "tzName": "Alberta time", "radiusKm": 96.6, "goodKp": 4, "cells": 100, "contour": 100, "relief": 5, "demZoom": 10
  }
};
