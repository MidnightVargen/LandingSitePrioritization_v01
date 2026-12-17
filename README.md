# Lake Victoria Landing Site Prioritization

Interactive web map for exploring and ranking 1,364 Lake Victoria landing sites (Kenya, Tanzania, Uganda). It reproduces the scoring logic of the Excel workbook *LandingSite Prioritization - IPT format - v05*.

## Features
- Map of all landing sites (Leaflet; Light, Streets and Satellite basemaps), coloured by priority tier, score, country or #69, and sized by boats or score
- Filters & Layers: Toggleable **Landing Sites** layer grouped with Country, Fish Factory Agents Buy Fish (#69, proxy for EU export requirements), and minimum boats filters, plus a toggleable **Fish Breeding Areas** overlay (164 mapped points from `FBA_Points_2025_09_05`) with per-country toggle buttons and popups showing area name, Country, Admin 1, and Admin 2
- Live re-weighting of the five pillars and all 48 variables (include, direction, weight)
- Ranked table, click to zoom, popups with pillar sub-scores, CSV export
- **Site Audit** tab powered by `LandingSite_Coordinate_Quality_Assessment_v05.xlsx` (`LandingSite_Audit`), showing coordinate quality status, 500 m shore check, duplicate share counts, quality notes, and the nearest shoreline point (Cols X & Y), plus an **Enter Audit Mode** toggle that hides other layers and plots all sites matching the selected audit status dropdown, and an **Export CSV** button for downloading the currently filtered audit sites

## Scoring (same as Excel model)
1. Filters select the sites; each variable is converted to a percentile (PERCENTRANK.INC) across the filtered sites only; missing values score 0.
2. "Lower" variables use 1 - percentile.
3. Variable weight = pillar weight (normalized over pillars with active variables) x variable weight / sum of active weights in the pillar.
4. Composite = sum of weight x percentile. Tiers: top 5% / 15% / 30% / rest.

## Coordinate quality
- **Original** (811): survey coordinates.
- **Reviewed estimate** (171): filled from the GPS file, reviewed.
- **Unverified placeholder** (382): flagged NO_MATCH_ACCEPTED in the GPS file; shown as hollow rings and may be far from the true location. Use the "Exclude unverified" filter to hide them.

## Publish on GitHub Pages
1. Create a repository and upload all files in this folder (keep the `data/` folder).
2. Settings > Pages > Deploy from branch > `main` / root.
3. Open `https://<user>.github.io/<repo>/`.

To run locally: `python -m http.server` in this folder, then open http://localhost:8000.

## Updating data
`data/data.js` holds the model settings and site records. `data/fba.js` holds the Fish Breeding Area points converted from `FBA_Points_2025_09_05.shp`. `data/audit.js` holds the 1,364 coordinate audit records from `LandingSite_Coordinate_Quality_Assessment_v05.xlsx`.
