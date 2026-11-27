# Marker Region Render

**Turn After Effects composition markers into separate clips or image sequences.**

Name the markers, preview the regions, and queue the batch. Use one output template for the whole comp or set different templates by keyword.

[**Download v1.0.0**](https://github.com/clonegitroot/AE-marker-region-renderpanel/releases/download/v1.0.0/Marker-Region-Render-1.0.0.zip) · [Quick Start PDF](docs/Quick%20Start.pdf) · [Release notes](https://github.com/clonegitroot/AE-marker-region-renderpanel/releases/tag/v1.0.0)

![Three composition markers define consecutive frame ranges named Intro, Detail, and Outro. Each range becomes a separate output.](docs/marker-regions.png)

## Install

1. Extract the ZIP and copy `Marker Region Render.jsx` into your After Effects **Scripts → ScriptUI Panels** folder.
2. Restart After Effects and open **Window → Marker Region Render**.
3. To try it as a floating panel, use **File → Scripts → Run Script File** and pick the JSX.

The panel targets After Effects 26. On macOS, find **Scripts** inside the After Effects application folder. On Windows, find it under **Support Files**. [Adobe’s scripting guide](https://helpx.adobe.com/after-effects/desktop/automate-in-after-effects/automate-animation/scripts.html)

## Queue your first batch

1. Add **composition markers** where you want each region to start. Use the marker **Comment** for its name.
2. Open the comp and click **Refresh**. Review the frame ranges and base names, then choose an output folder.
3. Select an **AE template**, and optionally customize prefixes, suffixes, numbering, or the four **Keyword Rules**.
4. Click **Queue in AE**. Review the entries in After Effects’ Render Queue before you render.

A region runs from its marker to the next marker or the end of the comp. The panel adds suffixes when output names collide. Keyword rules match the marker title case-insensitively, and the first matching rule wins. For example, match `_alpha` to **PNG Alpha**, with a ProRes template as the default for the other regions.

## Compatibility notes

- **Verified on macOS with After Effects 26.5.** A mixed batch produced a 10-frame PNG sequence and a 15-frame ProRes 4444 clip through Adobe’s `aerender`.
- **Render Queue crash in the test environment.** Clicking Adobe’s Render button reproduced a crash with Animation Composer 4.2.4 on the stack, even with this panel closed. Adobe’s command-line renderer completed the saved queue.
- **Media Encoder handoff is unverified.** Adobe Dynamic Link returned `5027::12` during testing. AME uses its own encoding preset, so keyword template overrides apply to **Queue in AE**. [Adobe’s render queue documentation](https://helpx.adobe.com/after-effects/desktop/render-and-export/basics-of-rendering-and-exporting/basics-rendering-exporting.html)
